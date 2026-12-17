import { useCallback, useEffect, useState, useRef } from 'react'
import { ChevronLeft, ChevronRight, FilePlus2, Pencil, Plus, Trash2, Unlock } from 'lucide-react'
import { Spinner } from '../../ui/Bits'
import Sheet from './Sheet'
import AlbumEditor, { Tool } from './AlbumEditor'
import Leaf from './Leaf'
import { usePhoto } from '../Pieces'
import { parejaApi } from '../../../lib/pareja/api'
import { A, PAPER, PAPERS } from '../../../lib/pareja/album'
import { T } from '../../../lib/pareja/copy'
import { useStore } from '../../../store/useStore'
import './album.css'

const useWide = () => {
  const q = '(min-width: 1024px)'
  const [wide, setWide] = useState(() => Boolean(window.matchMedia?.(q).matches))
  useEffect(() => {
    const m = window.matchMedia?.(q)
    const on = () => setWide(m.matches)
    m?.addEventListener('change', on)
    return () => m?.removeEventListener('change', on)
  }, [])
  return wide
}

/** Own audio or Spotify of the selected song, unfolded under the book only on demand. */
function Sound({ source }) {
  const src = usePhoto(source.audioUrl)
  const [shown, setShown] = useState(false)
  return (
    <div className="eros-sonido">
      <p className="font-display text-lg">{source.title}</p>
      {src && <audio controls src={src} className="w-full" />}
      {source.spotify && <button type="button" className="btn min-h-11 w-fit" aria-expanded={shown} onClick={() => setShown(!shown)}>Spotify</button>}
      {shown && <iframe title="Spotify" src={`https://open.spotify.com/embed/${source.spotify}`} className="h-[152px] w-full rounded-xl border-0" allow="encrypted-media" referrerPolicy="no-referrer" />}
    </div>
  )
}

