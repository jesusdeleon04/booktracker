import { useEffect, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { Spinner } from '../ui/Bits'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { KINDS } from '../../lib/pareja/kinds'
import { useStore } from '../../store/useStore'

const ORDER = ['memory', 'milestone', 'quote', 'photo', 'song', 'video']
const MAX_SIDE = 1600
const MAX_BYTES = 560 * 1024

/** Reduces a photo to a WebP under the server's cap, right in the browser. */
export async function shrink(file) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  let w = Math.round(bitmap.width * scale)
  let h = Math.round(bitmap.height * scale)
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h)
    for (const q of [0.86, 0.74, 0.62, 0.5]) {
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', q))
      if (blob && blob.size <= MAX_BYTES) return { blob, width: w, height: h }
    }
    w = Math.round(w * 0.8)
    h = Math.round(h * 0.8)
  }
  throw new Error('No se pudo reducir la foto lo bastante.')
}

const EMPTY = { kind: 'memory', title: '', body: '', source: '', url: '', happenedOn: '', chapterId: '' }

/** Save a piece: everything in it is typed by the person; the app guesses nothing. */
export default function PieceForm({ open, onClose, onSaved, chapters = [], firstKind = 'memory' }) {
  const toast = useStore((s) => s.toast)
  const [f, setF] = useState(EMPTY)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setF({ ...EMPTY, kind: firstKind })
      setFile(null)
    }
  }, [open, firstKind])
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const link = f.kind === 'song' || f.kind === 'video'

  const save = async () => {
    setBusy(true)
    try {
      let mediaId
      if (f.kind === 'photo') {
        if (!file) throw new Error(T.piece.pickPhoto)
        const { blob, width, height } = await shrink(file)
        mediaId = (await parejaApi.uploadPhoto(blob, { width, height })).id
      }
      const obj = await parejaApi.createObject({ ...f, mediaId, chapterId: f.chapterId || null, happenedOn: f.happenedOn || null })
      onSaved?.(obj)
      onClose()
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={T.libro.addPiece}
      footer={
        <>
          <button className="btn" onClick={onClose}>{T.piece.cancel}</button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? <Spinner size={14} /> : null} {T.piece.save}</button>
        </>
      }
    >
      <div className="grid gap-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label={T.piece.kinds.memory}>
          {ORDER.map((k) => {
            const Icon = KINDS[k].icon
            return (
              <button key={k} type="button" className="pareja-chip inline-flex items-center gap-1.5" aria-pressed={f.kind === k} onClick={() => setF((s) => ({ ...s, kind: k }))}>
                <Icon size={13} /> {T.piece.kinds[k]}
              </button>
            )
          })}
        </div>
        {f.kind === 'photo' && (
          <label className="grid cursor-pointer place-items-center gap-2 rounded-xl border border-dashed border-line-strong p-6 text-center text-ink-2">
            <ImagePlus size={22} />
            <span>{file ? file.name : T.piece.pickPhoto}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </label>
        )}
        <input className="pareja-field" placeholder={T.piece.title} value={f.title} onChange={set('title')} maxLength={200} />
        {!link && <textarea className="pareja-field min-h-28" placeholder={T.piece.body} value={f.body} onChange={set('body')} maxLength={20000} />}
        {(f.kind === 'quote' || f.kind === 'song') && <input className="pareja-field" placeholder={T.piece.source} value={f.source} onChange={set('source')} maxLength={200} />}
        {link && <input className="pareja-field" placeholder={`${T.piece.url} (https://…)`} value={f.url} onChange={set('url')} inputMode="url" />}
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-sm text-ink-3">{T.piece.date}<input type="date" className="pareja-field" value={f.happenedOn} onChange={set('happenedOn')} /></label>
          {chapters.length > 0 && (
            <label className="grid gap-1 text-sm text-ink-3">{T.piece.chapter}
              <select className="pareja-field" value={f.chapterId} onChange={set('chapterId')}>
                <option value="">{T.carta.noChapter}</option>
                {chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </label>
          )}
        </div>
      </div>
    </Dialog>
  )
}
