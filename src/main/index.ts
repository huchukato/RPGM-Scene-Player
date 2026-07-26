import { createRequire } from 'module'
import type { BrowserWindow as BrowserWindowType } from 'electron'
const electron = createRequire(import.meta.url)('electron')
const { app, BrowserWindow, dialog, ipcMain } = electron

// Disable hardware acceleration so Pixi can upload VP9-in-MP4 video frames
// without triggering WebGL "no video" errors in the game window.
app.disableHardwareAcceleration()

import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'
import os from 'os'
import { discoverGame, parseScenes } from './parser'
import type { Scene, GameInfo } from '../shared/types'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const isDev = !!process.env['ELECTRON_RENDERER_URL'] || process.env.NODE_ENV === 'development'

let mainWindow: BrowserWindowType | null = null
let gameWindow: BrowserWindowType | null = null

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

app.whenReady().then(() => {
  if (!isTestLaunch) createMainWindow()

  app.on('activate', () => {
    if (!isTestLaunch && BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

ipcMain.on('scene-finished', () => {
  if (gameWindow && !gameWindow.isDestroyed()) {
    gameWindow.close()
  }
  gameWindow = null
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
  const tempDir = fs.mkdtempSync(path.join(tempBaseForFolder(gameInfo.wwwPath), 'rpgm-scene-'))
  const source = gameInfo.wwwPath

  copyDirectory(source, tempDir, ['movies'])
  fs.symlinkSync(gameInfo.moviesPath, path.join(tempDir, 'movies'))

  const yspPath = path.join(tempDir, 'js', 'plugins', 'YSP_VideoPlayer.js')
  if (fs.existsSync(yspPath)) {
    const ysp = fs.readFileSync(yspPath, 'utf-8')
      .replace(/video\.crossOrigin = 'anonymous';?/g, '')
    fs.writeFileSync(yspPath, ysp)
  }

  // Start the engine directly on the blank Scene Player map so that SCENE - START
  // transfers to the same map and the Game_Interpreter is not reset.
  const systemPath = path.join(tempDir, 'data', 'System.json')
  if (fs.existsSync(systemPath)) {
    const system = JSON.parse(fs.readFileSync(systemPath, 'utf-8'))
    system.startMapId = 37
    system.startX = 8
    system.startY = 7
    fs.writeFileSync(systemPath, JSON.stringify(system, null, 2))
  }

  const launchConfig = {
    sceneId: scene.id,
    mapId: scene.mapId,
    eventId: scene.eventId,
    pageIndex: scene.pageIndex,
    commandOffset: scene.commandOffset,
    commandEnd: scene.commandEnd,
    commands: scene.commands
  }
  fs.writeFileSync(path.join(tempDir, 'scene-launch.json'), JSON.stringify(launchConfig, null, 2))

  const pluginPath = path.join(tempDir, 'js', 'plugins', 'RPGMSceneLauncher.js')
  fs.writeFileSync(pluginPath, fs.readFileSync(path.join(__dirname, '../../public/scene-launcher.js'), 'utf-8'))

  const pluginsJsPath = path.join(tempDir, 'js', 'plugins.js')
  let pluginsJs = fs.readFileSync(pluginsJsPath, 'utf-8')
  if (!pluginsJs.includes('RPGMSceneLauncher')) {
    const pluginEntry = '{"name":"RPGMSceneLauncher","status":true,"description":"Scene launcher for RPGM Scene Player","parameters":{}}'
    const trimmed = pluginsJs.trimEnd()
    if (trimmed.endsWith('];')) {
      const body = trimmed.slice(0, -1)
      const insertAt = body.lastIndexOf(']')
      pluginsJs = body.slice(0, insertAt) + ',' + pluginEntry + body.slice(insertAt) + '\n'
    }
    fs.writeFileSync(pluginsJsPath, pluginsJs)
  }

  if (gameWindow && !gameWindow.isDestroyed()) {
    gameWindow.close()
  }
  gameWindow = null

  const indexHtml = path.join(tempDir, 'index.html')

  const preloadStub = path.join(tempDir, 'rpgm-preload.js')
  fs.writeFileSync(preloadStub, `
if (!window.nw) {
  const dataPath = require('os').homedir() + '/.rpgm-scene-player'
  const app = {
    argv: [],
    dataPath: dataPath,
    get: function(key) { return this[key] },
    set: function(key, value) { this[key] = value },
    clearCache: function() {},
    clearAppCache: function() {},
    quit: function() { try { require('electron').remote.app.quit() } catch(e) { window.close() } }
  }
  const windowStub = { on: function() {}, close: function() {}, menu: null, focus: function() {} }
  window.nw = {
    App: app,
    Window: {
      get: function() { return windowStub }
    },
    gui: {
      App: app,
      Window: {
        get: function() { return windowStub }
      },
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

  gWin.webContents.on('console-message', (_event: Event, level: number, message: string) => {
    const prefix = '[game]'
    if (level === 0) console.log(prefix, message)
    else if (level === 1) console.warn(prefix, message)
    else console.error(prefix, message)
  })

  gWin.on('closed', () => {
    gameWindow = null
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
