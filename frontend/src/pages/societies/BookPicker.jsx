import { useEffect, useId, useState } from 'react'
import { api } from '../../lib/api'

const STATUS = { want: 'Por leer', reading: 'Leyendo', read: 'Leído' }
const fold = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const publicCover = (...urls) => urls.find((u) => typeof u === 'string' && /^https?:\/\//.test(u))?.replace(/^http:\/\/books\.google\.com\//, 'https://books.google.com/')

/** A cover, or the fallback when the book has none (or its image no longer loads). */
export function BookCover({ url, className = 'soc-thumb', children }) {
  const [broken, setBroken] = useState(false)
  if (url && !broken) return <img className={className} src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
  return <span className={className} aria-hidden={children ? undefined : true}>{children}</span>
}

/** The book (or poem source) of a shared card. */
export function BookLine({ meta }) {
  if (!meta) return null
  const text = [meta.title, meta.author, meta.year, meta.page && `p. ${meta.page}`].filter(Boolean).join(' · ')
  return (
    <div className="soc-bookline">
      {meta.coverUrl && <BookCover url={meta.coverUrl} />}
      <span>{text}</span>
    </div>
  )
}

/**
 * Choosing a book by its name: first the member's own library (only they see it), then the catalog, and by hand
 * when neither has it. `value` is {title, author, bookId?, coverUrl?}; only the chosen book ever leaves here.
 */
export default function BookPicker({ value, onChange }) {
  const [library, setLibrary] = useState(null)
  const [query, setQuery] = useState('')
  const [catalog, setCatalog] = useState([])
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const [manual, setManual] = useState(false)
  const [picked, setPicked] = useState(false)
  const listId = useId()

  useEffect(() => { api.get('/books').then((rows) => setLibrary(Array.isArray(rows) ? rows : [])).catch(() => setLibrary([])) }, [])
  useEffect(() => {
    setCatalog([])
    const q = query.trim()
    if (q.length < 3) return
    const abort = new AbortController()
    const timer = setTimeout(() => { api.search(q, abort.signal).then((r) => setCatalog(r?.items || [])).catch(() => {}) }, 350)
    return () => { clearTimeout(timer); abort.abort() }
  }, [query])
  // the composer empties the value after sending
  useEffect(() => { if (!value.title && !manual) setPicked(false) }, [value.title, manual])

  const q = fold(query.trim())
  const mine = (library || [])
    .filter((b) => !q || fold(`${b.title} ${(b.authors || []).join(' ')}`).includes(q))
    .sort((a, b) => String(b.addedAt || '').localeCompare(String(a.addedAt || '')))
    .slice(0, 30)
    .map((b) => ({ key: `l${b.id}`, group: 'Tu biblioteca', book: b, note: [b.year, STATUS[b.status]].filter(Boolean).join(' · '), value: { bookId: b.id } }))
  const outside = catalog.slice(0, 8).map((b, i) => ({ key: `c${b.id || i}`, group: 'En el catálogo', book: b, note: b.year || '', value: { coverUrl: publicCover(b.coverUrl, b.coverAltUrl) } }))
  const options = [...mine, ...outside]
  const current = Math.min(active, Math.max(0, options.length - 1))

  const pick = (o) => {
    onChange({ title: o.book.title, author: (o.book.authors || []).slice(0, 3).join(', '), coverUrl: publicCover(o.book.coverUrl, o.book.coverAltUrl), ...o.value })
    setPicked(true)
    setOpen(false)
    setQuery('')
  }
  const onKey = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      if (options.length) setActive((current + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length)
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      if (open && options[current]) pick(options[current])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (open) setOpen(false)
      else setQuery('')
    }
  }
  useEffect(() => { document.getElementById(`${listId}-${current}`)?.scrollIntoView?.({ block: 'nearest' }) }, [current, listId])

  if (picked && value.title) {
    return (
      <div className="soc-picker">
        <div className="soc-picked">
          <BookCover url={value.coverUrl} />
          <span><strong>{value.title}</strong>{value.author && <small>{value.author}</small>}</span>
          <button type="button" className="soc-btn is-ghost" onClick={() => { setPicked(false); setOpen(true); onChange({}) }}>Cambiar</button>
        </div>
      </div>
    )
  }
  if (manual) {
    return (
      <div className="soc-picker">
        <input className="soc-input" placeholder="Título del libro" aria-label="Título" maxLength={200} value={value.title} onChange={(e) => onChange({ title: e.target.value, author: value.author })} />
        <input className="soc-input" placeholder="Autor" aria-label="Autor" maxLength={200} value={value.author} onChange={(e) => onChange({ title: value.title, author: e.target.value })} />
        <button type="button" className="soc-btn is-quiet" onClick={() => { setManual(false); onChange({}) }}>Buscar en la biblioteca</button>
      </div>
    )
  }
  return (
    <div className="soc-picker" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <input className="soc-input" role="combobox" aria-label="Buscar un libro" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={open && options.length ? `${listId}-${current}` : undefined}
        placeholder="Escribe el nombre del libro" autoComplete="off" value={query}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={onKey}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true) }} />
      {open && (
        <ul className="soc-results" role="listbox" id={listId} aria-label="Libros" tabIndex={-1}>
          {library === null && <li role="presentation">Abriendo tu biblioteca…</li>}
          {library && options.length === 0 && <li role="presentation">{q ? 'No lo encuentro' : 'Tu biblioteca está vacía: escribe un nombre'}</li>}
          {options.map((o, i) => [
            (i === 0 || options[i - 1].group !== o.group) && <li key={o.group} role="presentation">{o.group}</li>,
            <li key={o.key} id={`${listId}-${i}`} role="option" aria-selected={i === current} className={`soc-result${i === current ? ' is-active' : ''}`}
              onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}>
              <BookCover url={publicCover(o.book.coverUrl, o.book.coverAltUrl)} />
              <span><strong>{o.book.title}</strong><small>{(o.book.authors || []).slice(0, 2).join(', ')}</small>{o.note && <small>{o.note}</small>}</span>
            </li>,
          ])}
        </ul>
      )}
      <button type="button" className="soc-btn is-quiet" onClick={() => { setManual(true); setOpen(false); onChange({ title: query.trim(), author: '' }) }}>Escribirlo a mano</button>
    </div>
  )
}
