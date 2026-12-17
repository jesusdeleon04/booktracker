import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom'
import './pick.css'

const narrow = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 640px)').matches
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const read = (select) => [...select.options].map((o, i) => ({
  i,
  value: o.value,
  label: o.dataset.name || o.textContent,
  text: fold(`${o.textContent} ${o.dataset.alias || ''}`),
  group: o.dataset.group || (o.parentElement?.tagName === 'OPTGROUP' ? o.parentElement.label : ''),
  order: Number(o.dataset.order ?? 0),
  disabled: o.disabled,
}))

/**
 * The one menu of the Atlas. The real <select> stays (forms, FormData and labels read it); what the reader sees and
 * opens is the observatory's own panel: search, groups by kind, inside the frame, a bottom sheet on a phone.
 */
export default function AtlasSelect({ children, className = '', footer = null, onFocus, ...props }) {
  const select = useRef(null)
  const trigger = useRef(null)
  const pop = useRef(null)
  const list = useRef(null)
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [items, setItems] = useState([])
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('')
  const [active, setActive] = useState(-1)
  const label = props['aria-label'] || ''

  // after every render: the chosen option's text, and (while open) the options, which may have changed
  useLayoutEffect(() => {
    const el = select.current
    if (!el) return
    const o = el.options[el.selectedIndex]
    setCurrent(o ? o.dataset.name || o.textContent : '')
    if (open) {
      const next = read(el)
      setItems((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
    }
  })

  const close = (back = true) => {
    setOpen(false)
    setQuery('')
    setGroup('')
    if (back) trigger.current?.focus()
  }
  const show = () => {
    const next = read(select.current)
    setItems(next)
    setActive(next.findIndex((o) => o.value === select.current.value && o.value !== ''))
    setOpen(true)
  }
  const choose = (value) => {
    const el = select.current
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, value)
    el.dispatchEvent(new Event('change', { bubbles: true }))
    setCurrent(el.options[el.selectedIndex]?.dataset.name || el.options[el.selectedIndex]?.textContent || '')
    close()
  }

  const groups = useMemo(() => {
    const seen = new Map()
    for (const o of items) if (o.group && !seen.has(o.group)) seen.set(o.group, o.order)
    return [...seen].sort((a, b) => a[1] - b[1]).map(([g]) => g)
  }, [items])
  const shown = useMemo(() => {
    const q = fold(query.trim())
    const match = items.filter((o) => (!q || o.text.includes(q)) && (!group || o.group === group) && !((q || group) && o.value === ''))
    // the empty choice first, then each group together (alphabetical inside); ungrouped menus keep their order
    return [...match].sort((a, b) => (a.value === '' ? -1 : b.value === '' ? 1 : a.order - b.order
      || a.group.localeCompare(b.group) || (a.group ? a.label.localeCompare(b.label) : a.i - b.i)))
  }, [items, query, group])
  const searchable = items.length > 8 || groups.length > 0 || !!query

  useEffect(() => {
    if (!open) return
    const away = (e) => !pop.current?.contains(e.target) && !trigger.current?.contains(e.target) && close(false)
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [open])

  useLayoutEffect(() => {
    const el = pop.current
    const ref = trigger.current
    if (!open || !el || !ref || narrow()) return
    const boundary = ref.closest('.atlas-frame, .atlas-drawer') || 'clippingAncestors'
    const place = () => computePosition(ref, el, {
      strategy: 'fixed',
      placement: 'bottom-start',
      middleware: [
        offset(6),
        flip({ padding: 8 }),
        shift({ padding: 8, boundary }),
        size({
          padding: 8,
          boundary,
          apply({ availableHeight, availableWidth, rects }) {
            el.style.maxHeight = `${Math.max(180, Math.min(440, availableHeight))}px`
            el.style.width = `${Math.min(Math.max(rects.reference.width, 300), Math.max(220, availableWidth), 440)}px`
          },
        }),
      ],
    }).then(({ x, y }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px` }))
    if (typeof ResizeObserver === 'undefined') {
      place()
      return
    }
    return autoUpdate(ref, el, place)
  }, [open])

  useEffect(() => {
    if (!open) return
    const field = pop.current?.querySelector('input')
    if (field && !narrow()) field.focus()
    else pop.current?.focus()
  }, [open, searchable])

  useEffect(() => {
    if (open) list.current?.querySelector('.is-active')?.scrollIntoView?.({ block: 'nearest' })
  }, [active, open])

  const keys = (e) => {
    e.stopPropagation() // the drawer and the page do not also act on these
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!shown.length) return
      const at = shown.findIndex((o) => o.i === active)
      const to = e.key === 'ArrowDown' ? Math.min(shown.length - 1, at + 1) : Math.max(0, at - 1)
      setActive(shown[to].i)
    } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
      e.preventDefault()
      const o = shown.find((x) => x.i === active) || shown.find((x) => x.value !== '')
      if (o && !o.disabled) choose(o.value)
    } else if (e.key === 'Tab') close(false)
  }

  return (
    <span className={`atlas-pick ${className}`}>
      <select {...props} ref={select} className="atlas-pick-native" tabIndex={-1}
        onFocus={(e) => { onFocus?.(e); trigger.current?.focus() }}
        onChange={(e) => props.onChange?.(e)}>
        {children}
      </select>
      <button type="button" ref={trigger} className="atlas-pick-btn" disabled={props.disabled} aria-haspopup="listbox" aria-expanded={open}
        aria-label={label ? `${label}: ${current}. Abrir la lista` : undefined}
        onClick={(e) => { e.preventDefault(); open ? close() : show() }}
        onKeyDown={(e) => (e.key === 'ArrowDown' || e.key === 'ArrowUp') && (e.preventDefault(), show())}>
        <span>{current || ' '}</span>
        <i aria-hidden="true">▾</i>
      </button>
      {open && createPortal(
        <>
          <div className="atlas-pop-veil" aria-hidden="true" />
          <div ref={pop} className="atlas-pop" tabIndex={-1} onKeyDown={keys} onClick={(e) => { e.stopPropagation(); e.preventDefault() }}>
            <div className="atlas-pop-head">
              <b>{label || 'Elegir'}</b>
              <button type="button" className="atlas-pop-x" aria-label="Cerrar la lista" onClick={() => close()}>×</button>
            </div>
            {searchable && (
              <input autoComplete="off" type="search" className="atlas-pop-search" value={query} placeholder="Buscar…" aria-label={`Buscar en ${label || 'la lista'}`}
                onChange={(e) => { setQuery(e.target.value); setActive(-1) }} />
            )}
            {groups.length > 1 && items.length > 8 && (
              <div className="atlas-pop-chips" role="group" aria-label="Tipos">
                <button type="button" aria-pressed={!group} onClick={() => setGroup('')}>Todo</button>
                {groups.map((g) => (
                  <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(group === g ? '' : g)}>{g}</button>
                ))}
              </div>
            )}
            <ul ref={list} className="atlas-pop-list" role="listbox" aria-label={label || 'Opciones'}>
              {shown.map((o, k) => (
                <li key={o.i} role="presentation">
                  {o.group && o.group !== shown[k - 1]?.group && <p className="atlas-pop-group" aria-hidden="true">{o.group}</p>}
                  <button type="button" role="option" aria-selected={o.value === select.current?.value} disabled={o.disabled}
                    className={o.i === active ? 'is-active' : ''} onPointerMove={() => setActive(o.i)} onClick={() => choose(o.value)}>
                    {o.label}
                  </button>
                </li>
              ))}
              {!shown.some((o) => o.value !== '') && <li className="atlas-pop-none">Nada con ese texto.</li>}
            </ul>
            {footer && <div className="atlas-pop-foot">{footer}</div>}
          </div>
        </>,
        document.body,
      )}
    </span>
  )
}
