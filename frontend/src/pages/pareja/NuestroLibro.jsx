import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight, Plus, Bookmark, BookPlus, Trash2 } from 'lucide-react'
import { Dialog } from '../../components/ui/Dialog'
import { Spinner } from '../../components/ui/Bits'
import Album from '../../components/pareja/album/Album'
import Leaf from '../../components/pareja/album/Leaf'
import InlinePiece from '../../components/pareja/album/InlinePiece'
import { BLANK, fromObject, usePieceSaver } from '../../components/pareja/album/usePieceSaver'
import { Tool } from '../../components/pareja/album/AlbumEditor'
import Portada from '../../components/pareja/album/Portada'
import '../../components/pareja/album/album.css'
import '../../components/pareja/album/libro.css'
import PegarDialog from '../../components/pareja/album/PegarDialog'
import { A } from '../../lib/pareja/album'
import { Piece, PieceDialog, Sealed } from '../../components/pareja/Pieces'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { dayLabel } from '../../lib/pareja/kinds'
import { useStore } from '../../store/useStore'

const BASE = '/tertulia/pareja'

function useWide() {
  const q = '(min-width: 1024px)'
  const [wide, setWide] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}

/** Cover, chapter title pages and one page per entry. Unassigned entries come first, then each chapter. */
export function buildPages(book) {
  const pages = [{ type: 'cover' }]
  const loose = book.entries.filter((e) => !e.chapterId)
  loose.forEach((e) => pages.push({ type: 'entry', entry: e }))
  for (const ch of book.chapters) {
    pages.push({ type: 'chapter', chapter: ch })
    book.entries.filter((e) => e.chapterId === ch.id).forEach((e) => pages.push({ type: 'entry', entry: e }))
  }
  if (pages.length === 1) pages.push({ type: 'empty' })
  return pages
}

function EntryPage({ entry, onOpen }) {
  const who = entry.letter?.authorName || entry.object?.authorName || entry.plan?.authorName
  return (
    <div className="grid h-full content-start gap-5">
      <p className="font-mono text-[11px] tracking-[0.16em] text-[#8b7861] uppercase">{dayLabel(entry.date)}</p>
      {entry.type === 'letter' && (
        <Link to={`${BASE}/carta/${entry.letter.id}`} className="grid gap-4">
          <div className="mx-auto w-full max-w-sm"><Sealed letter={entry.letter} /></div>
          <p className="pareja-title text-center text-3xl">{entry.letter.subject || '—'}</p>
          <p className="text-center text-[15px] leading-relaxed text-[#5d4c3c]">{entry.letter.excerpt}</p>
        </Link>
      )}
      {entry.type === 'object' && (
        <div className="mx-auto w-full max-w-xs"><Piece obj={entry.object} onOpen={onOpen} /></div>
      )}
      {entry.type === 'plan' && (
        <div className="piece-ticket mx-auto w-full max-w-sm">
          <p className="pareja-title text-2xl">{entry.plan.title}</p>
          {entry.plan.place && <p className="mt-1 text-sm opacity-80">{entry.plan.place}</p>}
          {entry.plan.memory && <p className="mt-3 leading-relaxed whitespace-pre-wrap">{entry.plan.memory}</p>}
        </div>
      )}
      {who && <p className="text-center font-mono text-[11px] text-[#8b7861]">{who}</p>}
    </div>
  )
}

/** A piece being written on this page of the book. */
function PageEditor({ obj, onDone, onPaste, onWithdraw }) {
  const { save } = usePieceSaver(obj?.id || null)
  return (
    <InlinePiece
      value={obj ? fromObject(obj) : BLANK} isNew={!obj} onSave={save} onDone={onDone}
      bar={obj ? () => (
        <>
          <Tool label={T.piece.withdraw} icon={Trash2} onClick={() => onWithdraw(obj)} />
          {onPaste && <Tool label={A.paste} icon={BookPlus} onClick={() => onPaste(obj)} />}
        </>
      ) : undefined}
    />
  )
}

