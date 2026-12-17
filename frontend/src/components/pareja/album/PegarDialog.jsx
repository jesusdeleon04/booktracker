import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Dialog } from '../../ui/Dialog'
import { Spinner } from '../../ui/Bits'
import { parejaApi } from '../../../lib/pareja/api'
import { A, FIXES, PAPER, PAPERS } from '../../../lib/pareja/album'
import { useStore } from '../../../store/useStore'
import './album.css'

/** «Pegar al libro»: pick the sheet (or a new one) and how the piece is held. `target` = { refKind, refId }. */
export default function PegarDialog({ target, onClose, onPasted }) {
  const toast = useStore((s) => s.toast)
  const [album, setAlbum] = useState(null)
  const [form, setForm] = useState({ pageId: '', chapterId: '', paper: PAPER, fixStyle: 'washi', note: '' })
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const open = Boolean(target)

  useEffect(() => {
    if (!open) return
    setAlbum(null)
    setDone(false)
    parejaApi.sheets().then((a) => {
      setAlbum(a)
      setForm((f) => ({ ...f, note: '', pageId: a.pages.length ? String(a.pages[a.pages.length - 1].id) : '' }))
    }).catch((err) => toast(err.message, { tone: 'error' }))
  }, [open, toast])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const paste = async () => {
    setBusy(true)
    try {
      const item = await parejaApi.paste({
        ...target, fixStyle: form.fixStyle, note: form.note,
        ...(form.pageId ? { pageId: Number(form.pageId) } : { paper: form.paper, chapterId: form.chapterId || null }),
      })
      setDone(true)
      onPasted?.(item)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  const scrap = target?.refKind === 'note'

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={scrap ? A.scrap : A.paste}
      footer={album?.available && !done ? (
        <button className="btn btn-primary" disabled={busy || (scrap && !form.note.trim())} onClick={paste}>{A.paste}</button>
      ) : null}
    >
      {!album && <div className="grid min-h-24 place-items-center"><Spinner /></div>}
      {album && !album.available && <p className="text-ink-2">{A.off}</p>}
      {done && (
        <p className="flex flex-wrap items-center gap-3">
          {A.pasted}
          {!onPasted && <Link to="/tertulia/pareja/libro" className="btn btn-sm">{A.see}</Link>}
        </p>
      )}
      {album?.available && !done && (
        <div className="grid gap-4">
          {scrap && <textarea className="pareja-field min-h-32" autoFocus aria-label={A.note} placeholder={A.note} value={form.note} onChange={set('note')} maxLength={4000} />}
          <label className="grid gap-1 text-sm text-ink-3">{A.sheet}
            <select className="pareja-field" value={form.pageId} onChange={set('pageId')}>
              {album.pages.map((p, i) => {
                const chapter = album.chapters.find((c) => c.id === p.chapterId)
                return <option key={p.id} value={p.id}>{`${A.sheet} ${i + 1}${chapter ? ` · ${chapter.title}` : ''}`}</option>
              })}
              <option value="">{A.newSheet}</option>
            </select>
          </label>
          {!form.pageId && (
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-sm text-ink-3">{A.paper}
                <select className="pareja-field" value={form.paper} onChange={set('paper')}>{PAPERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              </label>
              <label className="grid gap-1 text-sm text-ink-3">{A.chapter}
                <select className="pareja-field" value={form.chapterId} onChange={set('chapterId')}>
                  <option value="">{A.noChapter}</option>
                  {album.chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </label>
            </div>
          )}
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm text-ink-3">{A.fix}</legend>
            <div className="flex flex-wrap gap-2">
              {FIXES.map(([k, l]) => <button key={k} type="button" className="pareja-chip min-h-11" aria-pressed={form.fixStyle === k} onClick={() => setForm((f) => ({ ...f, fixStyle: k }))}>{l}</button>)}
            </div>
          </fieldset>
        </div>
      )}
    </Dialog>
  )
}
