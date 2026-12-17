import { useEffect, useState } from 'react'
import { ImagePlus, Search } from 'lucide-react'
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

/** Search the catalog and pick one song: the card (title, artist, cover) comes from the catalog, the words are the author's. */
export function SongPicker({ song, onPick }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    if (q.trim().length < 2) return setRows(null)
    const t = setTimeout(() => parejaApi.musicSearch(q.trim()).then((r) => { setRows(r); setError(null) }).catch((e) => setError(e.message)), 450)
    return () => clearTimeout(t)
  }, [q])
  if (song) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-line-strong p-3">
        {song.artworkUrl && <img src={song.artworkUrl} alt="" referrerPolicy="no-referrer" className="h-14 w-14 rounded-full object-cover" />}
        <div className="min-w-0 flex-1"><p className="truncate font-medium">{song.title}</p><p className="truncate text-sm text-ink-2">{song.artist}</p></div>
        <button type="button" className="btn btn-sm" onClick={() => onPick(null)}>{T.music.change}</button>
      </div>
    )
  }
  return (
    <div className="grid gap-2">
      <label className="relative"><Search size={15} className="absolute top-3 left-3 text-ink-3" />
        <input className="pareja-field pl-9" placeholder={T.music.search} value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} /></label>
      {error && <p className="text-sm text-ember">{T.music.down}</p>}
      {rows?.length === 0 && <p className="text-sm text-ink-3">{T.music.none}</p>}
      <ul className="grid max-h-56 gap-1 overflow-y-auto">
        {rows?.map((r) => (
          <li key={r.id}><button type="button" className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-accent-soft" onClick={() => onPick(r)}>
            {r.artworkUrl && <img src={r.artworkUrl} alt="" referrerPolicy="no-referrer" className="h-10 w-10 rounded-full object-cover" />}
            <span className="min-w-0"><span className="block truncate">{r.title}</span><span className="block truncate text-sm text-ink-3">{r.artist}</span></span>
          </button></li>
        ))}
      </ul>
    </div>
  )
}

/** Save a piece: everything in it is typed by the person; the app guesses nothing. */
export default function PieceForm({ open, onClose, onSaved, chapters = [], firstKind = 'memory' }) {
  const toast = useStore((s) => s.toast)
  const [f, setF] = useState(EMPTY)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [song, setSong] = useState(null)
  const [byLink, setByLink] = useState(false)
  useEffect(() => {
    if (open) {
      setSong(null)
      setByLink(false)
      setF({ ...EMPTY, kind: firstKind })
      setFile(null)
    }
  }, [open, firstKind])
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const catalog = f.kind === 'song' && !byLink
  const link = f.kind === 'video' || (f.kind === 'song' && byLink)

  const save = async () => {
    setBusy(true)
    try {
      let mediaId
      if (f.kind === 'photo') {
        if (!file) throw new Error(T.piece.pickPhoto)
        const { blob, width, height } = await shrink(file)
        mediaId = (await parejaApi.uploadPhoto(blob, { width, height })).id
      }
      if (catalog && !song) throw new Error(T.music.pick)
      const obj = await parejaApi.createObject({ ...f, musicId: catalog ? song.id : undefined, mediaId, chapterId: f.chapterId || null, happenedOn: f.happenedOn || null })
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
        {catalog && <SongPicker song={song} onPick={setSong} />}
        {!catalog && <input className="pareja-field" placeholder={T.piece.title} value={f.title} onChange={set('title')} maxLength={200} />}
        {catalog && <textarea className="pareja-field min-h-24" placeholder={T.music.dedication} aria-label={T.music.dedication} value={f.body} onChange={set('body')} maxLength={20000} />}
        {f.kind === 'song' && <button type="button" className="btn btn-ghost btn-sm w-fit" onClick={() => setByLink(!byLink)}>{byLink ? T.music.catalog : T.music.link}</button>}
        {!link && !catalog && <textarea className="pareja-field min-h-28" placeholder={T.piece.body} value={f.body} onChange={set('body')} maxLength={20000} />}
        {(f.kind === 'quote' || (f.kind === 'song' && byLink)) && <input className="pareja-field" placeholder={T.piece.source} value={f.source} onChange={set('source')} maxLength={200} />}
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
