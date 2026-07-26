import { useState } from 'react'
import type { GameInfo, Scene } from '../shared/types'
import './Player.css'

interface PlayerProps {
  scene: Scene
  gameInfo: GameInfo
  onClose: () => void
  onNextScene?: () => void
  onPrevScene?: () => void
}

export default function Player({ scene, gameInfo, onClose, onNextScene, onPrevScene }: PlayerProps) {
  const [launching, setLaunching] = useState(false)

  const handleLaunch = async () => {
    setLaunching(true)
    try {
      await window.electronAPI.launchScene(gameInfo, scene)
    } catch (err) {
      console.error('Launch failed:', err)
    } finally {
      setLaunching(false)
    }
  }

  return (
    <div className="player-panel">
      <div className="player-header">
        <div className="player-title">
          <h2>{scene.title}</h2>
          <div className="player-subtitle">{scene.mapName} · {scene.eventName}</div>
        </div>
        <button className="close" onClick={onClose}>✕</button>
      </div>

      <div className="player-stage">
        <button className="launch-button" onClick={handleLaunch} disabled={launching}>
          {launching ? 'Launching...' : '▶ Play Scene in Game'}
        </button>
      </div>

      <div className="player-controls">
        <button onClick={onPrevScene} disabled={!onPrevScene}>← Prev</button>
        <button onClick={onNextScene} disabled={!onNextScene}>Next →</button>
      </div>

      {scene.texts.length > 0 && (
        <div className="player-texts">
          {scene.texts.map((t, i) => <p key={i}>{t}</p>)}
        </div>
      )}

      <div className="part-info">{scene.videos.length} parts · {scene.category.toUpperCase()}</div>
    </div>
  )
}
