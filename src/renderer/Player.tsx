import { useEffect, useRef, useState } from 'react'
import type { GameInfo, Scene } from '../shared/types'
import './Player.css'

interface PlayerProps {
  scene: Scene
  gameInfo: GameInfo
  onClose: () => void
  onNextScene?: () => void
  onPrevScene?: () => void
}

function videoUrl(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`
}

export default function Player({ scene, gameInfo, onClose, onNextScene, onPrevScene }: PlayerProps) {
  const [partIndex, setPartIndex] = useState(0)
  const [loopPart, setLoopPart] = useState(0)
  const [loopScene, setLoopScene] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [remainingLoops, setRemainingLoops] = useState(1)
  const [launching, setLaunching] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const pendingAutoplay = useRef(false)

  const totalParts = scene.videos.length

  useEffect(() => {
    setPartIndex(0)
    setCurrentTime(0)
    setDuration(0)
    setPlaying(false)
    setRemainingLoops(Math.max(1, loopPart))
    pendingAutoplay.current = false
  }, [scene, loopPart])

  useEffect(() => {
    setRemainingLoops(Math.max(1, loopPart))
    setCurrentTime(0)
  }, [partIndex, loopPart])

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

  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      video.play().catch(() => {})
    } else {
      video.pause()
    }
  }

  const goToPart = (delta: number) => {
    const next = partIndex + delta
    if (next >= 0 && next < totalParts) {
      setPartIndex(next)
    } else if (delta > 0 && loopScene) {
      setPartIndex(0)
    }
  }

  const handlePrev = () => {
    const video = videoRef.current
    if (video && video.currentTime > 1) {
      video.currentTime = 0
      return
    }
    pendingAutoplay.current = playing
    goToPart(-1)
  }

  const handleNext = () => {
    pendingAutoplay.current = playing
    goToPart(1)
  }

  const toggleLoopPart = () => {
    setLoopPart(prev => (prev + 1) % 6)
  }

  const toggleFullscreen = () => {
    const video = videoRef.current
    if (!video) return
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    } else {
      video.requestFullscreen().catch(() => {})
    }
  }

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = Number(e.target.value)
    setCurrentTime(video.currentTime)
  }

  const onLoadedMetadata = () => {
    const video = videoRef.current
    if (!video) return
    setDuration(video.duration)
    if (pendingAutoplay.current) {
      video.play().then(() => {
        pendingAutoplay.current = false
        setPlaying(true)
      }).catch(() => {
        pendingAutoplay.current = false
      })
    }
  }

  const onTimeUpdate = () => {
    const video = videoRef.current
    if (!video) return
    setCurrentTime(video.currentTime)
  }

  const onEnded = () => {
    if (remainingLoops > 1) {
      const video = videoRef.current
      setRemainingLoops(remainingLoops - 1)
      if (video) {
        video.currentTime = 0
        video.play().catch(() => {})
      }
      return
    }

    pendingAutoplay.current = true
    if (partIndex < totalParts - 1) {
      setPartIndex(partIndex + 1)
    } else if (loopScene) {
      setPartIndex(0)
    } else {
      pendingAutoplay.current = false
      setPlaying(false)
    }
  }

  const onPlay = () => setPlaying(true)
  const onPause = () => setPlaying(false)

  const formatTime = (t: number) => {
    const m = Math.floor(t / 60)
    const s = Math.floor(t % 60)
    return `${m}:${s.toString().padStart(2, '0')}`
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
        <video
          ref={videoRef}
          src={videoUrl(scene.videos[partIndex] || '')}
          onLoadedMetadata={onLoadedMetadata}
          onTimeUpdate={onTimeUpdate}
          onEnded={onEnded}
          onPlay={onPlay}
          onPause={onPause}
          controls={false}
          playsInline
        />
      </div>

      <div className="seek-row">
        <span className="time">{formatTime(currentTime)}</span>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(currentTime, duration || 0)}
          onChange={handleSeek}
          className="seek-bar"
        />
        <span className="time">{formatTime(duration)}</span>
      </div>

      <div className="player-controls">
        <button onClick={handlePrev} disabled={!onPrevScene || partIndex === 0}>← Prev</button>
        <button onClick={togglePlay} className="play-pause">
          {playing ? '⏸ Pause' : '▶ Play'}
        </button>
        <button onClick={handleNext} disabled={!onNextScene || partIndex === totalParts - 1}>Next →</button>
        <button
          onClick={toggleLoopPart}
          className={loopPart > 0 ? 'active' : ''}
          title="Repeat each part N times before advancing"
        >
          {loopPart > 0 ? `Loop Part x${loopPart}` : 'Loop Part Off'}
        </button>
        <button
          onClick={() => setLoopScene(v => !v)}
          className={loopScene ? 'active' : ''}
        >
          {loopScene ? 'Loop Scene On' : 'Loop Scene Off'}
        </button>
        <button onClick={toggleFullscreen} title="Fullscreen">⛶</button>
        <button onClick={handleLaunch} disabled={launching} className="launch-button">
          {launching ? 'Launching...' : 'Play Scene in Game'}
        </button>
      </div>

      <div className="part-info">
        Part {partIndex + 1} of {totalParts} · {scene.category.toUpperCase()}
      </div>

      {scene.texts.length > 0 && (
        <div className="player-texts">
          {scene.texts.map((t, i) => <p key={i}>{t}</p>)}
        </div>
      )}
    </div>
  )
}
