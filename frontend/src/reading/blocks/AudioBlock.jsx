import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { audioBlobUrl } from '../../lib/studioMedia'

const fmt = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00')

/** A small player in brass and wood. Never autoplays; keyboard and screen-reader friendly. */
export default function AudioBlock({ src, title = 'Audio' }) {
  const ref = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [dur, setDur] = useState(0)
  // the studio's audios are only served with the session: they are fetched with it and played as a blob
  const needsSession = typeof src === 'string' && src.startsWith('/api/')
  const [resolved, setResolved] = useState(false)

  useEffect(() => {
    const a = ref.current
    if (!a) return
    const sync = () => {
      setTime(a.currentTime)
      setDur(a.duration)
    }
    const stop = () => setPlaying(false)
    a.addEventListener('timeupdate', sync)
    a.addEventListener('loadedmetadata', sync)
    a.addEventListener('ended', stop)
    return () => {
      a.removeEventListener('timeupdate', sync)
      a.removeEventListener('loadedmetadata', sync)
      a.removeEventListener('ended', stop)
      a.pause()
    }
  }, [src])

  const toggle = async () => {
    const a = ref.current
    if (!a) return
    if (needsSession && !resolved) {
      try {
        a.src = await audioBlobUrl(src)
        setResolved(true)
      } catch {
        return
      }
    }
    if (a.paused) a.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
    else {
      a.pause()
      setPlaying(false)
    }
  }

  return (
    <div className="rr-audio" role="group" aria-label={title}>
      <audio ref={ref} src={needsSession ? undefined : src} preload="none" />
      <button type="button" className="rr-audio-btn" onClick={toggle} aria-label={playing ? `Pausar ${title}` : `Reproducir ${title}`}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <span className="rr-audio-title">{title}</span>
      <input
        type="range"
        className="slider rr-audio-bar"
        min={0}
        max={dur || 0}
        step={0.1}
        value={time}
        aria-label="Posición del audio"
        onChange={(e) => {
          if (ref.current) ref.current.currentTime = Number(e.target.value)
          setTime(Number(e.target.value))
        }}
      />
      <span className="rr-audio-time">
        {fmt(time)} / {fmt(dur)}
      </span>
    </div>
  )
}
