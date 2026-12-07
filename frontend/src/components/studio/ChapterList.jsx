import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { BookOpen, LayoutGrid, List, Palette } from 'lucide-react'
import { studioApi } from '../../lib/studio'
import { finishOf } from '../../lib/shelf'
import { look as lookCopy, shelf as copy } from '../../lib/copy'

const VIEW_KEY = 'bt-studio-book-view'
export const BOOK_VIEWS = ['cards', 'list']

/** How a chosen book is shown in the Studio: as cards (the default) or as a numbered list. Remembered here. */
export function readBookView() {
  try {
    const v = localStorage.getItem(VIEW_KEY)
    return BOOK_VIEWS.includes(v) ? v : 'cards'
  } catch {
    return 'cards'
  }
}
export function saveBookView(v) {
  try {
    localStorage.setItem(VIEW_KEY, v)
  } catch {
    /* ignore */
  }
}

/** Two pressed-state buttons: «Tarjetas» and «Lista». */
export function ViewSwitch({ view, onView }) {
  const items = [
    { key: 'cards', label: copy.views.cards, Icon: LayoutGrid },
    { key: 'list', label: copy.views.list, Icon: List },
  ]
  return (
    <div className="view-switch" role="group" aria-label={copy.views.label}>
      {items.map(({ key, label, Icon }) => (
        <button key={key} type="button" aria-pressed={view === key} data-active={view === key} title={label} onClick={() => onView(key)}>
          <Icon size={16} aria-hidden="true" />
          <span className="view-switch-label">{label}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * The chosen book: its header (name, kind, chapters, words, «Personalizar», «Abrir libro») and, in the
 * list view, its writings read as chapters in the book's own order. In the cards view the Studio draws
 * the cards under this header.
 */
export default function ChapterList({ book, refreshKey, onCustomize, view = 'list', onView }) {
  const [sheet, setSheet] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    setFailed(false)
    studioApi
      .book(book.id)
      .then((data) => live && setSheet(data))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [book.id, refreshKey])

  const chapters = sheet?.categoryId === book.id ? sheet.chapters : []
  const words = chapters.filter((c) => c.included).reduce((n, c) => n + (c.words || 0), 0)
  const shown = chapters.filter((c) => c.included)
  const left = chapters.filter((c) => !c.included)
  const kind = (sheet?.kind || book.kind || '').trim()
  const edition = copy.editions[finishOf(sheet?.edition || book.edition)]

  return (
    <section className="chapters" aria-labelledby="chapters-title">
      <header className="chapters-head">
        <div className="min-w-0">
          <h3 id="chapters-title" className="chapters-title" aria-label={copy.chaptersOf(book.name)}>
            {book.name}
          </h3>
          <p className="chapters-sub">
            {[kind, copy.chapters(shown.length), copy.words(words), `edición ${edition}`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="chapters-actions">
          {onView && <ViewSwitch view={view} onView={onView} />}
          {onCustomize && (
            <button type="button" className="btn h-11 shrink-0" onClick={() => onCustomize(book.id)} aria-label={lookCopy.title(book.name)}>
              <Palette size={16} aria-hidden="true" /> {lookCopy.open}
            </button>
          )}
          <Link to={`/estudio/libro/${book.id}`} className="btn btn-primary h-11 shrink-0" title={copy.openHint}>
            <BookOpen size={16} aria-hidden="true" /> {copy.open}
          </Link>
        </div>
      </header>

      {view === 'cards' ? null : failed ? (
        <p className="chapters-empty">No pudimos leer los capítulos de este libro. Prueba de nuevo en un momento.</p>
      ) : shown.length === 0 && left.length === 0 ? (
        <p className="chapters-empty">{sheet ? copy.noChapters : ' '}</p>
      ) : (
        <ol className="chapters-list">
          {[...shown, ...left].map((c, i) => (
            <li key={c.writingId} data-excluded={!c.included}>
              <Link to={`/estudio/escrito/${c.writingId}`} className="chapter-row">
                <span className="chapter-n" aria-hidden="true">
                  {c.included ? shown.indexOf(c) + 1 : '–'}
                </span>
                <span className="chapter-title">{c.title || 'Sin título'}</span>
                {c.guest && <span className="chapter-tag">{copy.guest}</span>}
                {!c.included && <span className="chapter-tag">{copy.excluded}</span>}
                <span className="chapter-status" data-status={c.status}>
                  {copy.statuses[c.status] || copy.statuses.draft}
                </span>
                <span className="chapter-words">{copy.words(c.words)}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
