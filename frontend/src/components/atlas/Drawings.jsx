import { useEffect, useMemo, useRef, useState } from 'react'
import { ARC_COLORS, dualTimelineLayout, forceLayout, nodeRadius, resonanceLayout } from '../../lib/atlas/geometry'
import { values } from '../../lib/atlas/vocab'

const W = 960
const CANVAS_FROM = 2000

/**
 * The constellation of relations: radius = centrality, k-cores as halos, bridges dashed in amber,
 * confirmed ties in solid chalk, unconfirmed in dashed violet, causal ties with an arrow.
 * Dragging from one star to another proposes a new relation (the author picks its type).
 */
export function Constellation({ graph, onOpen, onCreate }) {
  const nodes = useMemo(() => (graph?.nodes || []).filter((n) => n.degree > 0 || n.mentions > 0).slice(0, 400), [graph])
  const pos = useMemo(() => forceLayout(nodes.map((n) => ({ id: n.id })), graph?.edges || [], { width: W, height: 560 }), [nodes, graph])
  const [drag, setDrag] = useState(null)
  const [pending, setPending] = useState(null)
  const svg = useRef(null)
  const toLocal = (e) => {
    const r = svg.current.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * 560 }
  }
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]))
  return (
    <figure className="atlas-figure">
      <svg ref={svg} viewBox={`0 0 ${W} 560`} className="atlas-drawing" role="img" aria-label="Constelación de relaciones"
        onPointerMove={(e) => drag && setDrag({ ...drag, to: toLocal(e) })} onPointerUp={() => setDrag(null)}>
        <defs>
          <marker id="atlas-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="currentColor" />
          </marker>
        </defs>
        {(graph?.edges || []).map((e) => {
          const a = pos[e.source]
          const b = pos[e.target]
          if (!a || !b) return null
          const cls = ['atlas-edge', e.origin === 'generated_unconfirmed' ? 'is-pending' : 'is-confirmed', e.bridge ? 'is-bridge' : '', e.directed ? 'is-directed' : ''].join(' ')
          return <line key={e.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={cls} markerEnd={e.directed ? 'url(#atlas-arrow)' : undefined}><title>{e.type}{e.label ? ` · ${e.label}` : ''}</title></line>
        })}
        {drag && drag.to && <line x1={pos[drag.from].x} y1={pos[drag.from].y} x2={drag.to.x} y2={drag.to.y} className="atlas-edge is-drawing" />}
        {nodes.map((n) => {
          const p = pos[n.id]
          const r = nodeRadius(n)
          return (
            <g key={n.id} className="atlas-node" tabIndex={0} role="button" aria-label={`${n.name}, ${n.degree} relaciones`}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); setDrag({ from: n.id, to: null }) }}
              onPointerUp={(e) => {
                e.stopPropagation()
                if (drag && drag.from !== n.id && drag.to) setPending({ source: drag.from, target: n.id })
                else if (!drag?.to) onOpen?.(byId[n.id])
                setDrag(null)
              }}
              onKeyDown={(e) => e.key === 'Enter' && onOpen?.(byId[n.id])}>
              {Array.from({ length: Math.min(3, Math.max(0, (n.core || 0) - 1)) }, (_, k) => (
                <circle key={k} cx={p.x} cy={p.y} r={r + 5 + k * 4} className="atlas-core-halo" />
              ))}
              <circle cx={p.x} cy={p.y} r={r} className={`atlas-star is-${n.origin === 'generated_unconfirmed' ? 'g' : 'c'}${n.articulation ? ' is-hinge' : ''}`} />
              <text x={p.x} y={p.y + r + 14} className="atlas-star-label">{n.name}</text>
            </g>
          )
        })}
      </svg>
      {pending && (
        <form className="atlas-inbox-row" onSubmit={(e) => { e.preventDefault(); onCreate?.({ sourceId: pending.source, targetId: pending.target, type: e.currentTarget.elements.namedItem('type').value }); setPending(null) }}>
          <span className="atlas-hint">{byId[pending.source]?.name} → {byId[pending.target]?.name}</span>
          <select name="type" aria-label="Tipo de relación" defaultValue="afecto">
            {values('relation_type').map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
          </select>
          <button type="submit" className="atlas-btn is-primary">Crear relación</button>
          <button type="button" className="atlas-btn" onClick={() => setPending(null)}>Cancelar</button>
        </form>
      )}
      <figcaption className="atlas-hint">Radio = centralidad · halos = núcleo (k-core) · ámbar discontinuo = puente · tiza = confirmada · violeta discontinuo = sin confirmar · flecha = causa. Arrastra de una estrella a otra para relacionarlas.</figcaption>
    </figure>
  )
}