function Page({ page, book, side, n, onOpen, editor }) {
  if (editor) return <div className={`book-page ${side}`}>{editor}</div>
  if (!page) return <div className={`book-page ${side}`} aria-hidden="true" />
  if (page.type === 'cover') {
    return (
      <div className={`book-page book-cover ${side} grid place-items-center text-center`}>
        <div>
          <p className="font-mono text-[11px] tracking-[0.3em] uppercase opacity-70">{book.couple.partner.name}</p>
          <h2 className="pareja-title my-6 text-6xl sm:text-7xl">{T.libro.cover}</h2>
          {book.couple.startedOn && <p className="opacity-80">{dayLabel(book.couple.startedOn)}</p>}
        </div>
      </div>
    )
  }
  return (
    <div className={`book-page ${side}`}>
      {page.type === 'chapter' && (
        <div className="grid h-full min-h-[44dvh] place-items-center text-center">
          <div><Bookmark className="mx-auto mb-4 opacity-40" /><h2 className="pareja-title text-5xl">{page.chapter.title}</h2></div>
        </div>
      )}
      {page.type === 'empty' && <p className="grid h-full min-h-[44dvh] place-items-center text-center text-[#5d4c3c]">{T.libro.empty}</p>}
      {page.type === 'entry' && <EntryPage entry={page.entry} onOpen={onOpen} />}
      <span className="folio">{n}</span>
    </div>
  )
}

