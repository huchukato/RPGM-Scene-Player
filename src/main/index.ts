import { createRequire } from 'module'
import type { BrowserWindow as BrowserWindowType } from 'electron'
const electron = createRequire(import.meta.url)('electron')
const { app, BrowserWindow, dialog, ipcMain } = electron


import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'
import os from 'os'
import { discoverGame, isModernGame, parseScenes } from './parser'
import type { Scene, GameInfo } from '../shared/types'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const isDev = !!process.env['ELECTRON_RENDERER_URL'] || process.env.NODE_ENV === 'development'

let mainWindow: BrowserWindowType | null = null
let gameWindow: BrowserWindowType | null = null

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

async function runMZRendererDiagnostic(gamePath: string): Promise<void> {
  const game = discoverGame(gamePath)
  if (!game || game.engine !== 'mz') throw new Error('Expected an RPG Maker MZ game')

  const files = fs.readdirSync(game.moviesPath).filter(file => file.toLowerCase().endsWith('.webm'))
  if (files.length === 0) throw new Error('No WEBM files found for video diagnostic')

  const preloadPath = path.join(os.tmpdir(), `rpgm-mz-diagnostic-${process.pid}.cjs`)
  fs.writeFileSync(preloadPath, `
if (!process.mainModule) process.mainModule = { filename: require('path').join(__dirname, 'index.html') }
if (!window.nw) {
  const app = { argv: [], dataPath: require('os').homedir() + '/.rpgm-scene-player' }
  const fakeWindow = { get: () => ({ menu: null, focus() {}, close() {}, on() {} }) }
  window.nw = { App: app, Window: fakeWindow, gui: { App: app, Window: fakeWindow } }
}
`)

  const diagnosticWindow = new BrowserWindow({
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false,
      preload: preloadPath
    }
  })

  diagnosticWindow.webContents.on('console-message', (_event: Event, level: number, message: string) => {
    console.log(`[mz-diagnostic:${level}]`, message)
  })

  try {
    await diagnosticWindow.loadFile(path.join(game.wwwPath, 'index.html'))
    const videoUrl = `file://${path.join(game.moviesPath, files[0])}`
    const result = await diagnosticWindow.webContents.executeJavaScript(`
      new Promise(resolve => {
        const canvas = document.createElement('canvas')
        const gl = canvas.getContext('webgl')
        const info = gl && gl.getExtension('WEBGL_debug_renderer_info')
        const video = document.createElement('video')
        video.muted = true
        video.playsInline = true
        video.preload = 'auto'
        video.src = ${JSON.stringify(videoUrl)}
        const textureProbe = () => {
          try {
            const app = new PIXI.Application({ width: 32, height: 32, autoStart: false })
            const texture = PIXI.Texture.from(video)
            const sprite = new PIXI.Sprite(texture)
            sprite.width = 32
            sprite.height = 32
            app.stage.addChild(sprite)
            app.renderer.render(app.stage)
            const pixels = app.renderer.extract.pixels(app.stage)
            const alpha = pixels.filter((_, index) => index % 4 === 3).reduce((total, value) => total + value, 0)
            const color = pixels.filter((_, index) => index % 4 !== 3).reduce((total, value) => total + value, 0)
            app.destroy(true, { children: true, texture: true, baseTexture: true })
            return { alpha, color }
          } catch (error) {
            return { error: String(error) }
          }
        }
        const snapshot = event => ({
          event,
          webgl: !!gl,
          renderer: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null,
          vendor: info ? gl.getParameter(info.UNMASKED_VENDOR_WEBGL) : null,
          pixiRenderer: window.Graphics && Graphics._app ? Graphics._app.renderer.type : null,
          textureProbe: textureProbe(),
          video: {
            readyState: video.readyState,
            paused: video.paused,
            currentTime: video.currentTime,
            videoWidth: video.videoWidth,
            videoHeight: video.videoHeight,
            error: video.error ? { code: video.error.code, message: video.error.message } : null
          }
        })
        video.addEventListener('error', () => resolve(snapshot('error')), { once: true })
        video.addEventListener('loadeddata', async () => {
          try { await video.play() } catch {}
          setTimeout(() => resolve(snapshot('playing')), 1500)
        }, { once: true })
        video.load()
        setTimeout(() => resolve(snapshot('timeout')), 8000)
      })
    `)
    console.log('[mz-diagnostic:result]', JSON.stringify(result))
  } finally {
    if (!diagnosticWindow.isDestroyed()) diagnosticWindow.destroy()
    fs.rmSync(preloadPath, { force: true })
  }
}

