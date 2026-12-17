import { useEffect, useMemo, useRef, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import CardSelect from './CardSelect'
import { contextKinds } from '../../lib/atlas/kinds'

const CAUSAL = ['causa', 'consecuencia', 'motivo']
const BW = 150
const BH = 46

/** Columns by the longest chain of causes (capped, so a loop does not push forever); rows in order of arrival. */
export function causalLayout(ids, edges) {
  const depth = Object.fromEntries(ids.map((i) => [i, 0]))
  for (let pass = 0; pass < ids.length; pass++) {
    let moved = false
    for (const e of edges) {
      if (depth[e.sourceId] == null || depth[e.targetId] == null) continue
      const d = Math.min(ids.length - 1, depth[e.sourceId] + 1)
      if (d > depth[e.targetId]) {
        depth[e.targetId] = d
        moved = true
      }
    }
    if (!moved) break
  }
  const used = {}
  return Object.fromEntries(ids.map((i) => {
    const col = depth[i]
    used[col] = (used[col] || 0) + 1
    return [i, { x: 20 + col * (BW + 70), y: 20 + (used[col] - 1) * (BH + 30) }]
  }))
}

const stored = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key)) || {}
  } catch {
    return {}
  }
}

/**
 * «¿Por qué?» drawn by hand: every cause of the book as an arrow between cards. Drag from the dot of one card to another to
 * say «this leads to that»; drag a card to place it; tap a card or an arrow to work on it. Everything written is the author's.
 */
