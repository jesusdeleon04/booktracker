import { useEffect, useId, useMemo, useState } from 'react'
import { Dialog } from '../../ui/Dialog'
import { Spinner } from '../../ui/Bits'
import { api } from '../../../lib/api'
import { studioBook as copy } from '../../../lib/copy'

/**
 * «Traer de tu biblioteca»: your writings from other books (or loose) come into this book as guests, by
 * reference. Nothing is copied; the server only lists titles and counts. `onBring(writings, parentKey)`
 * places them through the same save queue as every other change of the index.
 */
export default function LibraryDialog({ open, onClose, bookId, parts, onBring }) {
  const [q, setQ] = useState('')
  const [from, setFrom] = useState('')
  const [shelf, setShelf] = useState([])
  const [list, setList] = useState(null)
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState(() => new Set())
  const [where, setWhere] = useState('')
  const searchId = useId()

  useEffect(() => {
    if (!open) return
    setPicked(new Set())
    setQ('')
    setFrom('')
    setWhere('')
    api.get('/studio/books').then((r) => setShelf((r.books || []).filter((b) => b.id !== bookId))).catch(() => {})
  }, [open, bookId])

  useEffect(() => {
    if (!open) return
    let live = true
    const t = setTimeout(() => {
      setFailed(false)
      api
        .get(`/studio/books/${bookId}/library`, { q, from })
        .then((r) => live && setList(r.writings))
        .catch(() => live && (setFailed(true), setList([])))
    }, 220)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [open, bookId, q, from])

  const toggle = (id) =>
    setPicked((s) => {
      const n = new Set(s)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })

  const chosen = useMemo(() => (list || []).filter((w) => picked.has(w.writingId)), [list, picked])
  const bring = () => {
    onBring(
      chosen.map((w) => ({ writingId: w.writingId, title: w.title, words: w.words, status: w.status, guest: !w.own, home: w.bookName })),
      where || null,
    )
    onClose()
  }

  const chips = [{ id: '', label: copy.bringAll }, ...shelf.map((b) => ({ id: String(b.id), label: b.title || b.name })), { id: 'loose', label: copy.bringLoose }]

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={copy.bringTitle}
      width="max-w-2xl"
      footer={
        <>
          <button type="button" className="btn wk-touch" onClick={onClose}>
            {copy.bringCancel}
          </button>
          <button type="button" className="btn btn-primary wk-touch" disabled={!chosen.length} onClick={bring}>
            {copy.bringGo(chosen.length)}
          </button>
        </>
      }
    >
      <div className="wk space-y-3" style={{ overflow: 'visible' }}>
        <p className="text-sm text-ink-2">{copy.bringIntro}</p>
        <label htmlFor={searchId} className="sr-only">
          {copy.bringSearch}
        </label>
        <input id={searchId} className="field" type="search" placeholder={copy.bringSearch} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={copy.bringWhere}>
          {chips.map((c) => (
            <button key={c.id || 'all'} type="button" className="wk-chip wk-touch" aria-pressed={from === c.id} onClick={() => setFrom(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
        <div aria-live="polite" className="max-h-[42dvh] overflow-y-auto">
          {list == null ? (
            <div className="grid place-items-center p-6">
              <Spinner size={20} />
            </div>
          ) : failed ? (
            <p className="p-4 text-sm text-ember">{copy.bringFailed}</p>
          ) : list.length === 0 ? (
            <p className="p-4 text-sm text-ink-2">{copy.bringNone}</p>
          ) : (
            <ul>
              {list.map((w) => (
                <li key={w.writingId} className="border-b border-line">
                  <label className={`wk-touch flex items-center gap-3 px-1 py-2 ${w.inThisBook ? 'text-ink-3' : 'cursor-pointer'}`}>
                    <input type="checkbox" disabled={w.inThisBook} checked={picked.has(w.writingId)} onChange={() => toggle(w.writingId)} className="h-4 w-4 accent-[var(--accent)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{w.title || copy.untitled}</span>
                      <span className="wk-meta">
                        {w.bookName || copy.bringLoose} · {copy.words(w.words)} · {copy.status[w.status] || copy.status.draft}
                        {w.inThisBook ? ` · ${copy.bringHere}` : ''}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        <label className="block">
          <span className="kicker mb-1.5 block">{copy.bringWhere}</span>
          <select className="field" value={where} onChange={(e) => setWhere(e.target.value)}>
            <option value="">{copy.bringEnd}</option>
            {parts.map((p) => (
              <option key={p.key} value={p.key}>
                {copy.bringEndOf(p.title || copy.untitledPart)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </Dialog>
  )
}
