import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { api } from '../../../lib/api'
import { flatten, withKeys } from '../../../lib/outline'
import { studioBook as copy } from '../../../lib/copy'

/** The chapters of a book in reading order: the structure's writings, then those still «sin colocar». */
export function readingOrder(sheet) {
  if (!sheet) return []
  if (!sheet.items) return (sheet.chapters || []).map((c) => ({ writingId: c.writingId, title: c.title, itemId: null, parent: '' }))
  const rows = flatten(withKeys(sheet.items))
    .filter((r) => r.node.kind === 'writing')
    .map((r) => ({ writingId: r.node.writingId, title: r.node.title, itemId: r.node.id ?? null, parent: r.parentTitle }))
  const placed = new Set(rows.map((r) => r.writingId))
  for (const u of sheet.unplaced || []) if (!placed.has(u.writingId)) rows.push({ writingId: u.writingId, title: u.title, itemId: null, parent: '' })
  return rows
}

/**
 * Writing inside a book: the book's name, where this chapter is («Capítulo 14 de 100»), the previous and
 * next ones, a jump to any chapter, «Nuevo capítulo aquí» and back to the index. The typewriter below is
 * the same one as always; this strip only moves between its pages.
 */
export default function BookStrip({ bookId, writingId }) {
  const navigate = useNavigate()
  const [sheet, setSheet] = useState(null)

  useEffect(() => {
    let live = true
    api.get(`/studio/books/${bookId}`).then((s) => live && setSheet(s)).catch(() => live && setSheet(false))
    return () => {
      live = false
    }
  }, [bookId, writingId])

  const order = useMemo(() => readingOrder(sheet || null), [sheet])
  const i = order.findIndex((c) => c.writingId === writingId)
  const here = order[i]
  const prev = i > 0 ? order[i - 1] : null
  const next = i >= 0 && i < order.length - 1 ? order[i + 1] : null
  const go = (wid) => navigate(`/estudio/libro/${bookId}/escrito/${wid}`)
  const title = sheet ? sheet.title : ''
  const where = here ? copy.chapterOf(i + 1, order.length) : writingId ? '' : copy.newChapterHere

  return (
    <nav className="studio-chrome bk-strip mb-4" aria-label={copy.stripLabel(title)}>
      <Link to={`/estudio/libro/${bookId}`} className="btn btn-ghost btn-sm wk-touch shrink-0">
        <ArrowLeft size={15} aria-hidden="true" /> {copy.backToIndex}
      </Link>
      <div className="min-w-0 flex-1">
        <p className="kicker truncate">
          {title}
          {here?.parent ? ` · ${here.parent}` : ''}
        </p>
        <p className="truncate text-xs text-ink-2">{where}</p>
      </div>
      {order.length > 1 && (
        <label className="max-sm:hidden">
          <span className="sr-only">{copy.jumpTo}</span>
          <select className="field bk-jump" value={here ? String(here.writingId) : ''} onChange={(e) => e.target.value && go(Number(e.target.value))}>
            {!here && <option value="">{copy.jumpTo}</option>}
            {order.map((c, k) => (
              <option key={c.writingId} value={c.writingId}>
                {k + 1}. {c.title || copy.untitled}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="button" className="btn btn-ghost btn-icon btn-sm wk-touch" disabled={!prev} onClick={() => prev && go(prev.writingId)} aria-label={prev ? copy.prevChapter(prev.title || copy.untitled) : copy.noPrev}>
        <ChevronLeft size={16} />
      </button>
      <button type="button" className="btn btn-ghost btn-icon btn-sm wk-touch" disabled={!next} onClick={() => next && go(next.writingId)} aria-label={next ? copy.nextChapter(next.title || copy.untitled) : copy.noNext}>
        <ChevronRight size={16} />
      </button>
      {here && (
        <Link
          to={`/estudio/libro/${bookId}/escrito/nuevo${here.itemId ? `?despues=${here.itemId}` : ''}`}
          className="btn btn-ghost btn-icon btn-sm wk-touch"
          aria-label={copy.newChapterHere}
          title={copy.newChapterHere}
        >
          <Plus size={16} />
        </Link>
      )}
      {here && (
        <Link to={`/estudio/libro/${bookId}?ver=${here.writingId}`} className="btn btn-ghost btn-icon btn-sm wk-touch" aria-label={copy.seeInBook} title={copy.seeInBook}>
          <BookOpen size={15} />
        </Link>
      )}
    </nav>
  )
}
