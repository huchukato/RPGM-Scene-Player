import fs from 'fs'
import path from 'path'
import os from 'os'
import crypto from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { pathToFileURL } from 'url'
import type { GameInfo, Scene, GameCommand, GameMap, GameMapInfo } from '../shared/types.js'

const execFileAsync = promisify(execFile)

const MV_CORE_FILES = ['js/rpg_core.js', 'js/rpg_managers.js', 'js/rpg_objects.js']
const MZ_CORE_FILES = ['js/rmmz_core.js', 'js/rmmz_managers.js', 'js/rmmz_objects.js']

export function discoverGame(folder: string): GameInfo | null {
  folder = path.normalize(folder).replace(/[\\/]$/, '')
  const candidates: string[] = []

  // macOS .app bundle selected directly
  if (folder.match(/\.app$/i)) {
    candidates.push(path.join(folder, 'Contents/Resources/app.nw'))
  }

  // If the selected folder contains a single .app, use it
  try {
    const entries = fs.readdirSync(folder, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isDirectory() && entry.name.match(/\.app$/i)) {
        candidates.push(path.join(folder, entry.name, 'Contents/Resources/app.nw'))
      }
    }
  } catch {}

  // Plain www or app.nw folder
  candidates.push(folder)
  candidates.push(path.join(folder, 'www'))
  candidates.push(path.join(folder, 'app.nw'))

  for (const base of candidates) {
    if (!fs.existsSync(base)) continue
    const dataPath = path.join(base, 'data')
    const moviesPath = path.join(base, 'movies')
    if (!fs.existsSync(dataPath) || !fs.existsSync(moviesPath)) continue

    const engine = detectEngine(base)
    const title = readGameTitle(base)
    const rpgMakerVersion = readRpgMakerVersion(base)

    return {
      folder,
      wwwPath: base,
      engine,
      rpgMakerVersion,
      title,
      dataPath,
      moviesPath
    }
  }

  return null
}

function detectEngine(base: string): 'mv' | 'mz' {
  for (const f of MZ_CORE_FILES) {
    if (fs.existsSync(path.join(base, f))) return 'mz'
  }
  return 'mv'
}

function readGameTitle(base: string): string {
  try {
    const system = JSON.parse(fs.readFileSync(path.join(base, 'data/System.json'), 'utf-8'))
    return system.gameTitle || 'RPG Maker Game'
  } catch {
    return 'RPG Maker Game'
  }
}

function readRpgMakerVersion(base: string): string {
  try {
    const coreFile = fs.existsSync(path.join(base, 'js/rmmz_core.js'))
      ? 'js/rmmz_core.js'
      : 'js/rpg_core.js'
    const core = fs.readFileSync(path.join(base, coreFile), 'utf-8')
    const match = core.match(/Utils\.RPGMAKER_VERSION\s*=\s*["']([^"']+)["']/)
    return match ? match[1] : '0.0.0'
  } catch {
    return '0.0.0'
  }
}

function compareVersion(a: string, b: string): number {
  const parse = (v: string) => v.split(/[.-]/).map(p => parseInt(p, 10) || 0)
  const pa = parse(a)
  const pb = parse(b)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const da = pa[i] || 0
    const db = pb[i] || 0
    if (da !== db) return da - db
  }
  return 0
}

export function isModernGame(gameInfo: GameInfo): boolean {
  return compareVersion(gameInfo.rpgMakerVersion, '1.7.0') >= 0
}

