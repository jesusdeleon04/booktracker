import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Trash2 } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { Spinner } from '../ui/Bits'
import { api } from '../../lib/api'
import { diffText } from '../../lib/diff'
import { shortDate, clock, parseIso } from '../../lib/studio'
import { versions as copy } from '../../lib/copy'
import './versions.css'

const when = (iso) => {
  const d = parseIso(iso)
  return d ? `${shortDate(iso)}, ${clock(d)}` : ''
}

/**
 * Earlier versions of a writing. `flush` sends what is on the page before a version is taken, so what is
 * kept is what the person sees. `onRestore(content)` is an ordinary edit of the editor.
 */
export default function VersionsDialog({ open, onClose, writingId, text, flush, onRestore }) {
  const [list, setList] = useState(null)
  const [label, setLabel] = useState('')
  const [view, setView] = useState(null) // a snapshot with its content
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  const load = () => api.get(`/studio/writings/${writingId}/snapshots`).then((r) => setList(r.snapshots)).catch(() => (setList([]), setNote(copy.failed)))
  useEffect(() => {
    if (!open) return
    setView(null)
    setNote('')
    setList(null)
    if (writingId) load()
  }, [open, writingId]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn) => {
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      setNote(err.message || copy.failed)
    } finally {
      setBusy(false)
    }
  }
  const keep = (auto) => async () => {
    await flush()
    await api.post(`/studio/writings/${writingId}/snapshots`, auto ? { auto: true } : { label })
  }
  const save = () =>
    run(async () => {
      await keep(false)()
      setLabel('')
      setNote(copy.saved)
      await load()
    })
  const restore = () =>
    run(async () => {
      await keep(true)() // what is there now is kept before going back
      onRestore(view.content, view.contentRich)
      setNote(copy.restored)
      setView(null)
      await load()
    })

  const diff = useMemo(() => (view ? diffText(view.content, text) : null), [view, text])

  return (
    <Dialog open={open} onClose={onClose} title={copy.title} width="max-w-2xl">
      <p className="min-h-5 text-sm text-accent" role="status" aria-live="polite">
        {note}
      </p>
      {!writingId ? (
        <p className="text-sm text-ink-2">{copy.needText}</p>
      ) : view ? (
        <div className="space-y-3">
          <button type="button" className="btn btn-ghost btn-sm v-touch" onClick={() => setView(null)}>
            <ArrowLeft size={14} /> {copy.back}
          </button>
          <p className="font-display text-xl">{view.label || copy.unnamed}</p>
          <p className="text-xs text-ink-2">{view.content === text ? copy.same : copy.legend}</p>
          <div className="v-diff" tabIndex={0}>
            {diff.map((line, i) => (
              <div key={i}>
                {line.parts.map((p, k) => (p.type === 'del' ? <del key={k}>{p.text}</del> : p.type === 'ins' ? <ins key={k}>{p.text}</ins> : <span key={k}>{p.text}</span>))}
                {line.parts.every((p) => !p.text) ? ' ' : ''}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-ghost v-touch mr-auto" disabled={busy} onClick={() => run(async () => (await api.del(`/studio/snapshots/${view.id}`), setView(null), await load()))}>
              <Trash2 size={14} /> {copy.remove}
            </button>
            <button type="button" className="btn btn-primary v-touch" disabled={busy || view.content === text} onClick={restore}>
              {copy.restore}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-ink-2">{copy.intro}</p>
          <div className="flex flex-wrap gap-2">
            <input className="field min-w-0 flex-1" maxLength={120} value={label} placeholder={copy.label} aria-label={copy.label} onChange={(e) => setLabel(e.target.value)} />
            <button type="button" className="btn btn-primary v-touch" disabled={busy} onClick={save}>
              {busy && <Spinner size={14} />} {copy.save}
            </button>
          </div>
          {list == null ? (
            <Spinner size={18} />
          ) : list.length === 0 ? (
            <p className="text-sm text-ink-3">{copy.none}</p>
          ) : (
            <ul className="space-y-1.5">
              {list.map((s) => (
                <li key={s.id} className="flex items-center gap-3 rounded-2xl border border-line px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{s.label || (s.auto ? copy.auto : copy.unnamed)}</span>
                    <span className="block font-mono text-[11px] text-ink-2">{copy.facts(when(s.createdAt), s.words)}</span>
                  </span>
                  <button type="button" className="btn btn-sm v-touch" onClick={() => run(async () => setView(await api.get(`/studio/snapshots/${s.id}`)))}>
                    {copy.compare}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Dialog>
  )
}