export default function CausalMap({ bookId, cards = [], selected, onSelect, onOpen }) {
  const rev = useAtlasRevision(bookId)
  const [rels, setRels] = useState([])
  const [added, setAdded] = useState([])
  const key = `atlas-map-${bookId}`
  const [placed, setPlaced] = useState(() => stored(key))
  const [drag, setDrag] = useState(null)
  const [link, setLink] = useState(null)
  const [edge, setEdge] = useState(null)
  const [msg, setMsg] = useState('')
  const [turn, setTurn] = useState(0)
  const svg = useRef(null)
  useEffect(() => {
    let live = true
    atlasApi.relations?.(bookId)?.then((d) => live && setRels((d?.relations || d || []).filter((r) => CAUSAL.includes(r.type)))).catch(() => {})
    return () => {
      live = false
    }
  }, [bookId, rev, turn])
  const byId = useMemo(() => Object.fromEntries(cards.map((c) => [c.id, c])), [cards])
  const ids = useMemo(() => [...new Set([...rels.flatMap((r) => [r.sourceId, r.targetId]), ...cards.filter((c) => c.kind === 'hito').map((c) => c.id), ...added])].filter((i) => byId[i]), [rels, cards, added, byId])
  const auto = useMemo(() => causalLayout(ids, rels), [ids, rels])
  const pos = (i) => (drag?.id === i && drag.moved ? drag : placed[i] || auto[i])
  const width = Math.max(640, ...ids.map((i) => pos(i).x + BW + 40))
  const height = Math.max(260, ...ids.map((i) => pos(i).y + BH + 40))
  const toLocal = (e) => {
    const r = svg.current?.getBoundingClientRect()
    if (!r?.width) return { x: e.clientX || 0, y: e.clientY || 0 }
    return { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height }
  }
  const under = (p) => ids.find((i) => p.x >= pos(i).x && p.x <= pos(i).x + BW && p.y >= pos(i).y && p.y <= pos(i).y + BH)
  const run = async (fn, text) => {
    try {
      await fn()
      setMsg(text)
      setEdge(null)
      setTurn((t) => t + 1)
    } catch (e) {
      setMsg(e?.message || 'No se pudo.')
    }
  }
  const connect = (a, b) => {
    setLink(null)
    if (a === b) return
    run(() => atlasApi.createRelation(bookId, { sourceId: a, targetId: b, type: 'causa', directed: true }), `«${byId[a].name}» lleva a «${byId[b].name}».`)
  }
  const move = (e) => {
    if (!drag && !link?.drawing) return
    const p = toLocal(e)
    if (link?.drawing) return setLink({ ...link, to: p })
    const x = Math.max(0, p.x - drag.dx)
    const y = Math.max(0, p.y - drag.dy)
    setDrag({ ...drag, x, y, moved: drag.moved || Math.hypot(p.x - drag.x0, p.y - drag.y0) > 6 })
  }
  const up = (e) => {
    if (link?.drawing) {
      const over = under(toLocal(e))
      if (over != null && over !== link.from) return connect(link.from, over)
      return setLink(null)
    }
    if (!drag) return
    setDrag(null)
    if (drag.moved) {
      const next = { ...placed, [drag.id]: { x: drag.x, y: drag.y } }
      setPlaced(next)
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        /* the layout is a convenience */
      }
    }
  }
  const pick = (i) => {
    if (link && !link.drawing) return connect(link.from, i)
    setEdge(null)
    onSelect?.(String(i))
  }
  const rel = rels.find((r) => r.id === edge)
  const sel = selected ? Number(selected) : null

  return (
    <div className="atlas-causal">
      <p className="atlas-hint" style={{ marginTop: 0 }}>Arrastra desde el punto de una ficha hasta otra para decir que una lleva a la otra. Toca una flecha para cambiarla.</p>
      <CardSelect cards={cards.filter((c) => !ids.includes(c.id))} kinds={contextKinds('porque')} value="" onChange={(v) => v && setAdded((a) => [...a, Number(v)])} label="Añadir al mapa" placeholder="añadir una ficha…" />
      {ids.length === 0 && <p className="atlas-empty">El mapa está en blanco: añade una ficha o un hito.</p>}
      {ids.length > 0 && (
        <div className="atlas-causal-scroll">
          <svg ref={svg} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="atlas-causal-map" role="group" aria-label="Mapa de causas"
            onPointerMove={move} onPointerUp={up} onPointerLeave={() => { setDrag(null); setLink((l) => (l?.drawing ? null : l)) }}>
            <defs>
              <marker id="atlas-causal-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 10 5 0 10z" fill="#efe4cf" /></marker>
            </defs>
            {rels.map((r) => {
              if (!byId[r.sourceId] || !byId[r.targetId]) return null
              const a = pos(r.sourceId)
              const b = pos(r.targetId)
              const forward = b.x >= a.x + BW
              const x1 = a.x + BW
              const y1 = a.y + BH / 2
              const x2 = forward ? b.x : b.x + BW / 2
              const y2 = forward ? b.y + BH / 2 : b.y + BH
              const d = forward ? `M${x1} ${y1} C${x1 + 45} ${y1} ${x2 - 45} ${y2} ${x2} ${y2}` : `M${x1} ${y1} C${x1 + 70} ${y1 + 70} ${x2} ${y2 + 70} ${x2} ${y2}`
              return (
                <g key={r.id} className={`atlas-causal-edge${edge === r.id ? ' is-on' : ''}${r.origin === 'generated_unconfirmed' ? ' is-pending' : ''}`} role="button" tabIndex={0}
                  aria-label={`Causa: ${byId[r.sourceId].name} lleva a ${byId[r.targetId].name}`} onClick={() => setEdge(r.id)} onKeyDown={(e) => e.key === 'Enter' && setEdge(r.id)}>
                  <path d={d} className="hit" />
                  <path d={d} className="line" markerEnd="url(#atlas-causal-arrow)" />
                </g>
              )
            })}
            {link?.drawing && link.to && <line x1={pos(link.from).x + BW} y1={pos(link.from).y + BH / 2} x2={link.to.x} y2={link.to.y} className="atlas-causal-drawing" />}
            {ids.map((i) => {
              const p = pos(i)
              const n = byId[i].name
              return (
                <g key={i} transform={`translate(${p.x} ${p.y})`}>
                  <g className={`atlas-causal-node${sel === i ? ' is-on' : ''}`} role="button" tabIndex={0} aria-label={n} aria-pressed={sel === i}
                    onPointerDown={(e) => {
                      e.target.releasePointerCapture?.(e.pointerId)
                      const q = toLocal(e)
                      setDrag({ id: i, x: p.x, y: p.y, dx: q.x - p.x, dy: q.y - p.y, x0: q.x, y0: q.y, moved: false })
                    }}
                    onClick={() => pick(i)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick(i))}>
                    <rect width={BW} height={BH} rx="6" />
                    <text x={BW / 2} y={BH / 2 + 5} textAnchor="middle">{n.length > 19 ? `${n.slice(0, 18)}…` : n}</text>
                    <title>{n}</title>
                  </g>
                  <circle cx={BW} cy={BH / 2} r="9" className="atlas-causal-dot" aria-hidden="true"
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      e.target.releasePointerCapture?.(e.pointerId)
                      setLink({ from: i, drawing: true, to: null })
                    }} />
                </g>
              )
            })}
          </svg>
        </div>
      )}
      {sel && byId[sel] && (
        <div className="atlas-actions">
          <b>{byId[sel].name}</b>
          <button type="button" className="atlas-btn is-sm" onClick={() => onOpen?.(byId[sel])}>Abrir la ficha</button>
          <button type="button" className="atlas-btn is-sm" aria-pressed={!!link} onClick={() => setLink(link ? null : { from: sel })}>{link ? 'Toca la consecuencia…' : 'Conectar desde aquí'}</button>
        </div>
      )}
      {rel && (
        <form key={rel.id} className="atlas-tl-form" aria-label="Editar la causa" onSubmit={(e) => {
          e.preventDefault()
          const label = e.currentTarget.elements.namedItem('label').value.trim()
          run(() => atlasApi.updateRelation(bookId, rel.id, { label }), 'Nota guardada: ahora es tuya.')
        }}>
          <b>«{byId[rel.sourceId]?.name}» → «{byId[rel.targetId]?.name}»</b>
          <label>Por qué <input name="label" defaultValue={rel.label || ''} maxLength={200} placeholder="tu nota" /></label>
          <button type="submit" className="atlas-btn is-primary is-sm">Guardar</button>
          <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.updateRelation(bookId, rel.id, { sourceId: rel.targetId, targetId: rel.sourceId }), 'Sentido invertido.')}>Invertir</button>
          {rel.origin === 'generated_unconfirmed' && <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.act(bookId, 'relations', rel.id, 'accept'), 'Causa confirmada.')}>Confirmar</button>}
          <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.deleteRelation(bookId, rel.id), 'Causa borrada. Puedes deshacerlo en Historial.')}>Borrar</button>
          <button type="button" className="atlas-btn is-sm" onClick={() => setEdge(null)}>Cerrar</button>
        </form>
      )}
      <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
    </div>
  )
}
