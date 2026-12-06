import { useEffect, useId, useRef, useState } from 'react'

/**
 * A button that opens a menu: aria-haspopup="menu", role=menu/menuitem, arrows and Home/End move,
 * Escape and Tab close it, and the focus goes back to the button.
 *   items: [{ label, onSelect, icon?, disabled?, hint? }] (falsy entries are skipped)
 */
export default function MenuButton({ label, children, items, className = 'btn btn-sm', align = 'right', title }) {
  const [open, setOpen] = useState(false)
  const button = useRef(null)
  const menu = useRef(null)
  const id = useId()
  const list = (items || []).filter(Boolean)

  const focusItem = (i) => {
    const els = [...(menu.current?.querySelectorAll('[role="menuitem"]:not([disabled])') || [])]
    if (!els.length) return
    els[(i + els.length) % els.length].focus()
  }

  useEffect(() => {
    if (!open) return
    requestAnimationFrame(() => focusItem(0))
    const away = (e) => {
      if (!menu.current?.contains(e.target) && !button.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  const close = (refocus = true) => {
    setOpen(false)
    if (refocus) button.current?.focus()
  }

  const onKey = (e) => {
    const els = [...menu.current.querySelectorAll('[role="menuitem"]:not([disabled])')]
    const i = els.indexOf(document.activeElement)
    if (e.key === 'ArrowDown') focusItem(i + 1)
    else if (e.key === 'ArrowUp') focusItem(i - 1)
    else if (e.key === 'Home') focusItem(0)
    else if (e.key === 'End') focusItem(els.length - 1)
    else if (e.key === 'Escape') close()
    else if (e.key === 'Tab') return close(false)
    else return
    e.preventDefault()
  }

  return (
    <span className="relative inline-flex">
      <button
        ref={button}
        type="button"
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        title={title}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setOpen(true)
          }
        }}
      >
        {children}
      </button>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          aria-label={label}
          onKeyDown={onKey}
          className={`wk-menu absolute top-full z-40 mt-1.5 min-w-56 rounded-2xl border border-line-strong bg-surface p-1.5 shadow-[var(--shadow-pop)] ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {list.map((it, i) => (
            <button
              key={i}
              type="button"
              role="menuitem"
              tabIndex={-1}
              disabled={it.disabled}
              className="wk-menuitem flex w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm disabled:opacity-45"
              onClick={() => {
                close()
                it.onSelect?.()
              }}
            >
              {it.icon && <it.icon size={15} aria-hidden="true" className="shrink-0 text-ink-3" />}
              <span className="min-w-0 flex-1">
                <span className="block">{it.label}</span>
                {it.hint && <span className="block text-xs text-ink-3">{it.hint}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </span>
  )
}