const REL_LABEL = { antes: 'antes', simultaneo: 'a la vez', durante: 'durante', solapa: 'se solapa con', incomparable: 'sin orden con' }

/**
 * The dual chronology: the telling above, the story below (Hasse layers, lanes for what is not ordered),
 * lines joining both positions of each milestone. Contradictions in amber with their cycle; intentional loops
 * as a ring. Dragging a milestone of the story onto another proposes an order (the author picks the relation).
 */
export function DualTimeline({ timeline, names, onCreate }) {
  const lay = useMemo(() => dualTimelineLayout(timeline, { width: W }), [timeline])
  const [drag, setDrag] = useState(null)
  const [pending, setPending] = useState(null)
  const conflict = new Set((timeline?.contradictions || []).flatMap((k) => k.constraints.map((c) => String(c.id))))
  const looped = new Set((timeline?.loops || []).flatMap((l) => l.constraints))
  const inConflict = new Set()
  for (const c of timeline?.constraints || []) if (conflict.has(String(c.id))) (inConflict.add(c.a), inConflict.add(c.b))
  const inLoop = new Set()
  for (const c of timeline?.constraints || []) if (looped.has(c.id)) (inLoop.add(c.a), inLoop.add(c.b))
  const name = (id) => names[id] || `#${id}`
  return (
    <figure className="atlas-figure">
      <svg viewBox={`0 0 ${W} ${lay.height}`} className="atlas-drawing" role="img" aria-label="Cronología: relato arriba, historia abajo">
        <text x="12" y="18" className="atlas-axis">RELATO</text>
        <text x="12" y="108" className="atlas-axis">HISTORIA</text>
        <line x1="30" x2={W - 30} y1={45} y2={45} className="atlas-baseline" />
        {Object.entries(lay.told).map(([id, p]) => lay.story[id] && <line key={`j${id}`} x1={p.x} y1={p.y} x2={lay.story[id].x} y2={lay.story[id].y} className="atlas-join" />)}
        {(timeline?.story?.hasse || []).map(([a, b]) => lay.story[a] && lay.story[b] && (
          <line key={`${a}-${b}`} x1={lay.story[a].x} y1={lay.story[a].y} x2={lay.story[b].x} y2={lay.story[b].y} className="atlas-edge is-confirmed is-directed" markerEnd="url(#atlas-arrow-t)" />
        ))}
        <defs>
          <marker id="atlas-arrow-t" viewBox="0 0 10 10" refX="16" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="currentColor" /></marker>
        </defs>
        {Object.entries(lay.told).map(([id, p]) => (
          <g key={`t${id}`}>
            <circle cx={p.x} cy={p.y} r={5} className="atlas-star is-c" />
            <text x={p.x} y={p.y - 10} className="atlas-star-label">{name(id)}</text>
          </g>
        ))}
        {Object.entries(lay.story).map(([id, p]) => (
          <g key={`s${id}`} className="atlas-node" tabIndex={0} role="button" aria-label={name(id)}
            onPointerDown={() => setDrag(id)}
            onPointerUp={() => { if (drag && drag !== id) setPending({ a: Number(drag), b: Number(id) }); setDrag(null) }}>
            {inLoop.has(Number(id)) && <circle cx={p.x} cy={p.y} r={13} className="atlas-loop" />}
            <circle cx={p.x} cy={p.y} r={7} className={`atlas-star ${inConflict.has(Number(id)) ? 'is-conflict' : 'is-c'}`} />
            <text x={p.x} y={p.y + 21} className="atlas-star-label">{name(id)}</text>
          </g>
        ))}
      </svg>
      {pending && (
        <form className="atlas-inbox-row" onSubmit={(e) => { e.preventDefault(); onCreate?.({ aId: pending.a, bId: pending.b, rel: e.currentTarget.elements.namedItem('rel').value }); setPending(null) }}>
          <span className="atlas-hint">{name(pending.a)} …</span>
          <select name="rel" aria-label="Relación temporal" defaultValue="antes">
            {values('order_rel').map((r) => <option key={r} value={r}>{REL_LABEL[r] || r}</option>)}
          </select>
          <span className="atlas-hint">… {name(pending.b)}</span>
          <button type="submit" className="atlas-btn is-primary">Fijar</button>
          <button type="button" className="atlas-btn" onClick={() => setPending(null)}>Cancelar</button>
        </form>
      )}
      {(timeline?.contradictions || []).map((k, i) => (
        <div key={i} className="atlas-finding is-aviso">
          <p>{k.authorOnly ? 'Tus datos no pueden ser ciertos a la vez:' : 'Se apartó una deducción que chocaba con tus datos:'}</p>
          <ul>{k.constraints.map((c) => <li key={c.id}>{c.desc}{c.quote ? <blockquote className="atlas-quote">{c.quote}</blockquote> : null}</li>)}</ul>
        </div>
      ))}
      <figcaption className="atlas-hint">{timeline?.note}</figcaption>
    </figure>
  )
}

