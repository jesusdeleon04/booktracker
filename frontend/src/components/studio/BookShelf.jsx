import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { FileUp, Plus } from 'lucide-react'
import { SPINE_INK, finishOf, perShelf, spineHeight, spineScale, spineText, spineThickness, thumbUrl, toShelves } from '../../lib/shelf'
import { importDoc, shelf as copy } from '../../lib/copy'
import './shelf.css'

export const LOOSE = 'loose'

/** Size and colours of a spine: shared by the shelf and by the preview in «Personalizar». */
export function spineStyle(book, scale) {
  const finish = finishOf(book.edition)
  const ink = spineText(book.color, finish, book.look?.text)
  // over an image the ink is light unless dark was asked for, and a veil of the opposite tone sits behind the title
  const dark = book.look?.text === 'dark'
  const onImage = !!book.cover?.url
  return {
    '--c': book.color,
    '--ink': onImage ? (dark ? SPINE_INK.dark : SPINE_INK.light) : ink.hex,
    '--veil': dark ? 'rgba(246, 236, 216, 0.72)' : 'rgba(20, 12, 6, 0.66)',
    '--fs': `${Math.round(11.5 * scale * 10) / 10}px`,
    width: Math.round(spineThickness(book.count) * scale),
    height: Math.round(spineHeight(book.id) * scale),
  }
}

