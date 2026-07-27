import { createRequire } from 'module'
import type { GameInfo, Scene } from '../shared/types.js'

const electron = createRequire(import.meta.url)('electron')
const { contextBridge, ipcRenderer } = electron

export interface API {
  selectGameFolder: () => Promise<string | null>
  selectGameApp: () => Promise<string | null>
  discoverGame: (folder: string) => Promise<GameInfo | null>
  parseScenes: (gameInfo: GameInfo) => Promise<Scene[]>
  launchScene: (gameInfo: GameInfo, scene: Scene) => Promise<void>
  getRendererScale: () => Promise<{ zoomFactor: number; zoomLevel: number }>
}

contextBridge.exposeInMainWorld('electronAPI', {
  selectGameFolder: () => ipcRenderer.invoke('select-game-folder'),
  selectGameApp: () => ipcRenderer.invoke('select-game-app'),
  discoverGame: (folder: string) => ipcRenderer.invoke('discover-game', folder),
  parseScenes: (gameInfo: GameInfo) => ipcRenderer.invoke('parse-scenes', gameInfo),
  launchScene: (gameInfo: GameInfo, scene: Scene) => ipcRenderer.invoke('launch-scene', gameInfo, scene),
  getRendererScale: () => ipcRenderer.invoke('get-renderer-scale')
} as API)