function ArcsCanvas({ layout, height }) {
  const ref = useRef(null)
  useEffect(() => {
    const c = ref.current
    const ctx = c?.getContext?.('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, W, height)
    ctx.lineWidth = 0.8
    for (const a of layout.arcs) {
      ctx.strokeStyle = ARC_COLORS[a.color] || '#ede8df'
      ctx.globalAlpha = 0.35
      ctx.beginPath()
      ctx.moveTo(a.x1, layout.baseline)
      ctx.quadraticCurveTo((a.x1 + a.x2) / 2, layout.baseline - 2 * a.h, a.x2, layout.baseline)
      ctx.stroke()
    }
  }, [layout, height])
  return <canvas ref={ref} width={W} height={height} className="atlas-canvas" aria-hidden="true" />
}

/**
 * Resonances of the work: a bar per chapter (height = words) under a dark vault, arcs between chapters that
 * share a card, coloured by category or by distance; height = structural distance. Canvas past 2.000 arcs.
 */
export function Resonances({ data, color, onColor, kinds, onKinds, origin, onOrigin }) {
  const height = 440
  const layout = useMemo(() => resonanceLayout(data?.chapters || [], data?.arcs || [], { width: W, height }), [data])
  const all = ['personaje', 'lugar', 'tema', 'simbolo', 'hito', 'idea', 'concepto']
  return (
    <figure className="atlas-figure">
      <div className="atlas-seg" role="group" aria-label="Color">
        {[['categoria', 'Por categoría'], ['distancia', 'Por distancia']].map(([k, t]) => (
          <button key={k} type="button" aria-pressed={color === k} onClick={() => onColor?.(k)}>{t}</button>
        ))}
        {[['', 'Todo'], ['mine', 'Lo mío y confirmado'], ['generated_unconfirmed', 'Sin confirmar']].map(([k, t]) => (
          <button key={k || 'all'} type="button" aria-pressed={(origin || '') === k} onClick={() => onOrigin?.(k)}>{t}</button>
        ))}
      </div>
      <div className="atlas-seg" role="group" aria-label="Categorías">
        {all.map((k) => (
          <button key={k} type="button" aria-pressed={!kinds.length || kinds.includes(k)} onClick={() => onKinds?.(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k])}>{k}</button>
        ))}
      </div>
      <div className="atlas-reso">
        {layout.arcs.length > CANVAS_FROM && <ArcsCanvas layout={layout} height={height} />}
        <svg viewBox={`0 0 ${W} ${height}`} className="atlas-drawing" role="img" aria-label={`Resonancias: ${layout.arcs.length} arcos`}>
          {layout.bars.map((b, i) => <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} className="atlas-bar-ch"><title>{data.chapters[i]?.title}</title></rect>)}
          <line x1="0" x2={W} y1={layout.baseline} y2={layout.baseline} className="atlas-baseline" />
          {layout.arcs.length <= CANVAS_FROM && layout.arcs.map((a, i) => (
            <path key={i} d={a.path} className="atlas-arc" stroke={ARC_COLORS[a.color] || '#ede8df'}>
              <title>{a.name}: {a.chapters} capítulos, {a.words} palabras</title>
            </path>
          ))}
        </svg>
      </div>
      <figcaption className="atlas-hint">Altura de cada barra = palabras del capítulo. Cada arco une dos apariciones sucesivas de una ficha; su altura es la distancia entre ellas.</figcaption>
    </figure>
  )
}