function createMainWindow(): void {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false
    },
    titleBarStyle: 'hiddenInset'
  })
  mainWindow = win
  win.webContents.on('did-finish-load', () => {
    win.webContents.setZoomLevel(0)
    win.webContents.setZoomFactor(1)
    console.log('Main renderer zoom reset:', {
      zoomFactor: win.webContents.getZoomFactor(),
      zoomLevel: win.webContents.getZoomLevel()
    })
  })

  if (isDev) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'] as string)
    win.webContents.openDevTools()
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  win.maximize()

  win.on('closed', () => {
    mainWindow = null
  })
}

const isTestLaunch = process.argv.includes('--test-launch')
const mzDiagnosticArg = process.argv.indexOf('--test-mz-renderer')
const mzDiagnosticPath = mzDiagnosticArg === -1 ? '' : process.argv[mzDiagnosticArg + 1]

app.whenReady().then(async () => {
  if (mzDiagnosticPath) {
    await runMZRendererDiagnostic(mzDiagnosticPath)
    app.quit()
    return
  }

  if (!isTestLaunch) createMainWindow()

  app.on('activate', () => {
    if (!isTestLaunch && BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

ipcMain.handle('get-renderer-scale', () => ({
  zoomFactor: mainWindow?.webContents.getZoomFactor() ?? 0,
  zoomLevel: mainWindow?.webContents.getZoomLevel() ?? 0
}))

ipcMain.on('scene-finished', () => {
  if (gameWindow && !gameWindow.isDestroyed()) {
    gameWindow.close()
  }
})

ipcMain.handle('select-game-folder', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    properties: ['openDirectory']
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
})

ipcMain.handle('select-game-app', async () => {
  const result = await dialog.showOpenDialog(mainWindow!, {
    title: 'Select a macOS .app game bundle',
    properties: ['openFile'],
    filters: [{ name: 'macOS App Bundles', extensions: ['app'] }],
    buttonLabel: 'Select .app'
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
})

ipcMain.handle('discover-game', async (_event: Electron.IpcMainInvokeEvent, folder: string): Promise<GameInfo | null> => {
  try {
    return discoverGame(folder)
  } catch (err) {
    console.error(err)
    return null
  }
})

ipcMain.handle('parse-scenes', async (_event: Electron.IpcMainInvokeEvent, gameInfo: GameInfo): Promise<Scene[]> => {
  try {
    return await parseScenes(gameInfo)
  } catch (err) {
    console.error(err)
    return []
  }
})

ipcMain.handle('launch-scene', async (_event: Electron.IpcMainInvokeEvent, gameInfo: GameInfo, scene: Scene) => {
  try {
    await launchGameScene(gameInfo, scene)
  } catch (err) {
    console.error('Failed to launch scene:', err)
    throw err
  }
})

function tempBaseForFolder(folder: string): string {
  // On macOS, use the same external volume as the game if available
  if (folder.startsWith('/Volumes/')) {
    const parts = folder.split('/')
    const volume = '/' + parts.slice(1, 3).join('/')
    const base = path.join(volume, '.rpgm-scene-tmp')
    fs.mkdirSync(base, { recursive: true })
    return base
  }
  return os.tmpdir()
}

async function launchGameScene(gameInfo: GameInfo, scene: Scene): Promise<void> {
  const source = gameInfo.wwwPath
  const modern = isModernGame(gameInfo)
  const tempDir = fs.mkdtempSync(path.join(tempBaseForFolder(source), 'rpgm-scene-'))

  copyDirectory(source, tempDir, ['movies'])
  fs.symlinkSync(gameInfo.moviesPath, path.join(tempDir, 'movies'))

  const yspPath = path.join(tempDir, 'js', 'plugins', 'YSP_VideoPlayer.js')
  if (fs.existsSync(yspPath)) {
    const ysp = fs.readFileSync(yspPath, 'utf-8')
      .replace(/video\.crossOrigin = 'anonymous';?/g, '')
      .replace(
        /t\.texture\.baseTexture\.source\.play\(\)/g,
        "(function(s){ s.playsInline = true; s.muted = false; var p = s.play(); if (p && p.catch) p.catch(function(e){ console.error('[RPGMSceneLauncher] YSP play unmuted failed:', e); s.muted = true; p = s.play(); if (p && p.catch) p.catch(function(e2){ console.error('[RPGMSceneLauncher] YSP play muted also failed:', e2); }); }); })(t.texture.baseTexture.source)"
      )
    fs.writeFileSync(yspPath, ysp)
  }

  const rpgObjectsPath = path.join(tempDir, 'js', 'rpg_objects.js')
  if (fs.existsSync(rpgObjectsPath)) {
    const rpgObjects = fs.readFileSync(rpgObjectsPath, 'utf-8')
      .replace(
        /Game_Interpreter\.prototype\.videoFileExt = function\(\) \{[\s\S]*?return '\.mp4';[\s\S]*?\};/,
        "Game_Interpreter.prototype.videoFileExt = function() { return '.mp4'; };"
      )
    fs.writeFileSync(rpgObjectsPath, rpgObjects)
  }

  if (modern) {
    const pkdPath = path.join(tempDir, 'js', 'plugins', 'PKD_VPlayer.js')
    if (fs.existsSync(pkdPath)) {
      const pkd = fs.readFileSync(pkdPath, 'utf-8').replace(/\r\n/g, '\n')
        .replace(
          "this.videoTexture.baseTexture.on('loaded', () => {",
          "this.videoTexture.baseTexture.on('loaded', () => {\n                        console.log('[RPGMSceneLauncher:PKD] texture-loaded', this.id);"
        )
        .replace(
          "const targetW = Graphics.width;\n            const targetH = Graphics.height;\n            const vidW = this.videoElement.videoWidth;\n            const vidH = this.videoElement.videoHeight;\n            const scale = Math.min(targetW / vidW, targetH / vidH);",
          "const renderer = Graphics._app && Graphics._app.renderer;\n            const targetW = Graphics.width || Graphics.boxWidth || (renderer && renderer.width) || 1280;\n            const targetH = Graphics.height || Graphics.boxHeight || (renderer && renderer.height) || 720;\n            const vidW = this.videoElement.videoWidth;\n            const vidH = this.videoElement.videoHeight;\n            const videoCanvas = document.createElement('canvas');\n            videoCanvas.width = vidW;\n            videoCanvas.height = vidH;\n            const videoCanvasContext = videoCanvas.getContext('2d');\n            const canvasTexture = PIXI.Texture.from(videoCanvas);\n            this.videoTexture = canvasTexture;\n            this.videoSprite.texture = canvasTexture;\n            const copyVideoFrame = () => {\n              if (this.destroyed || this.hasEnded || !this.videoElement || !canvasTexture.baseTexture) return;\n              videoCanvasContext.drawImage(this.videoElement, 0, 0, vidW, vidH);\n              canvasTexture.baseTexture.update();\n              requestAnimationFrame(copyVideoFrame);\n            };\n            requestAnimationFrame(copyVideoFrame);\n            const scale = Math.min(targetW / vidW, targetH / vidH);"
        )
        .replace(
          'this.addChild(this.videoSprite);',
          "this.addChild(this.videoSprite);\n            console.log('[RPGMSceneLauncher:PKD] sprite-added', JSON.stringify({ id: this.id, width: this.videoSprite.width, height: this.videoSprite.height, videoWidth: vidW, videoHeight: vidH }));"
        )
        .replace(
          'const playPromise = this.videoElement.play();',
          "this.videoElement.muted = true;\n            this.videoElement.playsInline = true;\n            this.videoElement.addEventListener('error', () => console.error('[RPGMSceneLauncher:PKD] video-error', this.id, this.videoElement.error));\n            const refreshVideoTexture = () => {\n              if (this.destroyed || !this.videoElement || this.hasEnded || !this.videoTexture || !this.videoTexture.baseTexture) return;\n              const resource = this.videoTexture.baseTexture.resource;\n              if (resource && typeof resource.update === 'function') resource.update();\n              requestAnimationFrame(refreshVideoTexture);\n            };\n            requestAnimationFrame(refreshVideoTexture);\n            const playPromise = this.videoElement.play();\n            setTimeout(() => {\n              var state = { id: this.id, readyState: this.videoElement.readyState, paused: this.videoElement.paused, currentTime: this.videoElement.currentTime, videoWidth: this.videoElement.videoWidth, videoHeight: this.videoElement.videoHeight, visible: this.visible, worldAlpha: this.worldAlpha, spriteVisible: this.videoSprite && this.videoSprite.visible, spriteAlpha: this.videoSprite && this.videoSprite.worldAlpha };\n              try {\n                var pixels = Graphics._app.renderer.extract.pixels(this.videoSprite);\n                var color = 0;\n                for (var i = 0; i < pixels.length; i += 4) color += pixels[i] + pixels[i + 1] + pixels[i + 2];\n                state.pixelColorSum = color;\n              } catch (error) { state.pixelProbeError = String(error); }\n              try {\n                var probe = document.createElement('canvas');\n                probe.width = 8; probe.height = 8;\n                var context = probe.getContext('2d');\n                context.drawImage(this.videoElement, 0, 0, 8, 8);\n                var data = context.getImageData(0, 0, 8, 8).data;\n                var decodedColor = 0;\n                for (var j = 0; j < data.length; j += 4) decodedColor += data[j] + data[j + 1] + data[j + 2];\n                state.decodedColorSum = decodedColor;\n              } catch (error) { state.decodeProbeError = String(error); }\n              try {\n                var stage = Graphics._app && Graphics._app.stage;\n                state.stageIsScene = stage === SceneManager._scene;\n                state.videoParentIsScene = this.parent === SceneManager._scene;\n                state.videoChildIndex = this.parent ? this.parent.getChildIndex(this) : -1;\n                var stagePixels = new Uint8Array(0);\n                var stageColor = 0;\n                for (var k = 0; k < stagePixels.length; k += 4) stageColor += stagePixels[k] + stagePixels[k + 1] + stagePixels[k + 2];\n                state.stagePixelColorSum = stageColor; state.rendererSize = Graphics._app && Graphics._app.renderer ? Graphics._app.renderer.width + 'x' + Graphics._app.renderer.height : null;\n              } catch (error) { state.stageProbeError = String(error); }\n              console.log('[RPGMSceneLauncher:PKD] video-state', JSON.stringify(state));\n            }, 1500);"
        )
        .replace(
          "if (scene._spriteset && scene._spriteset.__animLayerBelowPics) {\n                        scene._spriteset.__animLayerBelowPics.addChild(video);\n                    } else if (scene._spriteset) {\n                        scene._spriteset.addChild(video);\n                    }",
          "scene.addChild(video);"
        )
      fs.writeFileSync(pkdPath, pkd)
    }
  }

  const systemPath = path.join(tempDir, 'data', 'System.json')
  if (fs.existsSync(systemPath)) {
    const system = JSON.parse(fs.readFileSync(systemPath, 'utf-8'))
    system.startMapId = scene.mapId
    system.startX = scene.startX
    system.startY = scene.startY
    fs.writeFileSync(systemPath, JSON.stringify(system, null, 2))
  }

  const commands = modern
    ? scene.commands.filter(command => {
        if (command.code === 201) return false
        if (command.code !== 357) return true
        const [pluginName, commandName, , args] = command.parameters as [string, string, string, Record<string, unknown>]
        if (pluginName !== 'EliMZ_PictureManager') return true
        return !(
          (commandName === 'cmd_fullShow' && args?.filename === '!black') ||
          (commandName === 'cmd_advancedMovePicture' && args?.id === '999')
        )
      })
    : scene.commands

  const launchConfig = {
    sceneId: scene.id,
    mapId: scene.mapId,
    eventId: scene.eventId,
    pageIndex: scene.pageIndex,
    commandOffset: scene.commandOffset,
    commandEnd: scene.commandEnd,
    commands
  }
  fs.writeFileSync(path.join(tempDir, 'scene-launch.json'), JSON.stringify(launchConfig, null, 2))

  const launcherFile = isModernGame(gameInfo) ? 'scene-launcher-modern.js' : 'scene-launcher.js'
  const pluginPath = path.join(tempDir, 'js', 'plugins', 'RPGMSceneLauncher.js')
  fs.writeFileSync(pluginPath, fs.readFileSync(path.join(__dirname, '../../public', launcherFile), 'utf-8'))

  const pluginsJsPath = path.join(tempDir, 'js', 'plugins.js')
  let pluginsJs = fs.readFileSync(pluginsJsPath, 'utf-8')
  const pluginsMatch = pluginsJs.match(/\[[\s\S]*\]/)
  if (pluginsMatch && pluginsMatch.index !== undefined) {
    const plugins = JSON.parse(pluginsMatch[0])
      .filter((p: any) => p.name !== 'LovenseIntegration')
    plugins.push({
      name: 'RPGMSceneLauncher',
      status: true,
      description: 'Scene launcher for RPGM Scene Player',
      parameters: {}
    })
    pluginsJs = pluginsJs.slice(0, pluginsMatch.index) + JSON.stringify(plugins, null, 2) + pluginsJs.slice(pluginsMatch.index + pluginsMatch[0].length)
    fs.writeFileSync(pluginsJsPath, pluginsJs)
  }

  if (gameWindow) {
    gameWindow.close()
    gameWindow = null
  }

  const indexHtml = path.join(tempDir, 'index.html')

  const preloadStub = path.join(tempDir, 'rpgm-preload.js')
  fs.writeFileSync(preloadStub, `
if (!process.mainModule) {
  try {
    process.mainModule = { filename: require('path').join(__dirname, 'index.html') }
  } catch (e) {
    process.mainModule = { filename: window.location.href.replace('file://', '') }
  }
}

if (!window.nw) {
  const dataPath = require('os').homedir() + '/.rpgm-scene-player'
  const app = { argv: [], dataPath: dataPath }
  const fakeWindow = {
    get: function() {
      return {
        menu: null,
        focus: function() {},
        close: function() {},
        on: function() {}
      }
    }
  }
  window.nw = {
    App: app,
    Window: fakeWindow,
    gui: {
      App: app,
      Window: fakeWindow,
      Menu: function(opts) {
        this.type = opts && opts.type
        this.createMacBuiltin = function() {}
      }
    }
  }
}

const _req = window.require || global.require || require
function patchedRequire(id) {
  if (id === 'nw.gui') return window.nw.gui
  return _req.apply(this, arguments)
}
if (window.require) window.require = patchedRequire
if (global.require) global.require = patchedRequire

window.lovenseCommand = function() {}

function rpgmCreateArrow() {
  var style = document.createElement('style')
  style.textContent = '#rpgm-scene-arrow{display:none;position:fixed;bottom:24px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:12px solid transparent;border-right:12px solid transparent;border-top:18px solid #fff;filter:drop-shadow(0 0 4px #000);z-index:9999;animation:rpgmArrowPulse 1s infinite;pointer-events:none}@keyframes rpgmArrowPulse{0%,100%{opacity:.6}50%{opacity:1}}'
  document.head.appendChild(style)
  var arrow = document.createElement('div')
  arrow.id = 'rpgm-scene-arrow'
  document.body.appendChild(arrow)
  setInterval(function() {
    var show = false
    try { show = window.$gameMap && $gameMap._interpreter && $gameMap._interpreter._waitCount > 0 && window.Graphics && Graphics.isVideoPlaying(); } catch(e){}
    arrow.style.display = show ? 'block' : 'none'
  }, 100)
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', rpgmCreateArrow)
} else {
  rpgmCreateArrow()
}

function rpgmAdvanceScene() {
  if (window.$gameMap && $gameMap._interpreter && $gameMap._interpreter._waitCount > 0) {
    $gameMap._interpreter._waitCount = 0
    try { if (window.Graphics && Graphics._video) Graphics._video.pause(); } catch(e){}
  }
}
window.addEventListener('keydown', function(e) {
  if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space' || e.key === 'z' || e.key === 'Z') {
    rpgmAdvanceScene()
  }
}, true)
window.addEventListener('mousedown', function(e) {
  if (e.button === 0) {
    rpgmAdvanceScene()
  }
}, true)
`)

  const gWin = new BrowserWindow({
    width: 1280,
    height: 720,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false,
      preload: preloadStub
    },
    fullscreen: scene.fullscreen
  })
  gameWindow = gWin

  gWin.webContents.session.webRequest.onBeforeRequest(
    { urls: ['*://*.lovense.club/*', '*://www.nlt-media.net/*', '*://*/lovenseConnect/*'] },
    (_details: any, callback: any) => callback({ cancel: true })
  )

  gWin.webContents.on('console-message', (_event: Event, level: number, message: string) => {
    const prefix = '[game]'
    if (level === 0) console.log(prefix, message)
    else if (level === 1) console.warn(prefix, message)
    else console.error(prefix, message)
  })

  await gWin.loadFile(indexHtml)
}

function copyDirectory(src: string, dest: string, exclude: string[] = []): void {
  fs.mkdirSync(dest, { recursive: true })
  const entries = fs.readdirSync(src, { withFileTypes: true })
  for (const entry of entries) {
    if (exclude.includes(entry.name)) continue
    const srcPath = path.join(src, entry.name)
    const destPath = path.join(dest, entry.name)
    if (entry.isDirectory()) {
      copyDirectory(srcPath, destPath, exclude)
    } else {
      fs.copyFileSync(srcPath, destPath)
    }
  }
}

// Test hook: npx electron out/main/index.js --test-parser <folder>
const testArg = process.argv.indexOf('--test-parser')
if (testArg !== -1) {
  (async () => {
    const folder = process.argv[testArg + 1]
    const info = discoverGame(folder)
    if (info) {
      console.log('Game:', info.title, info.engine, info.wwwPath)
      const scenes = await parseScenes(info)
      console.log('Scenes found:', scenes.length)
      for (const s of scenes.slice(0, 10)) {
        console.log(` - ${s.title} (${s.mapName} / ${s.eventName}) [${s.videos.join(', ')}]`)
      }
    } else {
      console.log('No game found in', folder)
    }
    process.exit(0)
  })()
}

// Test hook: npx electron out/main/index.js --test-launch <folder>
const launchTestArg = process.argv.indexOf('--test-launch')
if (launchTestArg !== -1) {
  (async () => {
    const folder = process.argv[launchTestArg + 1]
    const info = discoverGame(folder)
    if (info) {
      const scenes = await parseScenes(info)
      if (scenes.length > 0) {
        await app.whenReady()
        try {
          await launchGameScene(info, scenes[0])
          console.log('Game launched for scene:', scenes[0].title)
          setTimeout(() => process.exit(0), 6000)
        } catch (err: any) {
          console.error('Launch failed:', err)
          process.exit(1)
        }
      } else {
        console.log('No scenes found')
        process.exit(0)
      }
    } else {
      console.log('No game found in', folder)
      process.exit(1)
    }
  })()
}

// Dev server URL injection via electron-vite handled automatically
