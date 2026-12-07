import { useCallback, useEffect, useRef } from 'react'

/**
 * Dragging with mouse or finger (pointer events), no library. The handle has `touch-action: none`, so
 * the page still scrolls everywhere else. While dragging, `locate(x, y)` turns the point under the
 * finger into a drop target; near the top or bottom edge of `scroller` the list scrolls by itself.
 *
 *   const start = usePointerDrag({ scroller, locate, onOver, onDrop, onCancel })
 *   <button onPointerDown={(e) => start(e, key)} …/>
 */
export function usePointerDrag({ scroller, locate, onOver, onDrop, onCancel }) {
  const drag = useRef(null)
  const cbs = useRef({})
  cbs.current = { locate, onOver, onDrop, onCancel }

  const stop = useCallback(() => {
    const d = drag.current
    if (!d) return
    cancelAnimationFrame(d.raf)
    d.el.removeEventListener('pointermove', d.move)
    d.el.removeEventListener('pointerup', d.up)
    d.el.removeEventListener('pointercancel', d.cancel)
    window.removeEventListener('keydown', d.key, true)
    document.documentElement.classList.remove('wk-dragging')
    drag.current = null
  }, [])

  useEffect(() => stop, [stop])

  return useCallback(
    (e, key) => {
      if (e.button != null && e.button !== 0) return
      const el = e.currentTarget
      const d = { key, el, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, active: false, target: null, raf: 0 }
      const scrollEdge = () => {
        const box = scroller?.current?.getBoundingClientRect()
        if (d.active && box) {
          const edge = 48
          const dy = d.y < box.top + edge ? -1 : d.y > box.bottom - edge ? 1 : 0
          const dx = d.x < box.left + edge ? -1 : d.x > box.right - edge ? 1 : 0
          if (dy || dx) {
            scroller.current.scrollBy(dx * 12, dy * 12)
            d.target = cbs.current.locate(d.x, d.y, key)
            cbs.current.onOver(d.target, key)
          }
        }
        d.raf = requestAnimationFrame(scrollEdge)
      }
      d.move = (ev) => {
        d.x = ev.clientX
        d.y = ev.clientY
        if (!d.active) {
          if (Math.hypot(d.x - d.x0, d.y - d.y0) < 5) return
          d.active = true
          document.documentElement.classList.add('wk-dragging')
          d.raf = requestAnimationFrame(scrollEdge)
        }
        ev.preventDefault()
        d.target = cbs.current.locate(d.x, d.y, key)
        cbs.current.onOver(d.target, key)
      }
      d.up = () => {
        const { active, target } = d
        stop()
        if (active) cbs.current.onDrop(target, key)
      }
      d.cancel = () => {
        const was = d.active
        stop()
        if (was) cbs.current.onCancel?.(key)
      }
      d.key = (ev) => {
        if (ev.key === 'Escape' && d.active) {
          ev.preventDefault()
          ev.stopPropagation()
          d.cancel()
        }
      }
      try {
        el.setPointerCapture?.(e.pointerId)
      } catch {
        /* a synthetic event without a real pointer */
      }
      el.addEventListener('pointermove', d.move)
      el.addEventListener('pointerup', d.up)
      el.addEventListener('pointercancel', d.cancel)
      window.addEventListener('keydown', d.key, true)
      drag.current = d
    },
    [scroller, stop],
  )
}

/** Before, after or inside a row, from where the point falls on it. */
export function zoneOf(rect, y, canHold) {
  const f = (y - rect.top) / Math.max(1, rect.height)
  if (canHold && f > 0.28 && f < 0.72) return 'inside'
  return f < 0.5 ? 'before' : 'after'
}