/** Nuestro Libro: a living book. Two pages at 1280, one at 375; letters, pieces and lived dates are its pages. */
function Cronica({ data }) {
  const toast = useStore((s) => s.toast)
  const wide = useWide()
  const [book, setBook] = useState(null)
  const [at, setAt] = useState(0)
  const [dir, setDir] = useState(1)
  const [turn, setTurn] = useState(0)
  const [editing, setEditing] = useState(null) // { obj } — null obj for a new piece
  const [sheetsOn, setSheetsOn] = useState(false)
  useEffect(() => {
    parejaApi.sheets().then((a) => setSheetsOn(a.available)).catch(() => {})
  }, [])
  const [chapter, setChapter] = useState(null)
  const [piece, setPiece] = useState(null)
  const [paste, setPaste] = useState(null)
  const touch = useRef(null)
  const writable = data.status === 'active' && !data.locked

  const load = useCallback(() => parejaApi.book().then(setBook).catch((err) => toast(err.message, { tone: 'error' })), [toast])
  useEffect(() => {
    load()
  }, [load])

  const pages = useMemo(() => (book ? buildPages(book) : []), [book])
  const last = Math.max(0, wide ? Math.ceil((pages.length - 1) / 2) : pages.length - 1)
  const go = useCallback((d) => {
    setDir(d)
    setTurn((t) => t + 1)
    setAt((v) => Math.max(0, Math.min(last, v + d)))
  }, [last])
  useEffect(() => {
    const on = (e) => {
      if (e.target.closest?.('input, textarea, select, [role="dialog"]')) return
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [go])
  useEffect(() => setAt((v) => Math.min(v, last)), [last])

  const closeEditor = async () => {
    setEditing(null)
    await load()
  }
  const openPiece = (obj) => (writable && obj.mine ? setEditing({ obj }) : setPiece(obj))

  if (!book) return <div className="grid min-h-[60dvh] place-items-center"><Spinner /></div>
  const view = wide ? (at === 0 ? [pages[0]] : [pages[2 * at - 1], pages[2 * at]]) : [pages[at]]
  const first = wide ? (at === 0 ? 0 : 2 * at - 1) : at
  const createChapter = async () => {
    try {
      await parejaApi.createChapter(chapter.trim())
      setChapter(null)
      load()
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }
  const withdraw = async (obj) => {
    try {
      await parejaApi.withdrawObject(obj.id)
      setPiece(null)
      setEditing(null)
      load()
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }

  return (
    <div className="pareja-wrap">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h1 className="pareja-title text-4xl md:text-5xl">{T.libro.cover}</h1>
        {writable && (
          <div className="flex gap-2">
            <button className="btn btn-sm min-h-11" onClick={() => setChapter('')}>{T.libro.newChapter}</button>
            <button className="btn btn-sm btn-primary min-h-11" onClick={() => setEditing({ obj: null })}><Plus size={14} /> {T.libro.addPiece}</button>
          </div>
        )}
      </header>

      <div
        className={`pareja-book ${!wide || view.length === 1 ? 'is-single' : ''}`}
        onTouchStart={(e) => { touch.current = e.touches[0].clientX }}
        onTouchEnd={(e) => {
          const dx = e.changedTouches[0].clientX - (touch.current ?? e.changedTouches[0].clientX)
          if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1)
        }}
      >
        {view.map((p, i) => (
          <Page key={`${at}-${i}`} page={p} book={book} side={wide ? (view.length === 1 ? '' : i === 0 ? 'left' : 'right') : ''} n={first + i} onOpen={openPiece}
            editor={editing && i === view.length - 1 ? <PageEditor key={editing.obj?.id || 'new'} obj={editing.obj} onDone={closeEditor} onWithdraw={withdraw}
              onPaste={sheetsOn ? (o) => { setEditing(null); setPaste({ refKind: 'object', refId: o.id }) } : null} /> : null} />
        ))}
        <Leaf turn={turn} dir={dir} />
      </div>

      <nav className="mt-6 flex items-center justify-center gap-4" aria-label={T.libro.cover}>
        <button className="btn btn-icon" onClick={() => go(-1)} disabled={at === 0} aria-label={T.libro.prev}><ChevronLeft size={18} /></button>
        <span className="font-mono text-xs text-ink-3">{at + 1} {T.libro.of} {last + 1}</span>
        <button className="btn btn-icon" onClick={() => go(1)} disabled={at >= last} aria-label={T.libro.next}><ChevronRight size={18} /></button>
      </nav>

      <PieceDialog obj={piece} onClose={() => setPiece(null)} onWithdraw={withdraw} readOnly={!writable} onPaste={(o) => { setPaste({ refKind: 'object', refId: o.id }); setPiece(null) }} />
      <PegarDialog target={paste} onClose={() => setPaste(null)} />
      <Dialog open={chapter !== null} onClose={() => setChapter(null)} title={T.libro.newChapter} footer={<button className="btn btn-primary" disabled={!chapter?.trim()} onClick={createChapter}>{T.libro.create}</button>}>
        <input className="pareja-field" autoFocus placeholder={T.libro.chapterName} value={chapter || ''} onChange={(e) => setChapter(e.target.value)} maxLength={120} onKeyDown={(e) => e.key === 'Enter' && chapter?.trim() && createChapter()} />
      </Dialog>
    </div>
  )
}

/** El Libro: first the closed album; inside, the collage sheets and, one tab away, the book in the order things happened. */
export default function NuestroLibro({ data }) {
  const [opened, setOpened] = useState(false)
  const [tab, setTab] = useState('album')
  const [sheets, setSheets] = useState(null) // are the collage sheets switched on for this server?
  useEffect(() => {
    let alive = true
    parejaApi.sheets().then((a) => alive && setSheets(a.available)).catch(() => alive && setSheets(false))
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="eros-libro">
      {!opened ? (
        <Portada partner={data.couple?.partner?.name} since={data.couple?.startedOn} onOpen={() => setOpened(true)} />
      ) : (
        <>
          <div className="eros-barra" role="group">
            <button type="button" className="btn" onClick={() => setOpened(false)}>{A.close}</button>
            {sheets && [['album', A.albumTab], ['cronica', A.timelineTab]].map(([key, label]) => (
              <button key={key} type="button" className="pareja-chip" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>
            ))}
          </div>
          {sheets === false && <p className="eros-aviso">{A.off}</p>}
          {sheets === null && <div className="grid min-h-40 place-items-center"><Spinner /></div>}
          {sheets !== null && (sheets && tab === 'album' ? <Album data={data} /> : <Cronica data={data} />)}
        </>
      )}
    </div>
  )
}
