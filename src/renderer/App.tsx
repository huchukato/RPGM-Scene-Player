import { useMemo, useState } from 'react'
import type { GameInfo, Scene } from '../shared/types'
import Player from './Player'
import './App.css'

declare global {
  interface Window {
    electronAPI: {
      selectGameFolder: () => Promise<string | null>
      selectGameApp: () => Promise<string | null>
      discoverGame: (folder: string) => Promise<GameInfo | null>
      parseScenes: (gameInfo: GameInfo) => Promise<Scene[]>
      launchScene: (gameInfo: GameInfo, scene: Scene) => Promise<void>
    }
  }
}

type CategoryKey = 'all' | 'scenes' | 'booty-calls' | 'other'

const categoryLabels: Record<Exclude<CategoryKey, 'all'>, string> = {
  scenes: 'Scenes',
  'booty-calls': 'Booty Calls',
  other: 'Other'
}

interface BootyCallGroup {
  id: string
  character: string
  outfit: number
  scenes: Scene[]
  thumbnail?: string
}

function App() {
  const [gameInfo, setGameInfo] = useState<GameInfo | null>(null)
  const [scenes, setScenes] = useState<Scene[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<CategoryKey>('all')
  const [selectedScene, setSelectedScene] = useState<Scene | null>(null)
  const [selectedBootyCallGroup, setSelectedBootyCallGroup] = useState<BootyCallGroup | null>(null)

  const loadGame = async (folder: string | null) => {
    if (!folder) {
      setLoading(false)
      return
    }
    const info = await window.electronAPI.discoverGame(folder)
    if (!info) {
      setError('Game folder not recognized. Select a macOS .app bundle or a folder containing data/ and movies/.')
      setLoading(false)
      return
    }
    setGameInfo(info)
    const parsed = await window.electronAPI.parseScenes(info)
    setScenes(parsed)
    setSelectedScene(null)
    setSelectedBootyCallGroup(null)
    setLoading(false)
  }

  const openGameApp = async () => {
    setLoading(true)
    setError(null)
    try {
      const appPath = await window.electronAPI.selectGameApp()
      await loadGame(appPath)
    } catch (err: any) {
      setError(err.message || 'Unknown error')
      setLoading(false)
    }
  }

  const openGameFolder = async () => {
    setLoading(true)
    setError(null)
    try {
      const folder = await window.electronAPI.selectGameFolder()
      await loadGame(folder)
    } catch (err: any) {
      setError(err.message || 'Unknown error')
      setLoading(false)
    }
  }

  const handleSceneClick = (scene: Scene) => {
    setSelectedScene(scene)
  }

  const filteredScenes = useMemo(() => {
    const q = search.toLowerCase()
    return scenes.filter(s => {
      const matchesCategory = category === 'all' || s.category === category
      const matchesSearch = !q ||
        s.title.toLowerCase().includes(q) ||
        s.mapName.toLowerCase().includes(q) ||
        s.eventName.toLowerCase().includes(q) ||
        s.texts.some(t => t.toLowerCase().includes(q))
      return matchesCategory && matchesSearch
    })
  }, [scenes, search, category])

  const bootyCallGroups = useMemo(() => {
    const groups = new Map<string, BootyCallGroup>()
    for (const scene of filteredScenes) {
      if (scene.category !== 'booty-calls' || !scene.bootyCall) continue
      const { character, outfit } = scene.bootyCall
      const id = `${character}-${outfit}`
      const group = groups.get(id) || { id, character, outfit, scenes: [], thumbnail: scene.thumbnail }
      group.scenes.push(scene)
      groups.set(id, group)
    }
    return [...groups.values()].sort((a, b) => a.character.localeCompare(b.character) || a.outfit - b.outfit)
  }, [filteredScenes])

  const nonBootyCallScenes = useMemo(
    () => filteredScenes.filter(scene => scene.category !== 'booty-calls'),
    [filteredScenes]
  )

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: scenes.length }
    scenes.forEach(s => { counts[s.category] = (counts[s.category] || 0) + 1 })
    return counts
  }, [scenes])

  const categoryTabs = useMemo(() => {
    const present = new Set(scenes.map(s => s.category))
    const tabs: { key: CategoryKey; label: string }[] = [{ key: 'all', label: 'All' }]
    ;(['scenes', 'booty-calls', 'other'] as const).forEach(k => {
      if (present.has(k)) tabs.push({ key: k, label: categoryLabels[k] })
    })
    return tabs
  }, [scenes])

  const selectedIndex = selectedScene ? filteredScenes.findIndex(s => s.id === selectedScene.id) : -1

  const goToScene = (delta: number) => {
    if (selectedIndex === -1 || filteredScenes.length === 0) return
    const next = selectedIndex + delta
    if (next >= 0 && next < filteredScenes.length) {
      setSelectedScene(filteredScenes[next])
    }
  }

  return (
    <div className="app">
      <header className="header">
        <h1>RPGM Scene Player</h1>
        <div className="header-actions">
          <button onClick={openGameApp}>
            {loading ? 'Scanning...' : '.app'}
          </button>
          <button onClick={openGameFolder}>
            {loading ? 'Scanning...' : 'Folder'}
          </button>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      {gameInfo && (
        <div className="toolbar">
          <div className="game-title">{gameInfo.title}</div>
          <input
            type="text"
            placeholder="Search scenes..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <div className="count">{selectedBootyCallGroup ? selectedBootyCallGroup.scenes.length : nonBootyCallScenes.length + bootyCallGroups.length} / {scenes.length}</div>
        </div>
      )}

      {selectedScene && gameInfo && (
        <Player
          key={selectedScene.id}
          scene={selectedScene}
          gameInfo={gameInfo}
          onClose={() => setSelectedScene(null)}
          onNextScene={() => goToScene(1)}
          onPrevScene={() => goToScene(-1)}
        />
      )}

      {selectedBootyCallGroup && (
        <div className="booty-call-chooser">
          <button onClick={() => setSelectedBootyCallGroup(null)}>← Back to Booty Calls</button>
          <div>
            <strong>{selectedBootyCallGroup.character} — Outfit {selectedBootyCallGroup.outfit}</strong>
            <span>Select a Booty Call</span>
          </div>
        </div>
      )}

      <main className="scene-grid">
        {selectedBootyCallGroup ? selectedBootyCallGroup.scenes.map(scene => (
          <div
            key={scene.id}
            className={`scene-card ${selectedScene?.id === scene.id ? 'active' : ''}`}
            onClick={() => handleSceneClick(scene)}
          >
            <div className="thumb">
              {scene.thumbnail ? <img src={scene.thumbnail} alt={scene.title} /> : <div className="thumb-placeholder">▶</div>}
            </div>
            <div className="meta">
              <div className="scene-title">{scene.bootyCall?.action}</div>
              <div className="scene-subtitle">{scene.mapName}</div>
              <div className="scene-tags">
                <span className="tag booty-calls">Booty Call</span>
                <span className="tag">{scene.videos.length} parts</span>
              </div>
            </div>
          </div>
        )) : <>
          {nonBootyCallScenes.map(scene => (
            <div
              key={scene.id}
              className={`scene-card ${selectedScene?.id === scene.id ? 'active' : ''}`}
              onClick={() => handleSceneClick(scene)}
            >
              <div className="thumb">
                {scene.thumbnail ? <img src={scene.thumbnail} alt={scene.title} /> : <div className="thumb-placeholder">▶</div>}
              </div>
              <div className="meta">
                <div className="scene-title" title={scene.title}>{scene.title}</div>
                <div className="scene-subtitle">{scene.mapName} · {scene.eventName}</div>
                <div className="scene-tags">
                  <span className={`tag ${scene.category}`}>{categoryLabels[scene.category]}</span>
                  <span className="tag">{scene.videos.length} parts</span>
                </div>
              </div>
            </div>
          ))}
          {bootyCallGroups.map(group => (
            <div key={group.id} className="scene-card booty-call-group" onClick={() => setSelectedBootyCallGroup(group)}>
              <div className="thumb">
                {group.thumbnail ? <img src={group.thumbnail} alt={`${group.character} Outfit ${group.outfit}`} /> : <div className="thumb-placeholder">▶</div>}
              </div>
              <div className="meta">
                <div className="scene-title">{group.character} — Outfit {group.outfit}</div>
                <div className="scene-subtitle">Select a Booty Call</div>
                <div className="scene-tags">
                  <span className="tag booty-calls">Booty Calls</span>
                  <span className="tag">{group.scenes.length} actions</span>
                </div>
              </div>
            </div>
          ))}
        </>}
      </main>

      {gameInfo && (
        <div className="category-bar">
          {categoryTabs.map(c => (
            <button
              key={c.key}
              className={`category-tab ${category === c.key ? 'active' : ''}`}
              onClick={() => {
                setCategory(c.key as CategoryKey)
                setSelectedBootyCallGroup(null)
              }}
            >
              {c.label}
              <span className="category-count">{categoryCounts[c.key] || 0}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default App
