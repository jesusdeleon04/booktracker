import { useEffect, useId, useState } from 'react'

/**
 * The search field shared by the book and poem pickers: a list under it, arrows, Enter and Escape.
 * `options`: [{key, group, ...}] already filtered; `children(option)` draws one.
 */
export default function Combo({ label, placeholder, query, onQuery, options, onPick, empty, loading, children }) {
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const listId = useId()
  const current = Math.min(active, Math.max(0, options.length - 1))
  useEffect(() => { if (open) document.getElementById(`${listId}-${current}`)?.scrollIntoView?.({ block: 'nearest' }) }, [current, listId, open])
  const pick = (o) => { setOpen(false); onPick(o) }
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
      else onQuery('')
    }
  }
  return (
    <div className="soc-combo" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <input className="soc-input" role="combobox" aria-label={label} aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={open && options.length ? `${listId}-${current}` : undefined}
        placeholder={placeholder} autoComplete="off" value={query}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={onKey}
        onChange={(e) => { onQuery(e.target.value); setActive(0); setOpen(true) }} />
      {open && (
        <ul className="soc-results" role="listbox" id={listId} aria-label={label} tabIndex={-1}>
          {loading && <li role="presentation">Buscando…</li>}
          {!loading && options.length === 0 && <li role="presentation">{empty}</li>}
          {options.map((o, i) => [
            (i === 0 || options[i - 1].group !== o.group) && <li key={o.group} role="presentation">{o.group}</li>,
            <li key={o.key} id={`${listId}-${i}`} role="option" aria-selected={i === current} className={`soc-result${i === current ? ' is-active' : ''}`}
              onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}>
              {children(o)}
            </li>,
          ])}
        </ul>
      )}
    </div>
  )
}