export async function parseScenes(gameInfo: GameInfo): Promise<Scene[]> {
  const cacheDir = path.join(
    os.homedir(),
    '.rpgm-scene-player',
    'thumbnails',
    crypto.createHash('sha256').update(gameInfo.wwwPath).digest('hex').slice(0, 12)
  )
  fs.mkdirSync(cacheDir, { recursive: true })

  const scenes: Scene[] = []

  // Primary catalog: CommonEvents whose names start with "SCN - " (in-game Scene Player)
  const commonEvents: any[] = JSON.parse(fs.readFileSync(path.join(gameInfo.dataPath, 'CommonEvents.json'), 'utf-8'))
  for (const ce of commonEvents) {
    if (!ce || !ce.name) continue
    if (/^SCN - /i.test(ce.name.trim())) {
      const scene = buildCommonEventScene(gameInfo, ce)
      if (scene.videos.length > 0) scenes.push(scene)
    }
  }

  const hasSceneCatalog = scenes.length > 0
  const characterNames = readCharacterNames(commonEvents)
  const mapInfos: GameMapInfo[] = JSON.parse(fs.readFileSync(path.join(gameInfo.dataPath, 'MapInfos.json'), 'utf-8'))
  const mapNames = new Map<number, string>()
  for (const info of mapInfos) {
    if (info && info.id) mapNames.set(info.id, info.name || `Map ${info.id}`)
  }

  const mapFiles = fs.readdirSync(gameInfo.dataPath).filter(f => /^Map\d+\.json$/i.test(f))
  for (const file of mapFiles) {
    const mapId = parseInt(file.match(/\d+/)![0], 10)
    const mapData: GameMap = JSON.parse(fs.readFileSync(path.join(gameInfo.dataPath, file), 'utf-8'))
    const mapName = mapNames.get(mapId) || mapData.displayName || `Map ${mapId}`

    for (const event of mapData.events || []) {
      if (!event) continue
      const eventScenes = extractScenesFromEvent(gameInfo, mapId, mapName, event, characterNames)
      scenes.push(...(hasSceneCatalog ? eventScenes.filter(scene => scene.category === 'booty-calls') : eventScenes))
    }
  }

  const uniqueScenes = [...new Map(scenes.map(scene => [scene.id, scene])).values()]
  const batchSize = 4
  for (let i = 0; i < uniqueScenes.length; i += batchSize) {
    await Promise.all(uniqueScenes.slice(i, i + batchSize).map(scene => generateSceneThumbnail(scene, cacheDir)))
  }

  return uniqueScenes.sort((a, b) => a.title.localeCompare(b.title))
}

