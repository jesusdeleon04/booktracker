import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Plus, X } from 'lucide-react'
import { api } from '../../lib/api'
import { studioApi, newClientKey } from '../../lib/studio'
import { plainText } from '../../lib/studioBlocks'
import { readingOrder } from './book/BookStrip'
import { flatten, withKeys } from '../../lib/outline'
import { reference as copy, studioBook } from '../../lib/copy'
import './versions.css'

export const NOTE_KIND = 'nota'

/** Another chapter of the book, or a note, kept in view while writing. Read only. */
export default function ReferencePanel({ bookId, writingId, onClose }) {
  const [chapters, setChapters] = useState([])
  const [notes, setNotes] = useState([])
  const [pick, setPick] = useState('')
  const [doc, setDoc] = useState(null)
  const [failed, setFailed] = useState(false)
  const [own, setOwn] = useState(null) // this chapter's notes and aim, from the book's index

  useEffect(() => {
    let live = true
    if (bookId)
      api
        .get(`/studio/books/${bookId}`)
        .then((s) => {
          if (!live) return
          setChapters(readingOrder(s).filter((c) => c.writingId !== writingId))
          const mine = s.items ? flatten(withKeys(s.items)).find((r) => r.node.kind === 'writing' && r.node.writingId === writingId) : null
          setOwn(mine ? { notes: mine.node.extra?.notes || '', goal: Number(mine.node.extra?.goal) || 0 } : null)
        })
        .catch(() => {})
    studioApi.overview().then((o) => live && setNotes(o.writings.filter((w) => w.kind === NOTE_KIND && w.id !== writingId))).catch(() => {})
    return () => {
      live = false
    }
  }, [bookId, writingId])

  useEffect(() => {
    let live = true
    setDoc(null)
    setFailed(false)
    if (pick) studioApi.get(Number(pick)).then((w) => live && setDoc(w)).catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [pick])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const addNote = async () => {
    const made = await studioApi.create({ title: `${copy.noteTitle} ${notes.length + 1}`, content: '', kind: NOTE_KIND, clientKey: newClientKey() })
    setNotes((n) => [made, ...n])
    setPick(String(made.id))
  }

  return (
    <aside className="studio-chrome ref-panel" aria-label={copy.title}>
      <div className="flex items-center gap-2">
        <h2 className="mr-auto font-display text-2xl">{copy.title}</h2>
        <button type="button" className="btn btn-ghost btn-icon btn-sm v-touch" onClick={onClose} aria-label={copy.close}>
          <X size={16} />
        </button>
      </div>
      <div className="flex gap-2">
        <select className="field min-w-0 flex-1" value={pick} onChange={(e) => setPick(e.target.value)} aria-label={copy.pick}>
          <option value="">{copy.pick}</option>
          {chapters.length > 0 && (
            <optgroup label={copy.chapters}>
              {chapters.map((c) => (
                <option key={c.writingId} value={c.writingId}>
                  {c.title || studioBook.untitled}
                </option>
              ))}
            </optgroup>
          )}
          {notes.length > 0 && (
            <optgroup label={copy.notes}>
              {notes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title || studioBook.untitled}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <button type="button" className="btn btn-sm v-touch" onClick={() => addNote().catch(() => setFailed(true))}>
          <Plus size={14} /> {copy.newNote}
        </button>
      </div>
      {own && (own.notes || own.goal > 0) && (
        <section className="ref-own" aria-label={copy.ownNotes}>
          <p className="kicker">{copy.ownNotes}</p>
          {own.goal > 0 && <p className="text-xs text-ink-2">{copy.ownGoal(own.goal)}</p>}
          {own.notes && <div className="ref-text ref-notes">{own.notes}</div>}
          <Link className="text-xs underline" to={`/estudio/libro/${bookId}`}>
            {copy.editOwn}
          </Link>
        </section>
      )}
      {failed && <p className="text-sm text-ember">{copy.failed}</p>}
      {doc ? (
        <>
          <p className="wk-meta text-xs text-ink-2">
            {copy.readonly} ·{' '}
            <Link className="underline" to={`/estudio/escrito/${doc.id}`}>
              {copy.edit}
            </Link>
          </p>
          <div className="ref-text" tabIndex={0}>
            {plainText(doc.content)}
          </div>
        </>
      ) : (
        <p className="text-sm text-ink-2">{copy.empty}</p>
      )}
    </aside>
  )
}
