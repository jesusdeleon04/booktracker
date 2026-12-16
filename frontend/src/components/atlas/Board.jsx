import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import './board.css'

const none = []

/**
 * The pinned board every list of the Atlas hangs on: a wooden frame with brass corners and a plate, notes of paper
 * inside (the children of an `.atlas-notes-grid`), and a thread between the pins of two notes that are related
 * (`threads`: pairs of ids matching the notes' `data-pin`). Nothing is drawn that is not a real relation.
 */
export default function Board({ title, threads = none, className = '', children }) {
  const cloth = useRef(null)
  const [lines, setLines] = useState(none)
  const key = threads.map((t) => t.join('-')).join(',')

  const measure = useCallback(() => {
    const box = cloth.current
    if (!box || !key) return setLines(none)
    const pin = (id) => {
      const el = box.querySelector(`[data-pin="${id}"]`)
      return el ? [el.offsetLeft + el.offsetWidth / 2, el.offsetTop + 4] : null
    }
    const next = key.split(',').map((pair) => {
      const [a, b] = pair.split('-').map(pin)
      return a && b ? { id: pair, a, b } : null
    }).filter(Boolean)
    setLines((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next))
  }, [key])

  useLayoutEffect(() => {
    measure()
    if (typeof ResizeObserver === 'undefined' || !key) return
    const ro = new ResizeObserver(measure)
    ro.observe(cloth.current)
    for (const el of cloth.current.querySelectorAll('[data-pin]')) ro.observe(el)
    return () => ro.disconnect()
  })

  return (
    <div className={`atlas-board ${className}`}>
      <p className="atlas-board-plate">Atlas · {title}</p>
      <div className="atlas-board-cloth" ref={cloth}>
        {lines.length > 0 && (
          <svg className="atlas-board-threads" aria-hidden="true">
            {lines.map((l, i) => (
              <g key={l.id} className={i % 3 === 2 ? 'is-red' : ''}>
                <path d={`M${l.a[0]} ${l.a[1]} Q${(l.a[0] + l.b[0]) / 2} ${(l.a[1] + l.b[1]) / 2 + 14} ${l.b[0]} ${l.b[1]}`} />
              </g>
            ))}
          </svg>
        )}
        {children}
      </div>
    </div>
  )
}
