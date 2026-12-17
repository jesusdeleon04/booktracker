import { useEffect, useRef, useState } from 'react'
import { Check, ImagePlus, X } from 'lucide-react'
import { SongPicker } from '../PieceForm'
import { T } from '../../../lib/pareja/copy'
import { A } from '../../../lib/pareja/album'
import { KINDS } from '../../../lib/pareja/kinds'

const ORDER = ['memory', 'milestone', 'quote', 'photo', 'song', 'video']
const AUTOSAVE = 900

/** Is there anything worth keeping yet? (nothing blank is ever saved) */
export function readyToSave(v, fields) {
  if (fields === 'note') return Boolean(v.note?.trim())
  if (fields === 'layout') return true
  if (v.kind === 'photo') return Boolean(v.file || v.hasPhoto)
  if (v.kind === 'song') return Boolean(v.song || v.hasMusic || (v.title?.trim() && v.url?.trim().startsWith('http')))
  if (v.kind === 'video') return Boolean(v.title?.trim() && v.url?.trim().startsWith('http'))
  return Boolean(v.title?.trim() || v.body?.trim())
}

const LINK = /^https?:\/\/\S+$/i

/** What is wrong with the link of a song or a video, or ''. Nothing else needs one. */
export function linkProblem(v, fields) {
  if (fields !== 'piece' || !['song', 'video'].includes(v.kind) || v.song || v.hasMusic) return ''
  const url = v.url?.trim()
  if (url) return LINK.test(url) ? '' : A.badLink
  if (!(v.title?.trim() || v.body?.trim())) return '' // nothing written: there is nothing to lose
  return v.kind === 'song' ? A.needSong : A.needVideo
}

/**
 * A piece written straight onto the page. It saves by itself while you write; «Hecho», Esc or a click outside confirm.
 * `fields`: 'piece' (a new or own piece), 'note' (a loose paper) or 'layout' (what you wrote on someone's pasted piece).
 */
export default function InlinePiece({ value, fields = 'piece', isNew, onSave, onDone, bar, style, className = '' }) {
  const [v, setV] = useState(value)
  const [preview, setPreview] = useState(null)
  const [savedKind, setSavedKind] = useState(null)
  const [problem, setProblem] = useState('')
  const box = useRef(null)
  const latest = useRef(value)
  const dirty = useRef(false)
  const timer = useRef(null)
  const queue = useRef(Promise.resolve(true))
  const set = (patch) => {
    dirty.current = true
    setProblem('')
    latest.current = { ...latest.current, ...patch }
    setV(latest.current)
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, AUTOSAVE)
  }
  // saves go one after another, so a new piece is created exactly once
  const flush = () => {
    clearTimeout(timer.current)
    queue.current = queue.current.then(async () => {
      if (!dirty.current || !readyToSave(latest.current, fields)) return true
      dirty.current = false
      try {
        const { kind } = latest.current
        await onSave(latest.current)
        setSavedKind(kind)
        return true
      } catch (err) {
        dirty.current = true
        setProblem(err.message)
        return false
      }
    })
    return queue.current
  }
  const done = async () => {
    const wrong = dirty.current ? linkProblem(latest.current, fields) : ''
    if (wrong) return setProblem(wrong)
    if (await flush()) onDone()
  }
  const doneRef = useRef(done)
  doneRef.current = done

  useEffect(() => {
    const outside = (e) => {
      if (box.current && !box.current.contains(e.target) && !e.target.closest?.('[role="dialog"]')) doneRef.current()
    }
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      clearTimeout(timer.current)
    }
  }, [])
  useEffect(() => {
    box.current?.querySelector('textarea, input:not([type="file"])')?.focus({ preventScroll: true })
  }, [v.kind])
  useEffect(() => {
    if (!v.file || !URL.createObjectURL) return undefined
    const url = URL.createObjectURL(v.file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [v.file])

  const drop = (e) => {
    const file = e.dataTransfer?.files?.[0]
    if (v.kind !== 'photo' || !file?.type.startsWith('image/')) return
    e.preventDefault()
    set({ file })
  }
  const line = (name, label, more = {}) => <input className="inline-line" aria-label={label} placeholder={label} value={v[name] || ''} onChange={(e) => set({ [name]: e.target.value })} {...more} />
  const area = (name, label, max) => <textarea className="inline-area" aria-label={label} placeholder={label} value={v[name] || ''} maxLength={max} rows={4} onChange={(e) => set({ [name]: e.target.value })} />

  return (
    <div
      ref={box} className={`inline-piece kind-${fields === 'piece' ? v.kind : fields} ${className}`} style={style} role="group" aria-label={fields === 'note' ? A.scrap : T.libro.addPiece}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); done() } }}
      onPointerDown={(e) => e.stopPropagation()} onDragOver={(e) => e.preventDefault()} onDrop={drop}
    >
      {fields === 'piece' && isNew && (
        <div className="inline-kinds" role="group" aria-label={T.libro.addPiece}>
          {/* once saved, a photo stays a photo and words stay words */}
          {ORDER.filter((k) => !savedKind || (k === 'photo') === (savedKind === 'photo')).map((k) => {
            const Icon = KINDS[k].icon
            return <button key={k} type="button" className="inline-kind" aria-pressed={v.kind === k} aria-label={T.piece.kinds[k]} title={T.piece.kinds[k]} onClick={() => set({ kind: k })}><Icon size={15} /></button>
          })}
        </div>
      )}
      {fields === 'note' && area('note', A.note, 4000)}
      {fields === 'layout' && <>{line('caption', A.caption, { maxLength: 200 })}{area('note', A.note, 4000)}</>}
      {fields === 'piece' && (
        <>
          {v.kind === 'photo' && (
            preview ? <img src={preview} alt="" /> : !v.hasPhoto && (
              <label className="inline-drop">
                <ImagePlus size={20} /> {T.piece.pickPhoto}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => e.target.files?.[0] && set({ file: e.target.files[0] })} />
              </label>
            )
          )}
          {v.kind === 'song' && isNew && !v.url && <SongPicker song={v.song || null} onPick={(song) => set({ song })} />}
          {!(v.kind === 'song' && v.song) && line('title', T.piece.title, { maxLength: 200 })}
          {v.kind !== 'video' && area('body', v.kind === 'song' ? T.music.dedication : T.piece.body, 20000)}
          {(v.kind === 'video' || (v.kind === 'song' && !v.song)) && line('url', `${T.piece.url} (https://…)`, { inputMode: 'url', 'aria-invalid': Boolean(problem), onBlur: () => v.url?.trim() && setProblem(linkProblem(v, fields)) })}
          {v.kind === 'quote' && line('source', T.piece.source, { maxLength: 200 })}
          <input type="date" className="inline-line" aria-label={T.piece.date} value={v.happenedOn || ''} onChange={(e) => set({ happenedOn: e.target.value })} />
        </>
      )}
      {problem && <p className="inline-problem" role="alert">{problem}</p>}
      <div className="inline-bar">
        {bar?.({ flush })}
        {isNew && <button type="button" className="album-tool" aria-label={T.piece.cancel} title={T.piece.cancel} onClick={() => { dirty.current = false; clearTimeout(timer.current); onDone() }}><X size={17} /></button>}
        <button type="button" className="btn btn-primary min-h-11" onClick={done}><Check size={15} /> {A.done}</button>
      </div>
    </div>
  )
}
