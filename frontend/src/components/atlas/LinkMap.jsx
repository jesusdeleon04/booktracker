import { useRef, useState } from 'react'

export const BW = 150
export const BH = 46

const stored = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) || {}
  } catch {
    return {}
  }
}

/** From the side of `a` that faces `b` to the side of `b` that faces back. */
function route(a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (Math.abs(dy) > BH && Math.abs(dx) < BW * 1.6) {
    const down = dy > 0
    const x1 = a.x + BW / 2
    const y1 = a.y + (down ? BH : 0)
    const x2 = b.x + BW / 2
    const y2 = b.y + (down ? 0 : BH)
    const bend = down ? 30 : -30
    return { d: `M${x1} ${y1} C${x1} ${y1 + bend} ${x2} ${y2 - bend} ${x2} ${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 }
  }
  const right = dx >= 0
  const x1 = a.x + (right ? BW : 0)
  const y1 = a.y + BH / 2
  const x2 = b.x + (right ? 0 : BW)
  const y2 = b.y + BH / 2
  const bend = right ? 40 : -40
  return { d: `M${x1} ${y1} C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2 }
}

/** Each map has its own silhouette, so that one is never mistaken for another. */
const OUTLINE = {
  causa: `M0 0H${BW - 14}L${BW} ${BH / 2}L${BW - 14} ${BH}H0Z`,
  linaje: `M${BH / 2} 0H${BW - BH / 2}A${BH / 2} ${BH / 2} 0 0 1 ${BW - BH / 2} ${BH}H${BH / 2}A${BH / 2} ${BH / 2} 0 0 1 ${BH / 2} 0Z`,
  lugar: `M14 0H${BW - 14}L${BW} ${BH / 2}L${BW - 14} ${BH}H14L0 ${BH / 2}Z`,
  simbolo: `M12 0H${BW - 12}L${BW} 12V${BH - 12}L${BW - 12} ${BH}H12L0 ${BH - 12}V12Z`,
  libre: `M0 0H${BW}V${BH}H0Z`,
}

/**
 * A board of cards joined by lines, worked by hand: drag a card to place it (remembered in this browser), drag from its
 * dot to another card to join them, tap a card or a line. It only draws and listens: what a line means is the caller's.
 * edges: [{ id, a, b, title, label?, pending?, arrow? }]
 */
export default function LinkMap({ label, storageKey, ids, nameOf, auto, edges, selected, edge, onSelect, onEdge, onConnect, dot = 'right', linking = null, variant = 'libre', onOpen }) {
  const [placed, setPlaced] = useState(() => stored(storageKey))
  const [drag, setDrag] = useState(null)
  const [link, setLink] = useState(null)
  const [names, setNames] = useState(variant === 'linaje') // in a family tree the name of the tie is the point
  const [over, setOver] = useState(null)
  const svg = useRef(null)
  const pos = (i) => (drag?.id === i && drag.moved ? drag : placed[i] || auto[i])
  const width = Math.max(640, ...ids.map((i) => pos(i).x + BW + 40))
  const height = Math.max(260, ...ids.map((i) => pos(i).y + BH + 50))
  const anchor = (p) => (dot === 'bottom' ? { x: p.x + BW / 2, y: p.y + BH } : { x: p.x + BW, y: p.y + BH / 2 })
  const toLocal = (e) => {
    const r = svg.current?.getBoundingClientRect()
    if (!r?.width) return { x: e.clientX || 0, y: e.clientY || 0 }
    return { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height }
  }
  const under = (p) => ids.find((i) => p.x >= pos(i).x && p.x <= pos(i).x + BW && p.y >= pos(i).y && p.y <= pos(i).y + BH)
  const move = (e) => {
    if (!drag && !link) return
    const p = toLocal(e)
    if (link) return setLink({ ...link, to: p })
    setDrag({ ...drag, x: Math.max(0, p.x - drag.dx), y: Math.max(0, p.y - drag.dy), moved: drag.moved || Math.hypot(p.x - drag.x0, p.y - drag.y0) > 6 })
  }
  const up = (e) => {
    if (link) {
      const over = under(toLocal(e))
      setLink(null)
      if (over != null && over !== link.from) onConnect(link.from, over)
      return
    }
    if (!drag) return
    setDrag(null)
    if (!drag.moved) return
    const next = { ...placed, [drag.id]: { x: drag.x, y: drag.y } }
    setPlaced(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      /* the layout is a convenience */
    }
  }
  const pick = (i) => (linking != null && linking !== i ? onConnect(linking, i) : onSelect(i))
  const known = new Set(ids)

  return (
    <>
    {edges.some((x) => x.label) && <button type="button" className="atlas-map-names" aria-pressed={names} onClick={() => setNames(!names)}>{names ? 'Ocultar nombres de líneas' : 'Ver nombres de líneas'}</button>}
    <div className={`atlas-causal-scroll atlas-map-${variant}`}>
      <svg ref={svg} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="atlas-causal-map" role="group" aria-label={label}
        onPointerMove={move} onPointerUp={up} onPointerLeave={() => { setDrag(null); setLink(null) }}>
        <defs>
          <marker id="atlas-link-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 10 5 0 10z" fill="#efe4cf" /></marker>
        </defs>
        {edges.filter((x) => known.has(x.a) && known.has(x.b)).map((x) => {
          const r = route(pos(x.a), pos(x.b))
          return (
            <g key={x.id} className={`atlas-causal-edge${edge === x.id ? ' is-on' : ''}${x.pending ? ' is-pending' : ''}`} role="button" tabIndex={0}
              aria-label={x.title} onPointerEnter={() => setOver(x.id)} onPointerLeave={() => setOver(null)} onClick={() => onEdge(x.id)} onKeyDown={(e) => e.key === 'Enter' && onEdge(x.id)}>
              <path d={r.d} className="hit" />
              <path d={r.d} className="line" markerEnd={x.arrow ? 'url(#atlas-link-arrow)' : undefined} />
              {x.label && (names || over === x.id || edge === x.id || selected === x.a || selected === x.b) && <text x={r.mx} y={r.my - 4} textAnchor="middle">{x.label}</text>}
            </g>
          )
        })}
        {link?.to && <line x1={anchor(pos(link.from)).x} y1={anchor(pos(link.from)).y} x2={link.to.x} y2={link.to.y} className="atlas-causal-drawing" />}
        {ids.map((i) => {
          const p = pos(i)
          const n = nameOf(i)
          const a = anchor({ x: 0, y: 0 })
          return (
            <g key={i} transform={`translate(${p.x} ${p.y})`}>
              <g className={`atlas-causal-node${selected === i ? ' is-on' : ''}`} role="button" tabIndex={0} aria-label={n} aria-pressed={selected === i}
                onPointerDown={(e) => {
                  e.target.releasePointerCapture?.(e.pointerId)
                  const q = toLocal(e)
                  setDrag({ id: i, x: p.x, y: p.y, dx: q.x - p.x, dy: q.y - p.y, x0: q.x, y0: q.y, moved: false })
                }}
                onClick={() => pick(i)} onDoubleClick={() => onOpen?.(i)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick(i))}>
                <path d={OUTLINE[variant]} className="shape" />
                <text x={BW / 2} y={BH / 2 + 5} textAnchor="middle">{n.length > 19 ? `${n.slice(0, 18)}…` : n}</text>
                <title>{n}</title>
              </g>
              <circle cx={a.x} cy={a.y} r="9" className="atlas-causal-dot" aria-hidden="true"
                onPointerDown={(e) => {
                  e.stopPropagation()
                  e.target.releasePointerCapture?.(e.pointerId)
                  setLink({ from: i, to: null })
                }} />
            </g>
          )
        })}
      </svg>
    </div>
    </>
  )
}