function readCharacterNames(commonEvents: any[]): Map<string, string> {
  const names = new Map<string, string>()
  const event = commonEvents[60]
  if (!event?.list) return names

  for (let index = 0; index < event.list.length - 1; index++) {
    const command = event.list[index]
    const next = event.list[index + 1]
    const prefix = /includes\(["']([^"']+)/.exec(String(command.parameters?.[0] || ''))
    const speakerId = /setValue\(27,\s*(\d+)\)/.exec(String(next.parameters?.[0] || ''))
    if (!prefix || !speakerId) continue
    const displayName = String(commonEvents[Number(speakerId[1]) + 61]?.name || '').replace(/^DISPLAY\s+/i, '')
    if (displayName) names.set(prefix[1], displayName)
  }

  return names
}

function getFfmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH
  const candidates = ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']
  for (const p of candidates) {
    if (fs.existsSync(p)) return p
  }
  return 'ffmpeg'
}

async function generateSceneThumbnail(scene: Scene, cacheDir: string): Promise<void> {
  const videoPath = scene.videos[0]
  if (!videoPath) return
  const thumbPath = path.join(cacheDir, `${scene.id}.jpg`)
  if (fs.existsSync(thumbPath)) {
    scene.thumbnail = pathToFileURL(thumbPath).href
    return
  }
  try {
    await execFileAsync(getFfmpegPath(), ['-ss', '00:00:01', '-i', videoPath, '-frames:v', '1', '-q:v', '2', '-y', thumbPath])
    scene.thumbnail = pathToFileURL(thumbPath).href
  } catch {
    // thumbnail generation failed; leave blank
  }
}

function extractScenesFromEvent(
  gameInfo: GameInfo,
  mapId: number,
  mapName: string,
  event: { id: number; name: string; note: string; pages: any[]; x: number; y: number },
  characterNames: Map<string, string>
): Scene[] {
  const scenes: Scene[] = []

  for (let pageIndex = 0; pageIndex < event.pages.length; pageIndex++) {
    const page = event.pages[pageIndex]
    const list: GameCommand[] = page.list
    const videos: string[] = []
    const texts: string[] = []
    const pictures: string[] = []
    let firstVideoIndex = -1

    for (let i = 0; i < list.length; i++) {
      const cmd = list[i]

      if (cmd.code === 101 || cmd.code === 401) {
        const text = (cmd.parameters[0] as string) || ''
        if (text) texts.push(stripEscapeCodes(text))
      }

      if (cmd.code === 231 || cmd.code === 232) {
        const picName = (cmd.parameters[1] as string) || ''
        if (picName) pictures.push(picName)
      }

      const videoName = extractVideoName(cmd)
      if (videoName) {
        const fileExists = videoFileExists(gameInfo, videoName)
        if (fileExists) {
          if (firstVideoIndex === -1) firstVideoIndex = i
          if (videos[videos.length - 1] !== videoName) {
            videos.push(videoName)
          }
        }
      }
    }

    if (videos.length > 0) {
      if (videos.some(video => /^BC-/i.test(path.parse(video).name))) {
        scenes.push(...buildBootyCallScenes(gameInfo, mapId, mapName, event, pageIndex, videos, texts, pictures, list, characterNames))
      } else {
        const commandOffset = Math.max(0, firstVideoIndex)
        const commandEnd = list.length
        scenes.push(buildScene(gameInfo, mapId, mapName, event, pageIndex, commandOffset, commandEnd, videos, texts, pictures, list))
      }
    } else {
      const distinctPictures = [...new Set(pictures)]
      const nonGenericCount = distinctPictures.filter(p => !isGenericPicture(p)).length
      if (distinctPictures.length >= 10 && nonGenericCount > 0) {
        scenes.push(buildScene(gameInfo, mapId, mapName, event, pageIndex, 0, list.length, [], texts, pictures, list))
      }
    }
  }

  return scenes
}

function buildBootyCallScenes(
  gameInfo: GameInfo,
  mapId: number,
  mapName: string,
  event: { id: number; name: string; note: string; x: number; y: number },
  pageIndex: number,
  videos: string[],
  texts: string[],
  pictures: string[],
  list: GameCommand[],
  characterNames: Map<string, string>
): Scene[] {
  const groups = new Map<string, { character: string; action: string; outfit: number; videos: { name: string; part: number }[] }>()

  for (const video of videos) {
    const parsed = parseBootyCallVideo(video)
    if (!parsed) continue
    const key = `${parsed.character}-${parsed.action}-o${parsed.outfit}`
    const group = groups.get(key) || { ...parsed, videos: [] }
    if (!group.videos.some(item => item.name === video)) {
      group.videos.push({ name: video, part: parsed.part })
    }
    groups.set(key, group)
  }

  return [...groups.entries()].map(([key, group]) => {
    const orderedVideos = group.videos.sort((a, b) => a.part - b.part).map(item => item.name)
    const commands: GameCommand[] = orderedVideos.map(video => {
      const base = path.parse(video).name
      return {
        code: 355,
        parameters: [`Graphics.playVideo('movies/${base}.mp4'); if (Graphics._video) { Graphics._video.loop = true; } $gameMap._interpreter._waitCount = 999999;`],
        indent: 0
      }
    })
    const character = characterNames.get(group.character) || group.character
    const title = `${character} · ${group.action} · Outfit ${group.outfit}`

    return {
      id: `${mapId}-${event.id}-${pageIndex}-bc-${key}`,
      title,
      mapId,
      mapName,
      eventId: event.id,
      eventName: event.name || `EV${event.id.toString().padStart(3, '0')}`,
      startX: event.x,
      startY: event.y,
      pageIndex,
      commandOffset: 0,
      commandEnd: commands.length,
      commands,
      videos: resolveVideoPaths(gameInfo, orderedVideos),
      texts,
      pictures,
      category: 'booty-calls',
      bootyCall: {
        character,
        action: group.action,
        outfit: group.outfit
      },
      fullscreen: true
    }
  })
}

function parseBootyCallVideo(video: string): { character: string; action: string; part: number; outfit: number } | null {
  const name = path.parse(video).name
  const match = /^BC-([^-]+)-([A-Za-z]+?)(\d+)(?:O(\d+))?$/i.exec(name)
  if (!match) return null
  return {
    character: match[1],
    action: match[2],
    part: Number(match[3]),
    outfit: Number(match[4] || 1)
  }
}

function filterBootyCallCommands(commands: GameCommand[], videoNames: Set<string>): GameCommand[] {
  return filterSceneCommands(commands)
    .filter(command => {
      if ([102, 111, 112, 113, 402, 403, 404, 411, 412].includes(command.code)) return false
      if (command.code === 117 && [11, 265].includes(command.parameters[0] as number)) return false
      if (command.code !== 355 && command.code !== 655 && command.code !== 117) return true
      const script = String(command.parameters[0] || '')
      const match = /ysp\.VideoPlayer\.(?:newVideo|loadVideo|releaseVideo)\(['"]([^'"]+)/.exec(script)
      return !match || videoNames.has(match[1])
    })
    .flatMap(command => {
      const mapped: GameCommand[] = [{ ...command, indent: 0 }]
      if (command.code === 355 || command.code === 655) {
        const script = String(command.parameters[0] || '')
        if (/ysp\.VideoPlayer\.loadVideo\(['"]([^'"]+)/.test(script)) {
          mapped.push({ code: 230, parameters: [20], indent: 0 })
        }
      }
      return mapped
    })
}

function isGenericPicture(name: string): boolean {
  return /^(black|white|none|blank|transparent)$/i.test(name)
}

function extractVideoName(cmd: GameCommand): string | null {
  if (cmd.code === 261 && cmd.parameters.length > 0) {
    // Native Play Movie command
    return cmd.parameters[0] as string
  }

  if (cmd.code === 355 || cmd.code === 655) {
    const script = (cmd.parameters[0] as string) || ''
    // Use newVideo as the actual playback trigger; ignore loadVideo (preload only)
    const newMatch = script.match(/ysp\.VideoPlayer\.newVideo\(['"]([^'"]+)['"]/)
    if (newMatch) return newMatch[1]
  }

  // MZ plugin command: PKD_VPlayer ShowVAnim (parameters[3] holds the args object)
  if (cmd.code === 357 && cmd.parameters.length >= 4) {
    const pluginName = cmd.parameters[0] as string
    const pluginCommand = cmd.parameters[1] as string
    const args = cmd.parameters[3] as Record<string, unknown> | undefined
    if (pluginName === 'PKD_VPlayer' && pluginCommand === 'ShowVAnim' && args && args.id) {
      return String(args.id)
    }
    if (pluginName === 'DK_Video_Player' && pluginCommand === 'LoadVideo' && args && args.src) {
      return String(args.src)
    }
  }

  return null
}

function videoFileExists(gameInfo: GameInfo, name: string): boolean {
  const base = path.parse(name).name
  const exts = ['.webm', '.mp4']
  return exts.some(ext => fs.existsSync(path.join(gameInfo.moviesPath, `${base}${ext}`)))
}

function isSceneTerminator(cmd: GameCommand): boolean {
  // RPG Maker flow control: transfer, fade, label jump, branch end/loop break
  if (cmd.code === 201 || cmd.code === 221 || cmd.code === 222) return true
  if (cmd.code === 230 && (cmd.parameters[0] as number) > 120) return true
  if (cmd.code === 118 || cmd.code === 119 || cmd.code === 412 || cmd.code === 413) return true
  if (cmd.code === 402) return true // choice branch start

  // YSP_VideoPlayer stop / release
  if (cmd.code === 355 || cmd.code === 655) {
    const script = (cmd.parameters[0] as string) || ''
    if (/ysp\.VideoPlayer\.(stopVideoById|releaseVideo)/.test(script)) return true
  }

  return false
}

function buildScene(
  gameInfo: GameInfo,
  mapId: number,
  mapName: string,
  event: { id: number; name: string; note: string; x: number; y: number },
  pageIndex: number,
  commandOffset: number,
  commandEnd: number,
  videos: string[],
  texts: string[],
  pictures: string[],
  list: GameCommand[]
): Scene {
  const firstVideo = videos[0]
  const firstRealPicture = pictures.find(p => !isGenericPicture(p))
  const title = deriveSceneTitle(event.name, firstVideo, texts[0], firstRealPicture)
  const category = videos.some(video => /^BC-/i.test(path.parse(video).name))
    ? 'booty-calls'
    : deriveCategory(event.name, firstVideo, texts, pictures)

  return {
    id: `${mapId}-${event.id}-${pageIndex}-${commandOffset}`,
    title,
    mapId,
    mapName,
    eventId: event.id,
    eventName: event.name || `EV${event.id.toString().padStart(3, '0')}`,
    startX: event.x,
    startY: event.y,
    pageIndex,
    commandOffset,
    commandEnd,
    commands: filterSceneCommands(list.slice(commandOffset, commandEnd)),
    videos: resolveVideoPaths(gameInfo, videos),
    texts,
    pictures,
    category,
    fullscreen: true
  }
}

function buildCommonEventScene(gameInfo: GameInfo, ce: any): Scene {
  const list: GameCommand[] = ce.list || []
  const videos: string[] = []
  const texts: string[] = []
  const pictures: string[] = []

  for (const cmd of list) {
    if (cmd.code === 231 || cmd.code === 232) {
      const picName = (cmd.parameters[1] as string) || ''
      if (picName) pictures.push(picName)
    }

    const videoName = extractVideoName(cmd)
    if (videoName && videoFileExists(gameInfo, videoName)) {
      if (videos[videos.length - 1] !== videoName) videos.push(videoName)
    }

    if (cmd.code === 401 && cmd.parameters[0]) {
      texts.push(stripEscapeCodes(String(cmd.parameters[0])))
    }

    if (cmd.code === 355 || cmd.code === 655) {
      const script = (cmd.parameters[0] as string) || ''
      const match = script.match(/setValue\s*\(\s*21\s*,\s*["']([^"']+)["']\s*\)/)
      if (match) {
        const msg = match[1].replace(/^[A-Za-z]+#?\./, '')
        if (msg) texts.push(stripEscapeCodes(msg))
      }
    }
  }

  const title = ce.name.replace(/^SCN\s*[-–]\s*/i, '').trim()
  const firstVideo = videos[0] || ''

  return {
    id: `ce-${ce.id}`,
    title,
    mapId: 37,
    mapName: 'Scene Player',
    eventId: ce.id,
    eventName: 'Scene Player',
    startX: 8,
    startY: 7,
    pageIndex: 1,
    commandOffset: 0,
    commandEnd: list.length,
    commands: list,
    videos: resolveVideoPaths(gameInfo, videos),
    texts,
    pictures,
    category: deriveCategory(ce.name, firstVideo, texts),
    fullscreen: true
  }
}

function deriveSceneTitle(eventName: string, firstVideo: string, firstText: string, firstPicture?: string): string {
  if (eventName && eventName !== 'EV' && !/^EV\d+$/.test(eventName)) return eventName
  if (firstText) return firstText.slice(0, 40)
  if (firstVideo) return firstVideo
  if (firstPicture) return firstPicture
  return 'Scene'
}

function deriveCategory(eventName: string, firstVideo: string, texts: string[], pictures?: string[]): 'scenes' | 'booty-calls' | 'other' {
  const name = (eventName || '').trim()
  if (/^BCN\s*[-–]/i.test(name) || name.toLowerCase().startsWith('booty call') || /^BC-/i.test(path.parse(firstVideo || '').name)) return 'booty-calls'
  if (/^SCN\s*[-–]/i.test(name) || firstVideo || texts.length > 0 || (pictures && pictures.length > 0)) return 'scenes'
  return 'other'
}

function filterSceneCommands(commands: GameCommand[]): GameCommand[] {
  // Remove commands that would prompt the user or show in-game messages;
  // keep the load/isReady/loop structure intact.
  const skippedCodes = new Set([115, 119])
  return commands.filter(cmd => !skippedCodes.has(cmd.code))
}

function resolveVideoPaths(gameInfo: GameInfo, names: string[]): string[] {
  return names.map(name => {
    const base = path.parse(name).name
    for (const ext of ['.webm', '.mp4']) {
      const full = path.join(gameInfo.moviesPath, `${base}${ext}`)
      if (fs.existsSync(full)) return full
    }
    return path.join(gameInfo.moviesPath, `${base}.mp4`)
  })
}

function stripEscapeCodes(text: string): string {
  return text
    .replace(/\\[CcNnVvFfSsIiIiWwOo][^\\\s]*/g, '')
    .replace(/\\[<>\.\|\^!]/g, '')
    .replace(/\\fn<[^>]+>/g, '')
    .replace(/\\fs\[\d+\]/g, '')
    .replace(/\\c\[\d+\]/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\\/g, '')
    .trim()
}