/** What is printed on a spine: the name as it reads, with «_» shown as a space. The stored name never changes. */
export function spineName(name) {
  return String(name ?? '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** What is painted on a spine. */
export function SpineFace({ book }) {
  const crop = book.look?.crop || {}
  return (
    <>
      {book.cover?.url && (
        <span className="spine-art" aria-hidden="true">
          <img
            src={thumbUrl(book.cover.url, 96)}
            alt=""
            loading="lazy"
            decoding="async"
            draggable="false"
            style={{ objectPosition: `${Math.round((crop.x ?? 0.5) * 100)}% ${Math.round((crop.y ?? 0.5) * 100)}%` }}
          />
          <span className="spine-veil" />
        </span>
      )}
      <span className="spine-skin" aria-hidden="true" />
      <span className="spine-title">{spineName(book.name)}</span>
      <span className="spine-hit" aria-hidden="true" />
    </>
  )
}

/** One book standing on a shelf, spine towards the person. It is a button: the shelf is a filter. */
const Spine = memo(function Spine({ book, scale, selected, tabbable, onPick, onFocusItem }) {
  const finish = finishOf(book.edition)
  return (
    <button
      type="button"
      className={`spine spine-${finish}`}
      data-image={!!book.cover?.url}
      data-shelf-item={book.id}
      data-selected={selected}
      aria-pressed={selected}
      aria-label={copy.spineLabel(book.name, book.kind, book.count)}
      title={book.name}
      tabIndex={tabbable ? 0 : -1}
      style={spineStyle(book, scale)}
      onClick={() => onPick(book.id)}
      onFocus={() => onFocusItem(book.id)}
    >
      <SpineFace book={book} />
    </button>
  )
})

/** The loose writings: a stack of sheets resting on the shelf. */
function Pile({ count, selected, tabbable, onPick, onFocusItem }) {
  return (
    <button
      type="button"
      className="pile"
      data-shelf-item={LOOSE}
      data-selected={selected}
      aria-pressed={selected}
      aria-label={`${copy.loose}: ${count}`}
      title={copy.looseHint}
      tabIndex={tabbable ? 0 : -1}
      onClick={() => onPick(LOOSE)}
      onFocus={() => onFocusItem(LOOSE)}
    >
      <i /> <i /> <i /> <i />
    </button>
  )
}

function Lamp() {
  return (
    <span className="shelf-lamp" aria-hidden="true">
      <span className="shelf-lamp-glow" />
      <svg width="40" height="66" viewBox="0 0 40 66" focusable="false">
        <defs>
          <linearGradient id="lampShade" x1="0" x2="1">
            <stop offset="0" stopColor="#e9c887" />
            <stop offset="0.5" stopColor="#fff3cf" />
            <stop offset="1" stopColor="#d9ae66" />
          </linearGradient>
          <linearGradient id="lampBrass" x1="0" x2="1">
            <stop offset="0" stopColor="#6e5226" />
            <stop offset="0.5" stopColor="#c99d4f" />
            <stop offset="1" stopColor="#6e5226" />
          </linearGradient>
        </defs>
        <path d="M8 24 L14 4 H26 L32 24Z" fill="url(#lampShade)" stroke="#b58a3e" strokeWidth="1" />
        <rect x="19" y="24" width="2" height="30" fill="url(#lampBrass)" />
        <ellipse cx="20" cy="58" rx="12" ry="5" fill="url(#lampBrass)" />
      </svg>
    </span>
  )
}

/**
 * «Mis libros»: wooden shelves with real books. Picking a book filters the Studio by it; picking it again
 * (or «Todos») clears the filter. `selected` is null | 'loose' | a book id.
 */
export default function BookShelf({ books, looseCount, totalCount, selected, onSelect, onCreate, onManage, onImport }) {
  const rootRef = useRef(null)
  const [width, setWidth] = useState(1000)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [focusKey, setFocusKey] = useState(null)

  useEffect(() => {
    const el = rootRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    ro.observe(el)
    setWidth(Math.round(el.getBoundingClientRect().width) || 1000)
    return () => ro.disconnect()
  }, [])

  const showPile = looseCount > 0 || selected === LOOSE
  const size = perShelf(width)
  const narrow = width < 640
  const scale = spineScale(width)

  // `size` counts books only: the pile of sheets rides on the first shelf and the gap on the last one
  const rows = useMemo(() => {
    const shelves = toShelves(books.map((b) => ({ key: b.id, book: b })), size)
    if (shelves.length === 0) shelves.push([])
    if (showPile) shelves[0] = [{ key: LOOSE, pile: true }, ...shelves[0]]
    shelves[shelves.length - 1] = [...shelves[shelves.length - 1], { key: 'slot', slot: true }]
    return shelves
  }, [books, showPile, size])

  const order = useMemo(() => rows.flat().map((i) => i.key), [rows])
  const activeKey = order.includes(focusKey) ? focusKey : order.includes(selected) ? selected : order[0]

  const pick = (key) => onSelect(selected === key ? null : key)

  const onKeyDown = (e) => {
    const keys = { ArrowRight: 1, ArrowLeft: -1 }
    const items = [...rootRef.current.querySelectorAll('[data-shelf-item]')]
    const at = items.indexOf(document.activeElement)
    if (at < 0) return
    let next = null
    if (e.key in keys) next = items[(at + keys[e.key] + items.length) % items.length]
    else if (e.key === 'Home') next = items[0]
    else if (e.key === 'End') next = items[items.length - 1]
    if (next) {
      e.preventDefault()
      next.focus()
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    const value = name.trim()
    if (!value || busy) return
    setBusy(true)
    const created = await onCreate(value)
    setBusy(false)
    if (created) {
      setName('')
      setAdding(false)
      onSelect(created.id)
    }
  }

  const current = typeof selected === 'number' ? books.find((b) => b.id === selected) : null

  return (
    <section className="bookshelf" aria-labelledby="shelf-title" ref={rootRef} data-narrow={narrow}>
      <div className="bookshelf-head">
        <h2 id="shelf-title" className="bookshelf-title">
          {copy.title}
        </h2>
        <div className="bookshelf-chips">
          <button type="button" className="chip" data-active={selected === null} aria-pressed={selected === null} onClick={() => onSelect(null)}>
            {copy.all} <span className="font-mono text-[11px]">{totalCount}</span>
          </button>
          {showPile && (
            <button type="button" className="chip" data-active={selected === LOOSE} aria-pressed={selected === LOOSE} title={copy.looseHint} onClick={() => pick(LOOSE)}>
              {copy.loose} <span className="font-mono text-[11px]">{looseCount}</span>
            </button>
          )}
        </div>
        <div className="bookshelf-actions">
          {onManage && (
            <button type="button" className="btn btn-sm" onClick={onManage}>
              Libros
            </button>
          )}
          {onImport && (
            <button type="button" className="btn btn-sm" onClick={onImport}>
              <FileUp size={14} aria-hidden="true" /> {importDoc.button}
            </button>
          )}
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
            <Plus size={14} aria-hidden="true" /> {copy.newBook}
          </button>
        </div>
      </div>

      <div className="shelf-room" onKeyDown={onKeyDown}>
        {rows.map((row, r) => (
          <div key={r} className="shelf-unit">
            <div className="shelf-row" data-spread={narrow} style={{ minHeight: Math.round(150 * scale) }}>
              {row.map((item) =>
                item.pile ? (
                  <Pile key="pile" count={looseCount} selected={selected === LOOSE} tabbable={activeKey === LOOSE} onPick={pick} onFocusItem={setFocusKey} />
                ) : item.slot ? (
                  <button
                    key="slot"
                    type="button"
                    className="shelf-slot"
                    style={{ height: Math.round(116 * scale) }}
                    data-shelf-item="slot"
                    aria-label={copy.newBook}
                    title={copy.slot}
                    tabIndex={activeKey === 'slot' ? 0 : -1}
                    onClick={() => setAdding(true)}
                    onFocus={() => setFocusKey('slot')}
                  >
                    <Plus size={18} aria-hidden="true" />
                    <span className="shelf-slot-label" aria-hidden="true">
                      {copy.slotLabel}
                    </span>
                  </button>
                ) : (
                  <Spine key={item.key} book={item.book} scale={scale} selected={selected === item.key} tabbable={activeKey === item.key} onPick={pick} onFocusItem={setFocusKey} />
                ),
              )}
              {r === 0 && width >= 1024 && <Lamp />}
            </div>
            <div className="shelf-board" />
          </div>
        ))}
      </div>

      <div className="shelf-caption" aria-live="polite">
        {current?.cover?.url && <img className="shelf-front" src={thumbUrl(current.cover.url, 240)} alt={copy.frontCover(current.name)} decoding="async" />}
        <span>{current ? copy.selected(current.name, current.kind, current.count, copy.editions[finishOf(current.edition)]) : ' '}</span>
      </div>

      {adding && (
        <form className="shelf-new" onSubmit={submit}>
          <label className="sr-only" htmlFor="shelf-new-name">
            {copy.newBookName}
          </label>
          <input
            id="shelf-new-name"
            className="field h-10"
            value={name}
            maxLength={60}
            autoFocus
            placeholder={copy.newBookName}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setAdding(false)}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!name.trim() || busy}>
            {copy.create}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setAdding(false)}>
            {copy.cancel}
          </button>
        </form>
      )}
    </section>
  )
}
