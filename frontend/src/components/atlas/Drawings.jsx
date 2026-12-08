import { useEffect, useMemo, useRef, useState } from 'react'
import { ARC_COLORS, dualTimelineLayout, forceLayout, resonanceLayout } from '../../lib/atlas/geometry'
import { label, values } from '../../lib/atlas/vocab'
import { REL_COLOR, kindLabel } from './Cards'
import { Method, OriginTag } from './Origin'

const W = 960
const GW = 640
const GH = 450
const CANVAS_FROM = 2000
const CAUSAL = ['causa', 'consecuencia', 'motivo']
const CX = GW / 2
const CY = GH / 2

/** The node of a card, by kind: circle = person, rectangle = event, rhombus = concept/theme/symbol,
 *  dashed ellipse = idea, double circle = place. Size follows centrality. */
function Shape({ n, p, s, on }) {
  const fill = on ? '#e0b25a' : 'rgba(6,6,11,.92)'
  const stroke = n.origin === 'generated_unconfirmed' ? '#9b8cf0' : n.kind === 'idea' ? '#b79bd1' : ['tema', 'concepto', 'simbolo'].includes(n.kind) ? '#c9706a' : '#e0b25a'
  const dash = n.origin === 'generated_unconfirmed' || n.kind === 'idea' ? '4 4' : undefined
  if (n.kind === 'hito') return <rect x={p.x - s * 1.9} y={p.y - s * 0.62} width={s * 3.8} height={s * 1.24} rx="6" fill={fill} stroke={stroke} strokeDasharray={dash} className={`atlas-star ${n.origin === 'generated_unconfirmed' ? 'is-g' : 'is-c'}`} />
  if (['tema', 'concepto', 'simbolo'].includes(n.kind)) return <polygon points={`${p.x},${p.y - s * 1.1} ${p.x + s * 1.4},${p.y} ${p.x},${p.y + s * 1.1} ${p.x - s * 1.4},${p.y}`} fill={fill} stroke={stroke} strokeDasharray={dash} className={`atlas-star ${n.origin === 'generated_unconfirmed' ? 'is-g' : 'is-c'}`} />
  if (n.kind === 'idea') return <ellipse cx={p.x} cy={p.y} rx={s * 1.7} ry={s * 0.85} fill={fill} stroke={stroke} strokeDasharray="4 4" className="atlas-star is-g" />
  return (
    <>
      {n.kind === 'lugar' && <circle cx={p.x} cy={p.y} r={s + 4} fill="none" stroke={stroke} strokeOpacity=".5" />}
      <circle cx={p.x} cy={p.y} r={s} fill={fill} stroke={stroke} strokeDasharray={dash} className={`atlas-star ${n.origin === 'generated_unconfirmed' ? 'is-g' : 'is-c'}${n.articulation ? ' is-hinge' : ''}`} />
    </>
  )
}

function frameTicks() {
  const out = []
  for (let t = 0; t <= GW; t += 16) {
    out.push(<line key={`a${t}`} x1={t} y1="0" x2={t} y2={t % 80 ? 5 : 10} stroke="rgba(236,232,220,.35)" />)
    out.push(<line key={`b${t}`} x1={t} y1={GH} x2={t} y2={t % 80 ? GH - 5 : GH - 10} stroke="rgba(236,232,220,.25)" />)
  }
  for (let t = 0; t <= GH; t += 16) {
    out.push(<line key={`c${t}`} x1="0" y1={t} x2={t % 80 ? 5 : 10} y2={t} stroke="rgba(236,232,220,.35)" />)
    out.push(<line key={`d${t}`} x1={GW} y1={t} x2={t % 80 ? GW - 5 : GW - 10} y2={t} stroke="rgba(236,232,220,.25)" />)
  }
  return out
}