/** The album: two sheets side by side at 1280, one at 375, with an index by sheet and chapter. */
export default function Album({ data }) {
  const toast = useStore((s) => s.toast)
  const wide = useWide()
  const [album, setAlbum] = useState(null)
  const [at, setAt] = useState(0)
  const [dir, setDir] = useState(1)
  const [selected, setSelected] = useState(null)
  const [editing, setEditing] = useState(null) // { pageId, draft } for a new piece, { pageId, itemId } for a pasted one
  const [paper, setPaper] = useState(PAPER)
  const [turn, setTurn] = useState(0)
  const touch = useRef(null)
  const writable = data.status === 'active' && !data.locked

  const load = useCallback(() => parejaApi.sheets().then(setAlbum).catch((err) => {
    toast(err.message, { tone: 'error' })
    setAlbum({ available: false, pages: [], chapters: [] })
  }), [toast])
  useEffect(() => {
    load()
  }, [load])

  const pages = album?.pages || []
  const per = wide ? 2 : 1
  const last = Math.max(0, Math.ceil(pages.length / per) - 1)
  const spread = Math.min(at, last)
  const view = pages.slice(spread * per, spread * per + per)
  const item = view.flatMap((p) => p.items).find((i) => i.id === selected)
  const page = view.find((p) => p.items.some((i) => i.id === selected)) || view[0]

  const go = useCallback((d) => {
    setDir(d)
    setTurn((t) => t + 1)
    setSelected(null)
    setAt((v) => Math.max(0, Math.min(last, v + d)))
  }, [last])
  useEffect(() => {
    const on = (e) => {
      if (e.defaultPrevented || e.target.closest?.('input, textarea, select, [role="dialog"], .scrap, .inline-piece')) return
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [go])

  const run = async (fn) => {
    try {
      const result = await fn()
      await load()
      return result
    } catch (err) {
      toast(err.message, { tone: 'error' })
      return null
    }
  }
  const edit = (id, body) => run(() => parejaApi.editItem(id, body))
  const addSheet = async () => {
    const made = await run(() => parejaApi.createSheet({ paper }))
    if (made) {
      setDir(1)
      setAt(Math.floor(pages.length / per))
    }
    return made
  }
  // a new piece is written on the sheet in front of you (or on the first one, made now)
  const addHere = async (draft) => {
    const target = view[0] || await addSheet()
    if (target) setEditing({ pageId: target.id, draft })
  }
  const closeEditor = () => {
    setEditing(null)
    setSelected(null)
    load()
  }
  const editorFor = (p) => {
    if (editing?.pageId !== p.id) return null
    const open = editing.itemId ? p.items.find((i) => i.id === editing.itemId) : null
    if (editing.itemId && !open) return null
    return <AlbumEditor key={editing.itemId || editing.draft} pageId={p.id} draft={editing.draft} item={open} onEdit={edit} onRemove={(id) => run(() => parejaApi.removeItem(id))} onDone={closeEditor} />
  }

  if (!album) return <div className="grid min-h-[50dvh] place-items-center"><Spinner /></div>
  if (!album.available) return <div className="pareja-wrap"><p className="pareja-glass p-8 text-center text-ink-2">{A.off}</p></div>

  return (
    <div className="pareja-wrap album">
      <header className="album-head">
        {pages.length > 0 ? (
          <label className="album-pick">{A.index}
            <select className="pareja-field" value={spread * per} onChange={(e) => { setDir(1); setSelected(null); setAt(Math.floor(Number(e.target.value) / per)) }}>
              {pages.map((p, i) => <option key={p.id} value={i - (i % per)}>{`${A.sheet} ${i + 1} · ${album.chapters.find((c) => c.id === p.chapterId)?.title || A.noChapter}`}</option>)}
            </select>
          </label>
        ) : <span />}
        {writable && (
          <div className="flex flex-wrap items-end gap-2">
            <select className="pareja-field album-paper" aria-label={A.paper} value={paper} onChange={(e) => setPaper(e.target.value)}>
              {PAPERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <button type="button" className="btn min-h-11" onClick={addSheet}><Plus size={15} /> {A.add}</button>
            <button type="button" className="btn min-h-11" onClick={() => addHere('note')}><Pencil size={15} /> {A.scrap}</button>
            <button type="button" className="btn btn-primary min-h-11" onClick={() => addHere('piece')}><FilePlus2 size={15} /> {T.libro.addPiece}</button>
          </div>
        )}
      </header>

      {pages.length === 0 && <p className="pareja-glass mt-6 p-8 text-center text-ink-2">{A.empty}</p>}
      {pages.length > 0 && (
        <div className="album-book">
          <div key={spread} onTouchStart={(e) => { touch.current = e.target.closest('.scrap, .inline-piece') ? null : e.touches[0].clientX }}
            onTouchEnd={(e) => {
              const dx = touch.current == null ? 0 : e.changedTouches[0].clientX - touch.current
              if (Math.abs(dx) > 55) go(dx < 0 ? 1 : -1)
            }} className={`album-spread ${wide ? '' : 'is-single'}`}>
            {view.map((p, i) => (
              <Sheet key={p.id} page={p} number={spread * per + i + 1} writable={writable} selected={selected} onSelect={setSelected} onMove={edit}
                editing={editing?.itemId} onOpen={(it) => setEditing({ pageId: p.id, itemId: it.id })}>
                {editorFor(p)}
              </Sheet>
            ))}
            {view.length < per && <div className="sheet paper-algodon" aria-hidden="true" />}
            <Leaf turn={turn} dir={dir} />
          </div>
        </div>
      )}

      {item?.source && (item.source.audioUrl || item.source.spotify) && <Sound key={item.id} source={item.source} />}
      {item && writable && item.locked && (
        <div className="album-tools" role="toolbar" aria-label={item.source?.title || item.note || A.sheet}>
          <Tool label={A.unlock} icon={Unlock} onClick={() => edit(item.id, { locked: false })} />
        </div>
      )}
      {item && !writable && data.status === 'closed' && item.mine && !item.locked && (
        <div className="album-tools"><Tool label={A.remove} icon={Trash2} onClick={() => run(() => parejaApi.removeItem(item.id))} /></div>
      )}

      {pages.length > 0 && (
        <nav className="album-nav mt-4 flex items-center justify-center gap-4" aria-label={A.index}>
          <button type="button" className="btn btn-icon min-h-11 min-w-11" onClick={() => go(-1)} disabled={spread === 0} aria-label={A.prev}><ChevronLeft size={18} /></button>
          <span className="font-mono text-xs text-ink-3">{spread + 1} {A.of} {last + 1}</span>
          <button type="button" className="btn btn-icon min-h-11 min-w-11" onClick={() => go(1)} disabled={spread >= last} aria-label={A.next}><ChevronRight size={18} /></button>
        </nav>
      )}

      {writable && page && (
        <div className="album-page-options">
          <label>{A.paper}
            <select className="pareja-field" value={page.paper} onChange={(e) => run(() => parejaApi.editSheet(page.id, { paper: e.target.value }))}>
              {PAPERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label>{A.chapter}
            <select className="pareja-field" value={page.chapterId || ''} onChange={(e) => run(() => parejaApi.editSheet(page.id, { chapterId: e.target.value || null }))}>
              <option value="">{A.noChapter}</option>
              {album.chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
          {page.items.length === 0 && <button type="button" className="btn btn-ghost min-h-11" onClick={() => run(() => parejaApi.deleteSheet(page.id))}>{A.removeSheet}</button>}
        </div>
      )}

    </div>
  )
}
