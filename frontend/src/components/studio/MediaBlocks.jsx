import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, Pause, Pencil, Play, Trash2, X } from 'lucide-react'
import { findBlocks } from '../../lib/studioBlocks'
import { audioBlobUrl, fmtDuration } from '../../lib/studioMedia'
import { studioMedia as copy } from '../../lib/copy'

/** A tiny gramophone for the tape: horn, arm and base. */
function Gramophone({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 21h13" />
      <path d="M7 21v-4h7v4" />
      <path d="M10.5 17V13" />
      <path d="M10.5 13c-2.2-.4-3.8-2.6-3.8-5.2 0-2 .9-3.6 2.4-4.2" />
      <path d="M9 3.6c3.6 0 8.2 3.2 9.4 6.9-1.9 1.2-4.9 1.4-7.9 2.5" />
    </svg>
  )
}

let playing = null // one audio at a time on the page

function usePlayer(url) {
  const audio = useRef(null)
  const [state, setState] = useState('idle') // idle | loading | playing
  const [error, setError] = useState(false)
  useEffect(
    () => () => {
      audio.current?.pause()
      if (playing === audio.current) playing = null
    },
    [],
  )
  const toggle = async () => {
    setError(false)
    try {
      if (!audio.current) {
        setState('loading')
        const a = new Audio(await audioBlobUrl(url))
        a.addEventListener('ended', () => setState('idle'))
        a.addEventListener('pause', () => setState('idle'))
        audio.current = a
      }
      const a = audio.current
      if (!a.paused) return a.pause()
      if (playing && playing !== a) playing.pause()
      playing = a
      await a.play()
      setState('playing')
    } catch {
      setState('idle')
      setError(true)
    }
  }
  return { state, error, toggle }
}

function Actions({ editLabel, onEdit, onRemove }) {
  return (
    <span className="media-actions">
      <button type="button" onClick={onEdit} aria-label={editLabel} title={editLabel}>
        <Pencil size={13} />
      </button>
      <button type="button" onClick={onRemove} aria-label={copy.removeFromPage} title={copy.removeFromPage}>
        <Trash2 size={13} />
      </button>
    </span>
  )
}

function LabelEditor({ value, placeholder, onSave, onCancel }) {
  const [text, setText] = useState(value)
  return (
    <form
      className="media-edit"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(text)
      }}
    >
      <input autoFocus value={text} maxLength={160} onChange={(e) => setText(e.target.value)} placeholder={placeholder} onKeyDown={(e) => e.key === 'Escape' && onCancel()} enterKeyHint="done" aria-label={placeholder} />
      <button type="submit" aria-label={copy.saveLabel}>
        <Check size={14} />
      </button>
      <button type="button" onClick={onCancel} aria-label="Cancelar">
        <X size={14} />
      </button>
    </form>
  )
}

export function ImageBlock({ block, style, onRelabel, onRemove }) {
  const [broken, setBroken] = useState(false)
  const [editing, setEditing] = useState(false)
  return (
    <figure className="media-block media-photo" style={style} data-kind="imagen">
      {broken ? (
        <p className="media-missing">{copy.missingImage}</p>
      ) : (
        <span className="photo-frame">
          <img src={`/api/studio/media/${block.token}`} alt={block.label || 'Imagen del escrito'} loading="lazy" onError={() => setBroken(true)} />
          <i className="corner tl" />
          <i className="corner tr" />
          <i className="corner bl" />
          <i className="corner br" />
        </span>
      )}
      <figcaption>
        {editing ? (
          <LabelEditor
            value={block.label}
            placeholder={copy.captionLabel}
            onCancel={() => setEditing(false)}
            onSave={(v) => {
              setEditing(false)
              onRelabel(block, v)
            }}
          />
        ) : (
          <span className="media-label">{block.label || ' '}</span>
        )}
      </figcaption>
      <Actions editLabel={copy.editCaption} onEdit={() => setEditing(true)} onRemove={() => onRemove(block)} />
    </figure>
  )
}

export function AudioBlock({ block, meta, loaded, style, onRelabel, onRemove }) {
  const player = usePlayer(`/api/studio/audio/${block.token}`)
  const [editing, setEditing] = useState(false)
  const missing = loaded && !meta
  const title = block.label || meta?.title || copy.untitledAudio
  return (
    <div className="media-block media-tape" style={style} data-kind="audio">
      <div className="tape-strip">
        <span className="tape-icon">
          <Gramophone />
        </span>
        <button type="button" className="tape-play" onClick={player.toggle} disabled={missing} aria-label={`${player.state === 'playing' ? copy.pause : copy.play}: ${title}`}>
          {player.state === 'playing' ? <Pause size={15} /> : <Play size={15} />}
        </button>
        {editing ? (
          <LabelEditor
            value={block.label}
            placeholder={copy.audioTitleLabel}
            onCancel={() => setEditing(false)}
            onSave={(v) => {
              setEditing(false)
              onRelabel(block, v)
            }}
          />
        ) : (
          <span className="media-label tape-title">{missing ? copy.missingAudio : player.error ? copy.playFailed : title}</span>
        )}
        {meta?.duration ? <span className="tape-time">{fmtDuration(meta.duration)}</span> : null}
      </div>
      <Actions editLabel={copy.editTitle} onEdit={() => setEditing(true)} onRemove={() => onRemove(block)} />
    </div>
  )
}

/**
 * The pictures and tapes pasted on the page. The textarea stays the only editor: each medium is its
 * marker line (kept out of the way under the card) plus the empty lines reserved under it, and this
 * layer sits exactly over those lines, measured the same way as the caret.
 */
export default function MediaBlocks({ content, textRef, measure, lineHeightPx, audios, audiosLoaded, onRelabel, onRemove }) {
  const blocks = useMemo(() => findBlocks(content).slice(0, 60), [content])
  const [boxes, setBoxes] = useState([])
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const el = textRef.current
    if (!el) return
    const bump = () => setTick((t) => t + 1)
    const ro = new ResizeObserver(bump)
    ro.observe(el)
    document.fonts?.ready?.then(bump)
    return () => ro.disconnect()
  }, [textRef])

  useLayoutEffect(() => {
    const el = textRef.current
    if (!el || !blocks.length) {
      setBoxes((b) => (b.length ? [] : b))
      return
    }
    setBoxes(
      blocks.map((b) => {
        const top = measure(el, b.start)
        const lastTop = measure(el, b.reserved ? b.lastLine : Math.max(b.start, b.markerEnd - 1))
        return { top, height: Math.max(lineHeightPx, lastTop + lineHeightPx - top) }
      }),
    )
  }, [blocks, measure, lineHeightPx, tick, textRef])

  if (!blocks.length || boxes.length !== blocks.length) return null
  return (
    <div className="media-layer" aria-label="Imágenes y audios de la hoja">
      {blocks.map((b, i) => {
        const style = { top: boxes[i].top, height: boxes[i].height }
        return b.kind === 'imagen' ? (
          <ImageBlock key={`${b.token}-${i}`} block={b} style={style} onRelabel={onRelabel} onRemove={onRemove} />
        ) : (
          <AudioBlock key={`${b.token}-${i}`} block={b} meta={audios?.[b.token]} loaded={audiosLoaded} style={style} onRelabel={onRelabel} onRemove={onRemove} />
        )
      })}
    </div>
  )
}