/**
 * The constellation of relations, drawn as in the sketches: a graduated frame with orbits and crosshair, each card
 * with the shape of its kind, ties coloured by kind (family, love, conflict, alliance), causes with an arrow and
 * their «porque», proposals in dotted violet. Selecting a card draws its gravity ellipses with its quotes on a
 * curve and opens the side panel with every tie, its method and origin, and Accept / Dismiss for proposals.
 * Dragging from one card to another proposes a new tie (the author picks its type).
 */
/** What the graph measured, when it has nothing to draw: honest numbers and what the author can do. */
export function GraphDiagnostic({ d }) {
  if (!d) return null
  return (
    <div className="atlas-diagnostic" role="status">
      <p style={{ margin: 0 }}>
        {d.entities === 0
          ? 'El Atlas todavía no tiene fichas de este libro, así que no hay estrellas que dibujar.'
          : d.mentioned === 0 && d.withRelations === 0
            ? 'Hay fichas, pero ninguna aparece todavía en el texto ni tiene relaciones.'
            : 'Hay muy poca señal para dibujar.'}
      </p>
      <ul>
        <li>{d.entities} fichas · {d.mentioned} con menciones en el texto · {d.withRelations} con relaciones · {d.edges} relaciones · {d.chapters} capítulos</li>
        <li>Se dibuja cada ficha que el texto nombra o que tiene una relación.</li>
      </ul>
      <p className="atlas-hint">Pulsa «Leer libro» para que el Atlas lea los capítulos, o añade una ficha y una relación tuyas.</p>
    </div>
  )
}

