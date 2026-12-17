import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowUpToLine, ChevronLeft, ChevronRight, Lock, Maximize2, Minimize2, Pencil, Plus, RotateCcw, RotateCw, Trash2, Unlock } from 'lucide-react'
import { Dialog } from '../../ui/Dialog'
import { Spinner } from '../../ui/Bits'
import Sheet from './Sheet'
import PegarDialog from './PegarDialog'
import { parejaApi } from '../../../lib/pareja/api'
import { A, FIXES, PAPERS } from '../../../lib/pareja/album'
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

function Tool({ label, icon: Icon, ...rest }) {
  return <button type="button" className="album-tool" aria-label={label} title={label} {...rest}><Icon size={17} /></button>
}

/** The album: two sheets side by side at 1280, one at 375, with an index by sheet and chapter. */
export default function Album({ data }) {
  const toast = useStore((s) => s.toast)
  const reduce = useReducedMotion()
  const wide = useWide()
  const [album, setAlbum] = useState(null)
  const [at, setAt] = useState(0)
  const [dir, setDir] = useState(1)
  const [selected, setSelected] = useState(null)
  const [writing, setWriting] = useState(null) // { id, caption, note }
  const [paste, setPaste] = useState(null)
  const [paper, setPaper] = useState('kraft')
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
    setSelected(null)
    setAt((v) => Math.max(0, Math.min(last, v + d)))
  }, [last])
  useEffect(() => {
    const on = (e) => {
      if (e.defaultPrevented || e.target.closest?.('input, textarea, select, [role="dialog"], .scrap')) return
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
            <button type="button" className="btn btn-primary min-h-11" onClick={() => setPaste({ refKind: 'note' })}><Pencil size={15} /> {A.scrap}</button>
          </div>
        )}
      </header>

      {pages.length === 0 && <p className="pareja-glass mt-6 p-8 text-center text-ink-2">{A.empty}</p>}
      {pages.length > 0 && (
        <div className="album-book">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={spread} className={`album-spread ${view.length === 1 ? 'is-single' : ''}`}
              initial={reduce ? false : { rotateY: dir > 0 ? -35 : 35, opacity: 0 }} animate={{ rotateY: 0, opacity: 1 }} exit={reduce ? undefined : { opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.55, ease: [0.2, 0.75, 0.2, 1] }}
            >
              {view.map((p, i) => <Sheet key={p.id} page={p} number={spread * per + i + 1} writable={writable} selected={selected} onSelect={setSelected} onMove={edit} />)}
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      {item && writable && (
        <div className="album-tools" role="toolbar" aria-label={item.source?.title || item.note || A.sheet}>
          {!item.locked && (
            <>
              <Tool label={A.left} icon={RotateCcw} onClick={() => edit(item.id, { rot: item.rot - 4 })} />
              <Tool label={A.right} icon={RotateCw} onClick={() => edit(item.id, { rot: item.rot + 4 })} />
              <Tool label={A.smaller} icon={Minimize2} onClick={() => edit(item.id, { size: item.size - 6 })} />
              <Tool label={A.bigger} icon={Maximize2} onClick={() => edit(item.id, { size: item.size + 6 })} />
              <Tool label={A.front} icon={ArrowUpToLine} onClick={() => edit(item.id, { front: true })} />
              <select className="pareja-field album-fix" aria-label={A.fix} value={item.fixStyle} onChange={(e) => edit(item.id, { fixStyle: e.target.value })}>
                {FIXES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <Tool label={A.edit} icon={Pencil} onClick={() => setWriting({ id: item.id, caption: item.caption, note: item.note })} />
            </>
          )}
          <Tool label={item.locked ? A.unlock : A.lock} icon={item.locked ? Unlock : Lock} onClick={() => edit(item.id, { locked: !item.locked })} />
          {!item.locked && <Tool label={A.remove} icon={Trash2} onClick={() => run(() => parejaApi.removeItem(item.id))} />}
        </div>
      )}
      {item && !writable && data.status === 'closed' && item.mine && !item.locked && (
        <div className="album-tools"><Tool label={A.remove} icon={Trash2} onClick={() => run(() => parejaApi.removeItem(item.id))} /></div>
      )}

      {pages.length > 0 && (
        <nav className="mt-4 flex items-center justify-center gap-4" aria-label={A.index}>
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

      <PegarDialog target={paste} onClose={() => setPaste(null)} onPasted={load} />
      <Dialog
        open={Boolean(writing)} onClose={() => setWriting(null)} title={A.edit}
        footer={writing && <button className="btn btn-primary" onClick={async () => { await edit(writing.id, { caption: writing.caption, note: writing.note }); setWriting(null) }}>{A.save}</button>}
      >
        {writing && (
          <div className="grid gap-3">
            <input className="pareja-field" aria-label={A.caption} placeholder={A.caption} value={writing.caption} maxLength={200} onChange={(e) => setWriting({ ...writing, caption: e.target.value })} />
            <textarea className="pareja-field min-h-28" aria-label={A.note} placeholder={A.note} value={writing.note} maxLength={4000} onChange={(e) => setWriting({ ...writing, note: e.target.value })} />
          </div>
        )}
      </Dialog>
    </div>
  )
}
