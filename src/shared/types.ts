export interface GameInfo {
  folder: string
  wwwPath: string
  engine: 'mv' | 'mz'
  rpgMakerVersion: string
  title: string
  dataPath: string
  moviesPath: string
}

export interface Scene {
  id: string
  title: string
  mapId: number
  mapName: string
  eventId: number
  eventName: string
  startX: number
  startY: number
  pageIndex: number
  commandOffset: number
  commandEnd: number
  commands: GameCommand[]
  videos: string[]
  texts: string[]
  pictures: string[]
  category: 'scenes' | 'booty-calls' | 'other'
  bootyCall?: {
    character: string
    action: string
    outfit: number
  }
  thumbnail?: string
  fullscreen: boolean
}

export interface GameCommand {
  code: number
  indent: number
  parameters: unknown[]
}

export interface GameEventPage {
  conditions: Record<string, unknown>
  list: GameCommand[]
  moveRoute?: unknown
}

export interface GameEvent {
  id: number
  name: string
  note: string
  pages: GameEventPage[]
  x: number
  y: number
}

export interface GameMap {
  id: number
  displayName: string
  name: string
  events: (GameEvent | null)[]
  parallaxName: string
  note: string
}

export interface GameMapInfo {
  id: number
  name: string
  order: number
  parentId: number
  expanded: boolean
}