export function Constellation({ graph, layer = 'todo', onOpen, onCreate, onAct }) {
  const keep = (row) => layer === 'todo' || (layer === 'gen' ? row.origin === 'generated_unconfirmed' : row.origin !== 'generated_unconfirmed')
  const edgesAll = (graph?.edges || []).filter(keep)
  const nodes = useMemo(() => (graph?.nodes || []).filter((n) => n.degree > 0 || n.mentions > 0).slice(0, 160), [graph])
  const pos = useMemo(() => forceLayout(nodes.map((n) => ({ id: n.id })), graph?.edges || [], { width: GW, height: GH, iterations: 260 }), [nodes, graph])
  const base = Math.max(12, Math.min(34, 34 * Math.sqrt(10 / Math.max(10, nodes.length))))
  const size = (n) => base * (0.75 + 0.8 * Math.sqrt(Math.max(0, n.betweenness || 0))) + Math.min(6, n.degree || 0)
  const [sel, setSel] = useState(null)
  const [drag, setDrag] = useState(null)
  const [pending, setPending] = useState(null)
  const svg = useRef(null)
  const toLocal = (e) => {
    const r = svg.current.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * GW, y: ((e.clientY - r.top) / r.height) * GH }
  }
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]))
  const selEdges = sel ? edgesAll.filter((e) => e.source === sel || e.target === sel) : []
  const c0 = sel && pos[sel]
  const g0 = c0 ? size(byId[sel]) * 1.6 : 0
  const quotes = selEdges.map((e) => e.label || e.type).join('   ·   ')
  const npend = edgesAll.filter((e) => e.origin === 'generated_unconfirmed').length
  if (!nodes.length) return <GraphDiagnostic d={graph?.diagnostic} />
  return (
    <figure className="atlas-figure">
      {npend > 0 && (
        <div className="atlas-sugg" style={{ marginTop: 0, marginBottom: 12 }}>
          <span><b>{npend} {npend === 1 ? 'relación generada' : 'relaciones generadas'}</b> desde tu texto {npend === 1 ? 'espera' : 'esperan'} confirmación. Se ven en violeta punteado y no son definitivas hasta que las aceptes.</span>
        </div>
      )}
      <div className="atlas-cols is-side">
        <div>
          <svg ref={svg} viewBox={`0 0 ${GW} ${GH}`} className="atlas-drawing" role="img" aria-label="Grafo de relaciones entre personajes, acontecimientos, conceptos e ideas"
            onPointerMove={(e) => drag && setDrag({ ...drag, to: toLocal(e) })} onPointerUp={() => setDrag(null)}>
            <defs>
              {['cau', 'tem'].map((k) => (
                <marker key={k} id={`atlas-ar-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M0 0 10 5 0 10z" fill={k === 'cau' ? '#efe4cf' : '#b79bd1'} />
                </marker>
              ))}
            </defs>
            {[70, 150, 230, 300].map((r, i) => (
              <circle key={r} cx={CX} cy={CY} r={r} fill="none" stroke={`rgba(236,232,220,${i % 2 ? 0.07 : 0.13})`} strokeDasharray={i % 2 ? '2 6' : undefined} />
            ))}
            <g stroke="rgba(236,232,220,.1)">
              <line x1="20" y1={CY} x2={GW - 20} y2={CY} />
              <line x1={CX} y1="5" x2={CX} y2={GH - 5} />
            </g>
            {c0 && (
              <g aria-hidden="true">
                {[[g0 + 22, 'rgba(155,140,240,.28)', '90 6 2 8'], [g0 + 46, 'rgba(224,178,90,.22)', '140 12'], [g0 + 78, 'rgba(236,232,220,.12)', '40 10 4 10']].map(([r, st, d]) => (
                  <ellipse key={r} cx={c0.x} cy={c0.y} rx={r} ry={r * 0.82} fill="none" stroke={st} strokeDasharray={d} transform={`rotate(-18 ${c0.x} ${c0.y})`} />
                ))}
                <path id="atlas-gq" d={`M${c0.x - g0 - 10} ${c0.y} a${g0 + 10} ${g0 + 10} 0 1 1 ${2 * g0 + 20} 0 a${g0 + 10} ${g0 + 10} 0 1 1 ${-2 * g0 - 20} 0`} fill="none" />
                {quotes && (
                  <text style={{ fontFamily: 'var(--mono)', fontSize: 8.5, fill: 'rgba(236,232,220,.55)', letterSpacing: 1.4 }}>
                    <textPath href="#atlas-gq">{`${quotes}   ·   ${quotes}`}</textPath>
                  </text>
                )}
              </g>
            )}
            {frameTicks()}
            {edgesAll.map((e) => {
              const a = pos[e.source]
              const b = pos[e.target]
              if (!a || !b) return null
              const causal = CAUSAL.includes(e.type)
              let bx = b.x
              let by = b.y
              if (causal || e.directed) {
                const dx = b.x - a.x
                const dy = b.y - a.y
                const d = Math.hypot(dx, dy) || 1
                const r = size(byId[e.target] || {}) * 1.2
                bx = b.x - (dx / d) * r
                by = b.y - (dy / d) * r
              }
              const off = e.type === 'conflicto' ? 22 : 0
              const mx = (a.x + bx) / 2 + (CX - (a.x + bx) / 2) * 0.24 + off
              const my = (a.y + by) / 2 + (CY - (a.y + by) / 2) * 0.24 + off
              const on = !sel || e.source === sel || e.target === sel
              const cls = ['atlas-edge', on ? '' : 'is-dim', e.origin === 'generated_unconfirmed' ? 'is-pending' : 'is-confirmed', e.bridge ? 'is-bridge' : '', e.directed ? 'is-directed' : ''].join(' ')
              return (
                <path key={e.id} d={`M${a.x} ${a.y} Q${mx} ${my} ${bx} ${by}`} className={cls} stroke={REL_COLOR[e.type] || '#ece8dc'}
                  strokeDasharray={e.type === 'conflicto' ? '7 5' : undefined} markerEnd={causal || e.directed ? `url(#atlas-ar-${causal ? 'cau' : 'tem'})` : undefined}>
                  <title>{causal ? `Porque: ${e.label || e.type}` : e.label || e.type}</title>
                </path>
              )
            })}
            {drag && drag.to && <line x1={pos[drag.from].x} y1={pos[drag.from].y} x2={drag.to.x} y2={drag.to.y} className="atlas-edge is-drawing" />}
            {nodes.map((n) => {
              const p = pos[n.id]
              const s = size(n)
              const on = sel === n.id
              return (
                <g key={n.id} className="node atlas-node" tabIndex={0} role="button" aria-pressed={on} aria-label={`${n.name}, ${n.degree} relaciones`}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture?.(e.pointerId)
                    setDrag({ from: n.id, to: null })
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation()
                    if (drag && drag.from !== n.id && drag.to) setPending({ source: drag.from, target: n.id })
                    else if (!drag?.to) setSel(sel === n.id ? null : n.id)
                    setDrag(null)
                  }}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSel(sel === n.id ? null : n.id))}>
                  {Array.from({ length: Math.min(3, Math.max(0, (n.core || 0) - 1)) }, (_, k) => (
                    <circle key={k} cx={p.x} cy={p.y} r={s + 7 + k * 5} className="atlas-core-halo" fill="none" stroke="rgba(224,178,90,.16)" />
                  ))}
                  <Shape n={n} p={p} s={s} on={on} />
                  <text x={p.x} y={p.y + 5} style={{ fontSize: Math.max(11, Math.min(17, s * 0.5)) }}>{n.name.length > 18 ? `${n.name.slice(0, 17)}…` : n.name}</text>
                </g>
              )
            })}
          </svg>
          <div className="atlas-legend-lines">
            <span><i style={{ background: '#e0b25a' }} />Familia</span>
            <span><i style={{ background: '#c9706a' }} />Afecto</span>
            <span><i style={{ background: '#b36b59' }} />Conflicto</span>
            <span><i style={{ background: '#7fa3a0' }} />Coaparición, lugar</span>
            <span><i style={{ background: '#efe4cf' }} />Causa (flecha)</span>
            <span><i style={{ background: '#9b8cf0' }} />Generada, sin confirmar</span>
          </div>
          <div className="atlas-legend-lines">
            <span>● Personaje</span><span>◎ Lugar</span><span>▭ Hito</span><span>◆ Tema, símbolo</span><span>⬭ Idea</span>
          </div>
        </div>
        <aside className="atlas-panel">
          {sel && byId[sel] ? (
            <>
              <div className="atlas-eyebrow">{kindLabel(byId[sel].kind)}</div>
              <h3 style={{ fontFamily: 'var(--display)', fontSize: 28, margin: '2px 0 0', fontWeight: 500 }}>{byId[sel].name}</h3>
              <p className="atlas-hint">
                {selEdges.length} {selEdges.length === 1 ? 'relación' : 'relaciones'} · {byId[sel].mentions} menciones
              </p>
              <button type="button" className="atlas-btn is-sm" onClick={() => onOpen?.(byId[sel])}>Abrir la ficha</button>
              {selEdges.map((e) => {
                const other = byId[e.source === sel ? e.target : e.source]
                const causal = CAUSAL.includes(e.type)
                return (
                  <div key={e.id} className="atlas-rel" style={{ alignItems: 'flex-start' }}>
                    <span className="atlas-dot" style={{ background: REL_COLOR[e.type] || '#a5a2b6', marginTop: 6 }} />
                    <div style={{ flex: 1 }}>
                      {causal ? (e.source === sel ? '→ ' : '← ') : ''}
                      {other?.name}
                      <div className="atlas-hint" style={{ margin: 0 }}>{causal ? `Porque: ${e.label || e.type}` : e.label || e.type.replace('_', ' ')}</div>
                      <div className="atlas-actions" style={{ marginTop: 4 }}>
                        <Method value={e.method || (e.origin === 'author_written' ? null : 'regla')} />
                        <OriginTag row={e} />
                      </div>
                      {e.origin === 'generated_unconfirmed' && (
                        <div className="atlas-actions" style={{ marginTop: 6 }}>
                          <button type="button" className="atlas-btn is-primary is-sm" onClick={() => onAct?.(e, 'accept')}>Aceptar</button>
                          <button type="button" className="atlas-btn is-sm" onClick={() => onAct?.(e, 'dismiss')}>Descartar</button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </>
          ) : (
            <>
              <h3 style={{ fontFamily: 'var(--display)', fontSize: 26, margin: 0, fontWeight: 500 }}>Toca un nodo</h3>
              <p className="atlas-hint">Cada relación se detecta en tu texto. Verás de dónde sale, el método y si falta tu confirmación. Las flechas indican causa. Arrastra de un nodo a otro para crear una relación tuya.</p>
            </>
          )}
        </aside>
      </div>
      {pending && (
        <form className="atlas-inbox-row" style={{ marginTop: 12 }} onSubmit={(e) => {
          e.preventDefault()
          onCreate?.({ sourceId: pending.source, targetId: pending.target, type: e.currentTarget.elements.namedItem('type').value })
          setPending(null)
        }}>
          <span className="atlas-hint">{byId[pending.source]?.name} → {byId[pending.target]?.name}</span>
          <select name="type" aria-label="Tipo de relación" defaultValue="afecto">
            {values('relation_type').map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
          </select>
          <button type="submit" className="atlas-btn is-primary">Crear relación</button>
          <button type="button" className="atlas-btn" onClick={() => setPending(null)}>Cancelar</button>
        </form>
      )}
    </figure>
  )
}

const REL_LABEL = { antes: 'antes', simultaneo: 'a la vez', durante: 'durante', solapa: 'se solapa con', incomparable: 'sin orden con' }

/**
 * The dual chronology: the telling above, the story below (Hasse layers, lanes for what is not ordered), lines
 * joining both positions of each milestone. Milestones are labelled cartouches whose border says their origin.
 * Contradictions in amber with their cycle explained; intentional loops as a ring. Dragging a milestone of the
 * story onto another proposes an order (the author picks the relation).
 */
export function DualTimeline({ timeline, names, origins = {}, onCreate }) {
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
  const cart = (id, p, cls) => {
    const o = origins[id]
    const stroke = inConflict.has(Number(id)) ? '#d98f4a' : o === 'generated_unconfirmed' ? '#9b8cf0' : o === 'author_written' ? '#e0b25a' : 'rgba(236,232,220,.7)'
    const t = name(id)
    const w = Math.max(70, Math.min(150, t.length * 7.5 + 24))
    return (
      <g>
        <rect x={p.x - w / 2} y={p.y - 15} width={w} height="30" rx="3" fill="rgba(6,6,11,.92)" stroke={stroke} strokeDasharray={o === 'generated_unconfirmed' ? '3 3' : undefined} />
        <circle cx={p.x - w / 2 + 9} cy={p.y} r="3" className={`atlas-star ${cls}`} fill={stroke} />
        <text x={p.x + 4} y={p.y + 4} textAnchor="middle" style={{ fontFamily: 'var(--display)', fontSize: 13.5, fill: 'var(--text)' }}>{t.length > 18 ? `${t.slice(0, 17)}…` : t}</text>
      </g>
    )
  }
  return (
    <figure className="atlas-figure">
      <svg viewBox={`0 0 ${W} ${lay.height}`} className="atlas-drawing" role="img" aria-label="Cronología: relato arriba, historia abajo">
        <defs>
          <marker id="atlas-arrow-t" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="#ece8dc" /></marker>
        </defs>
        <ellipse cx={W / 2} cy={lay.height / 2 + 20} rx={W * 0.42} ry={lay.height * 0.42} fill="none" stroke="rgba(236,232,220,.08)" />
        <ellipse cx={W / 2} cy={lay.height / 2 + 20} rx={W * 0.27} ry={lay.height * 0.25} fill="none" stroke="rgba(236,232,220,.06)" strokeDasharray="2 6" />
        <text x="14" y="20" className="atlas-axis">RELATO · ORDEN EN EL LIBRO</text>
        <text x="14" y="110" className="atlas-axis">HISTORIA · ORDEN EN EL TIEMPO</text>
        <line x1="30" x2={W - 30} y1={45} y2={45} className="atlas-baseline" />
        {Object.entries(lay.told).map(([id, p]) => lay.story[id] && <line key={`j${id}`} x1={p.x} y1={p.y} x2={lay.story[id].x} y2={lay.story[id].y} className="atlas-join" />)}
        {(timeline?.story?.hasse || []).map(([a, b]) => lay.story[a] && lay.story[b] && (
          <line key={`${a}-${b}`} x1={lay.story[a].x + 40} y1={lay.story[a].y} x2={lay.story[b].x - 44} y2={lay.story[b].y} stroke="rgba(236,232,220,.6)" strokeWidth="1.2" markerEnd="url(#atlas-arrow-t)" />
        ))}
        {Object.entries(lay.told).map(([id, p]) => (
          <g key={`t${id}`}>
            <circle cx={p.x} cy={p.y} r={4} fill="#e0b25a" />
            <text x={p.x} y={p.y - 10} className="atlas-star-label">{name(id)}</text>
          </g>
        ))}
        {Object.entries(lay.story).map(([id, p]) => (
          <g key={`s${id}`} className="atlas-node" tabIndex={0} role="button" aria-label={name(id)}
            onPointerDown={() => setDrag(id)}
            onPointerUp={() => {
              if (drag && drag !== id) setPending({ a: Number(drag), b: Number(id) })
              setDrag(null)
            }}>
            {inLoop.has(Number(id)) && <ellipse cx={p.x} cy={p.y} rx={86} ry={24} className="atlas-loop" />}
            {cart(id, p, inConflict.has(Number(id)) ? 'is-conflict' : 'is-c')}
          </g>
        ))}
      </svg>
      {pending && (
        <form className="atlas-inbox-row" style={{ marginTop: 12 }} onSubmit={(e) => {
          e.preventDefault()
          onCreate?.({ aId: pending.a, bId: pending.b, rel: e.currentTarget.elements.namedItem('rel').value })
          setPending(null)
        }}>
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
        <div key={i} className="atlas-find is-aviso">
          <div className="meta"><span className="atlas-pill is-regla">{label('method', 'regla')}</span></div>
          <h4>{k.authorOnly ? 'Tus datos no pueden ser ciertos a la vez:' : 'Se apartó una deducción que chocaba con tus datos:'}</h4>
          {k.constraints.map((c) => (
            <div key={c.id}>
              <div className="atlas-hint" style={{ margin: 0 }}>{c.desc}</div>
              {c.quote ? <div className="ev2">«{c.quote}»</div> : null}
            </div>
          ))}
        </div>
      ))}
      <p className="atlas-hint">Las flechas dicen «antes que». Dos hitos sin flecha entre sí van en paralelo: el Atlas no inventa cuál va primero. {timeline?.note}</p>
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
      ctx.strokeStyle = ARC_COLORS[a.color] || '#ece8dc'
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
 * Resonances of the work: a bar per chapter (height = words) under the vault, arcs between chapters that share a
 * card, coloured by category or by distance; height = structural distance. Canvas past 2.000 arcs.
 */
export function Resonances({ data, color, onColor, kinds, onKinds, origin, onOrigin }) {
  const height = 440
  const layout = useMemo(() => resonanceLayout(data?.chapters || [], data?.arcs || [], { width: W, height }), [data])
  const all = ['personaje', 'lugar', 'tema', 'simbolo', 'hito', 'idea', 'concepto', 'eco']
  return (
    <figure className="atlas-figure">
      <div className="atlas-actions" style={{ marginTop: 0 }}>
        <span className="atlas-eyebrow">Color</span>
        <div className="atlas-seg is-solid" role="group" aria-label="Color" style={{ margin: 0 }}>
          {[['categoria', 'Por categoría'], ['distancia', 'Por distancia']].map(([k, t]) => (
            <button key={k} type="button" aria-pressed={color === k} onClick={() => onColor?.(k)}>{t}</button>
          ))}
        </div>
        <span className="atlas-eyebrow">Origen</span>
        <div className="atlas-seg is-solid" role="group" aria-label="Origen" style={{ margin: 0 }}>
          {[['', 'Todo'], ['mine', 'Lo mío y confirmado'], ['generated_unconfirmed', 'Sin confirmar']].map(([k, t]) => (
            <button key={k || 'all'} type="button" aria-pressed={(origin || '') === k} onClick={() => onOrigin?.(k)}>{t}</button>
          ))}
        </div>
      </div>
      <div className="atlas-seg" role="group" aria-label="Categorías">
        {all.map((k) => (
          <button key={k} type="button" aria-pressed={!kinds.length || kinds.includes(k)} onClick={() => onKinds?.(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k])}>
            <i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: ARC_COLORS[k] || '#ece8dc', marginRight: 6 }} />
            {k === 'eco' ? 'eco' : kindLabel(k)}
          </button>
        ))}
      </div>
      {layout.arcs.length === 0 && data?.diagnostic && (
        <div className="atlas-diagnostic" role="status">
          <p style={{ margin: 0 }}>No hay arcos que dibujar: ninguna ficha vuelve en dos capítulos {data.diagnostic.minGap > 1 ? 'separados' : 'distintos'}.</p>
          <ul>
            <li>{data.diagnostic.chapters} capítulos · {data.diagnostic.entities} fichas · {data.diagnostic.mentioned} con menciones · {data.diagnostic.inSeveralChapters} en más de un capítulo</li>
            <li>Regla: un arco une dos apariciones sucesivas de una ficha separadas por {data.diagnostic.minGap} capítulo{data.diagnostic.minGap > 1 ? 's' : ''} o más{data.diagnostic.minGap === 1 ? ' (libro breve)' : ''}.</li>
          </ul>
          <p className="atlas-hint">Pulsa «Leer libro», o crea fichas de lo que vuelve en tu libro (un símbolo, un lugar, un personaje).</p>
        </div>
      )}
      <div className="atlas-reso" style={{ marginTop: 12 }}>
        {layout.arcs.length > CANVAS_FROM && <ArcsCanvas layout={layout} height={height} />}
        <svg viewBox={`0 0 ${W} ${height}`} className="atlas-drawing" role="img" aria-label={`Resonancias: ${layout.arcs.length} arcos`}>
          <defs>
            <linearGradient id="atlas-bar-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#e0b25a" stopOpacity=".85" />
              <stop offset="1" stopColor="#e0b25a" stopOpacity=".2" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((k) => (
            <line key={k} x1="0" x2={W} y1={layout.baseline * k} y2={layout.baseline * k} stroke="rgba(236,232,220,.05)" strokeDasharray="2 8" />
          ))}
          {layout.bars.map((b, i) => (
            <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} className="atlas-bar-ch">
              <title>{data.chapters[i]?.title}</title>
            </rect>
          ))}
          <line x1="0" x2={W} y1={layout.baseline} y2={layout.baseline} className="atlas-baseline" />
          {layout.arcs.length <= CANVAS_FROM && layout.arcs.map((a, i) => (
            <path key={i} d={a.path} className="atlas-arc" stroke={ARC_COLORS[a.color] || '#ece8dc'} strokeDasharray={a.kind === 'eco' ? '3 4' : undefined}>
              <title>{a.name}: {a.chapters} capítulos, {a.words} palabras{a.method === 'modelo' ? ' · modelo' : ''}</title>
            </path>
          ))}
        </svg>
      </div>
      <figcaption className="atlas-hint">Altura de cada barra = palabras del capítulo. Cada arco une dos apariciones sucesivas de una ficha; su altura es la distancia entre ellas.</figcaption>
    </figure>
  )
}
