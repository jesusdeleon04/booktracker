import { useEffect, useRef, useState } from 'react'
import './expand.css'

const BOARDS = '.atlas-timeline-scroll, .atlas-causal-scroll'

/** Scales the drawing of a scrolling board, keeping the point under the cursor (or the centre) where it is. */
function zoomBoard(box, factor, at) {
  const svg = box?.querySelector('svg')
  const before = svg?.getBoundingClientRect()
  if (!before?.width) return
  // the frame keeps its size: only what is drawn inside it grows or shrinks
  box.style.height ||= `${box.getBoundingClientRect().height}px`
  svg.dataset.style ??= svg.style.cssText // to give it back as React drew it
  svg.dataset.base ||= before.width
  const base = Number(svg.dataset.base)
  const k = Math.min(3, Math.max(0.3, (before.width / base) * factor))
  const frame = box.getBoundingClientRect()
  const p = at || { x: frame.left + frame.width / 2, y: frame.top + frame.height / 2 }
  const share = { x: (p.x - before.left) / before.width, y: (p.y - before.top) / before.height }
  Object.assign(svg.style, { width: `${base * k}px`, minWidth: `${base * k}px`, maxWidth: 'none', height: 'auto', minHeight: '0' })
  const after = svg.getBoundingClientRect()
  box.scrollLeft += after.left + share.x * after.width - p.x
  box.scrollTop += after.top + share.y * after.height - p.y
}

/** Any map or board, on the whole screen. The same elements stay mounted, so nothing typed, selected or placed is lost. */
export default function Expandable({ label, children }) {
  const [full, setFull] = useState(false)
  const root = useRef(null)
  const zoom = (factor) => root.current.querySelectorAll(BOARDS).forEach((box) => zoomBoard(box, factor))
  // a touchpad pinch arrives as a wheel with Ctrl; in full view the plain wheel zooms too
  useEffect(() => {
    const el = root.current
    const wheel = (e) => {
      const box = e.target.closest?.(BOARDS)
      if (!box || !(e.ctrlKey || e.metaKey || full)) return
      e.preventDefault()
      zoomBoard(box, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), { x: e.clientX, y: e.clientY })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [full])
  // entering or leaving full view gives the frame a new size, so the drawing starts again at its own scale
  useEffect(() => {
    root.current.querySelectorAll(BOARDS).forEach((box) => {
      box.style.height = ''
      const svg = box.querySelector('svg')
      if (!svg?.dataset.base) return
      delete svg.dataset.base
      svg.style.cssText = svg.dataset.style
    })
  }, [full])
  useEffect(() => {
    if (!full) return undefined
    const esc = (e) => e.key === 'Escape' && !e.defaultPrevented && setFull(false)
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', esc)
    return () => {
      document.body.style.overflow = before
      window.removeEventListener('keydown', esc)
    }
  }, [full])
  return (
    <div ref={root} className={`atlas-expand${full ? ' is-full' : ''}`} role={full ? 'dialog' : undefined} aria-label={full ? label : undefined}>
      <div className="atlas-expand-bar">
        <span className="atlas-expand-zoom">
          <button type="button" aria-label="Alejar el tablero" onClick={() => zoom(0.8)}>－</button>
          <button type="button" aria-label="Acercar el tablero" onClick={() => zoom(1.25)}>＋</button>
        </span>
        <button type="button" aria-pressed={full} onClick={() => setFull(!full)}>{full ? '✕ Salir de vista completa' : '⤢ Vista completa'}</button>
      </div>
      {children}
    </div>
  )
}
