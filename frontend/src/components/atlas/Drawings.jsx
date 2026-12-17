import { useEffect, useMemo, useRef, useState } from 'react'
import { typeLabel, wordLine } from '../../lib/atlas/families'
import { ARC_COLORS, dualTimelineLayout, forceLayout, personLanesLayout, resonanceLayout, visibleLabels } from '../../lib/atlas/geometry'
import { label, values } from '../../lib/atlas/vocab'
import { REL_COLOR, kindLabel } from './Cards'
import GeminiDraft, { ResonanceResult } from './GeminiDraft'
import { Method, OriginTag } from './Origin'
import { RelationForm, RelationRow, useAtlasConfig } from './Editing'
import AtlasSelect from './AtlasSelect'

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

export function Constellation({ graph, layer = 'todo', onOpen, onCreate, onAct, loadQuotes, bookId, cards = [] }) {
  const cfg = useAtlasConfig(bookId)
  const [relMsg, setRelMsg] = useState('')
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
  const [zoom, setZoom] = useState(1)
  const [selQuotes, setSelQuotes] = useState([])
  useEffect(() => {
    setSelQuotes([])
    if (sel && loadQuotes) loadQuotes(sel).then((q) => setSelQuotes(q || [])).catch(() => setSelQuotes([]))
  }, [sel, loadQuotes])
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]))
  const selEdges = sel ? edgesAll.filter((e) => e.source === sel || e.target === sel) : []
  const neighbours = new Set(selEdges.map((e) => (e.source === sel ? e.target : e.source)))
  const fontOf = (n) => Math.max(11, Math.min(17, size(n) * 0.5))
  const labelled = visibleLabels(nodes, pos, { sel, neighbours, fontOf, zoom })
  const c0 = sel && pos[sel]
  const g0 = c0 ? size(byId[sel]) * 1.6 : 0
  // the ring around the chosen node names its neighbours and ties, short; the sentences stay in the side panel (Bloque 5)
  const quotes = selEdges.map((e) => `${byId[e.source === sel ? e.target : e.source]?.name || ''} · ${e.type.replace('_', ' ')}`).join('   ·   ')
  const [showOmitted, setShowOmitted] = useState(false)
  const omitted = graph?.diagnostic?.omitted || []
  const npend = edgesAll.filter((e) => e.origin === 'generated_unconfirmed').length
  const focus = c0 || { x: CX, y: CY }
  const vw = GW / zoom
  const vh = GH / zoom
  const vx = Math.max(0, Math.min(GW - vw, focus.x - vw / 2))
  const vy = Math.max(0, Math.min(GH - vh, focus.y - vh / 2))
  if (!nodes.length) return <GraphDiagnostic d={graph?.diagnostic} />
  return (
    <figure className="atlas-figure">
      {npend > 0 && (
        <div className="atlas-sugg" style={{ marginTop: 0, marginBottom: 12 }}>
          <span><b>{npend} {npend === 1 ? 'relación generada' : 'relaciones generadas'}</b> desde tu texto {npend === 1 ? 'espera' : 'esperan'} confirmación. Se ven en violeta punteado y no son definitivas hasta que las aceptes.</span>
        </div>
      )}
      {omitted.length > 0 && (
        <div className="atlas-hint" style={{ marginTop: 0 }}>
          <button type="button" className="atlas-btn is-sm" aria-expanded={showOmitted} onClick={() => setShowOmitted((v) => !v)}>
            {omitted.length} {omitted.length === 1 ? 'candidato omitido' : 'candidatos omitidos'} por genéricos o frases largas · {showOmitted ? 'ocultar' : 'ver'}
          </button>
          {showOmitted && (
            <div className="atlas-diagnostic" role="status">
              <p style={{ margin: 0 }}>{graph.diagnostic.noiseRule}</p>
              <ul>{omitted.map((o) => <li key={o.id}>«{o.name}» · {o.reason}</li>)}</ul>
            </div>
          )}
        </div>
      )}
      <div className="atlas-cols is-side">
        <div>
          <div className="atlas-actions" style={{ marginTop: 0, marginBottom: 6 }}>
            <span className="atlas-eyebrow">Zoom</span>
            <div className="atlas-seg is-solid" role="group" aria-label="Zoom" style={{ margin: 0 }}>
              {[[1, '1×'], [1.6, '1,6×'], [2.5, '2,5×']].map(([z, t]) => (
                <button key={t} type="button" aria-pressed={zoom === z} onClick={() => setZoom(z)}>{t}</button>
              ))}
            </div>
            <span className="atlas-hint" style={{ margin: 0 }}>{labelled.size} de {nodes.length} nombres visibles{labelled.size < nodes.length ? ' · los demás, al tocar o acercar' : ''}</span>
          </div>
          <svg ref={svg} viewBox={`${vx} ${vy} ${vw} ${vh}`} className="atlas-drawing" role="img" aria-label="Grafo de relaciones entre personajes, acontecimientos, conceptos e ideas"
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
                  <title>{n.name}</title>
                  {labelled.has(n.id) && (
                    <text x={p.x} y={p.y + 5} style={{ fontSize: fontOf(n) / zoom }}>{n.name.length > 18 ? `${n.name.slice(0, 17)}…` : n.name}</text>
                  )}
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
              {selQuotes.length > 0 && (
                <>
                  <div className="atlas-sec">Citas de tu texto</div>
                  {selQuotes.slice(0, 3).map((q, i) => <blockquote key={i} className="atlas-quote is-small">«{q}»</blockquote>)}
                </>
              )}
              {selEdges.map((e) => (
                <div key={e.id}>
                  <RelationRow bookId={bookId} r={{ ...e, sourceId: e.source, targetId: e.target }} cfg={cfg}
                    from={byId[e.source]?.name || '?'} to={byId[e.target]?.name || '?'} onDone={setRelMsg} />
                  <div className="atlas-actions" style={{ marginTop: 2 }}>
                    <Method value={e.method || (e.origin === 'author_written' ? null : 'regla')} />
                    {e.origin === 'generated_unconfirmed' && (
                      <>
                        <button type="button" className="atlas-btn is-primary is-sm" onClick={() => onAct?.(e, 'accept')}>Aceptar</button>
                        <button type="button" className="atlas-btn is-sm" onClick={() => onAct?.(e, 'dismiss')}>Descartar</button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </>
          ) : (
            <>
              <h3 style={{ fontFamily: 'var(--display)', fontSize: 26, margin: 0, fontWeight: 500 }}>Toca un nodo</h3>
              <p className="atlas-hint">Cada relación se detecta en tu texto. Verás de dónde sale, el método y si falta tu confirmación. Las flechas indican causa. Arrastra de un nodo a otro para crear una relación tuya.</p>
            </>
          )}
        </aside>
      </div>
      {bookId && cards.length > 1 && (
        <details className="atlas-more">
          <summary>Nueva relación (origen, destino, tipo, dirección, signo y nota)</summary>
          <RelationForm bookId={bookId} cards={cards} cfg={cfg} onDone={setRelMsg} />
        </details>
      )}
      {relMsg && <p className="atlas-hint" role="status">{relMsg}</p>}
      {pending && (
        <form className="atlas-inbox-row" style={{ marginTop: 12 }} onSubmit={(e) => {
          e.preventDefault()
          onCreate?.({ sourceId: pending.source, targetId: pending.target, type: e.currentTarget.elements.namedItem('type').value })
          setPending(null)
        }}>
          <span className="atlas-hint">{byId[pending.source]?.name} → {byId[pending.target]?.name}</span>
          <AtlasSelect name="type" aria-label="Tipo de relación" defaultValue="afecto">
            {values('relation_type').map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
          </AtlasSelect>
          <button type="submit" className="atlas-btn is-primary">Crear relación</button>
          <button type="button" className="atlas-btn" onClick={() => setPending(null)}>Cancelar</button>
        </form>
      )}
    </figure>
  )
}

/** A new event, written by the author, straight onto the line. */
function NewEvent({ onNew }) {
  return (
    <form className="atlas-new-event" aria-label="Nuevo acontecimiento" onSubmit={(e) => {
      e.preventDefault()
      const form = e.currentTarget
      const name = form.elements.namedItem('titulo').value.trim()
      if (!name) return
      form.reset()
      onNew(name)
    }}>
      <input autoComplete="off" name="titulo" maxLength={200} placeholder="Lo que ocurre…" aria-label="Nuevo acontecimiento" />
      <button type="submit" className="atlas-btn is-primary">+ Añadir acontecimiento</button>
    </form>
  )
}

const REL_LABEL = { antes: 'antes', simultaneo: 'a la vez', durante: 'durante', solapa: 'se solapa con', incomparable: 'sin orden con' }

/**
 * The dual chronology: the telling above, the story below (Hasse layers, lanes for what is not ordered), lines
 * joining both positions of each milestone. Milestones are labelled cartouches whose border says their origin.
 * Contradictions in amber with their cycle explained; intentional loops as a ring. Dragging a milestone of the
 * story onto another proposes an order (the author picks the relation).
 */
export function DualTimeline({ timeline, names, origins = {}, onCreate, onMove, onOpen, onNew, storageKey }) {
  const count = timeline?.narrative?.length || 0
  const width = Math.max(W, count * 230)
  const lay = useMemo(() => dualTimelineLayout(timeline, { width, rowHeight: 90 }), [timeline, width])
  // where the author left each milestone of the story: the board is theirs to arrange
  const [saved, setSaved] = useState(() => {
    try {
      return (storageKey && JSON.parse(localStorage.getItem(storageKey))) || {}
    } catch {
      return {}
    }
  })
  const keepPlaces = (next) => {
    setSaved(next)
    try {
      if (storageKey) localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      /* the arrangement is a convenience of this browser */
    }
  }
  const low = Math.max(0, ...Object.entries(saved).filter(([id]) => lay.story[id]).map(([, p]) => p.y)) // new ones land below what is arranged
  const story = Object.fromEntries(Object.entries(lay.story).map(([id, p]) => [id, saved[id] || { x: p.x, y: low ? low + 80 + (p.y - 150) : p.y + 20 }]))
  const [mode, setMode] = useState('orden')
  const people = timeline?.lanes?.people || []
  const byPerson = useMemo(() => personLanesLayout(timeline, lay.story, { rowHeight: 70 }), [timeline, lay])
  const byLanes = mode === 'personaje' && people.length > 0
  const height = byLanes ? Math.max(lay.height, byPerson.height) : Math.max(520, lay.height + 160, ...Object.values(story).map((p) => p.y + 60))
  const told = timeline?.narrative || []
  const fit = Math.max(6, Math.floor((width - 80) / Math.max(1, told.length) / 7.4))
  const [drag, setDrag] = useState(null)
  const [pending, setPending] = useState(null)
  const svg = useRef(null)
  const toLocal = (e) => {
    const r = svg.current?.getBoundingClientRect()
    if (!r?.width) return { x: e.clientX || 0, y: e.clientY || 0 }
    return { x: ((e.clientX - r.left) / r.width) * width, y: ((e.clientY - r.top) / r.height) * height }
  }
  const grab = (e, id, axis) => {
    e.target.releasePointerCapture?.(e.pointerId) // on touch, so that the drop reaches whatever is under the finger
    const p = toLocal(e)
    setDrag({ id: Number(id), axis, x0: p.x, y0: p.y, x: p.x, y: p.y, moved: false })
  }
  /** A click opens the card; a drop on another milestone asks for the precise relation; a drop between two moves it. */
  const drop = (e, over) => {
    if (!drag) return
    setDrag(null)
    if (over === drag.id && !drag.moved) return onOpen?.(drag.id)
    if (over != null && over !== drag.id) {
      if (drag.axis === 'historia') return setPending({ a: drag.id, b: over })
    }
    if (!drag.moved) return
    const at = drag.axis === 'relato' ? lay.told : story
    const end = toLocal(e)
    if (drag.axis === 'historia' && !byLanes) keepPlaces({ ...story, [drag.id]: { x: Math.min(width - 90, Math.max(90, end.x)), y: Math.min(height - 30, Math.max(150, end.y)) } })
    const rest = Object.entries(at).map(([id, p]) => ({ id: Number(id), x: p.x })).filter((n) => n.id !== drag.id).sort((a, b) => a.x - b.x)
    const x = end.x
    const k = rest.filter((n) => n.x <= x).length
    const own = at[drag.id]?.x
    if (k === rest.filter((n) => n.x <= own).length) return
    onMove?.(drag.axis, drag.id, { prev: rest[k - 1]?.id ?? null, next: rest[k]?.id ?? null, sequence: [...rest.slice(0, k).map((n) => n.id), drag.id, ...rest.slice(k).map((n) => n.id)] })
  }
  const lifted = (id, p, axis) => (drag?.moved && drag.axis === axis && drag.id === Number(id) ? { x: drag.x, y: drag.y } : p)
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
    const w = Math.max(110, Math.min(200, t.length * 8.6 + 30))
    return (
      <g>
        <rect x={p.x - w / 2} y={p.y - 24} width={w} height="48" rx="6" fill="rgba(6,6,11,.92)" stroke={stroke} strokeDasharray={o === 'generated_unconfirmed' ? '3 3' : undefined} />
        <circle cx={p.x - w / 2 + 9} cy={p.y} r="3" className={`atlas-star ${cls}`} fill={stroke} />
        <text x={p.x + 4} y={p.y + 4} textAnchor="middle" style={{ fontFamily: 'var(--display)', fontSize: 16, fill: 'var(--text)' }}>{t.length > 21 ? `${t.slice(0, 20)}…` : t}</text>
      </g>
    )
  }
  if (!told.length) {
    const d = timeline?.diagnostic
    return (
      <div className="atlas-diagnostic" role="status">
        <p style={{ margin: 0 }}>Aún no hay hitos que ordenar.</p>
        {d && (
          <ul>
            <li>{d.chapters} capítulo{d.chapters === 1 ? '' : 's'} de prosa leído{d.chapters === 1 ? '' : 's'} · {d.marks} marca{d.marks === 1 ? '' : 's'} de tiempo encontrada{d.marks === 1 ? '' : 's'} · {d.milestones} hito{d.milestones === 1 ? '' : 's'} · {d.stored} orden{d.stored === 1 ? '' : 'es'} guardado{d.stored === 1 ? '' : 's'}</li>
            <li>Regla: cada {d.rule} es un hito propuesto (hasta {d.maxPerChapter} por capítulo).</li>
          </ul>
        )}
        <p className="atlas-hint">Pulsa «Leer libro» o crea tu primer acontecimiento.</p>
        {onNew && <NewEvent onNew={onNew} />}
      </div>
    )
  }
  const storyCart = (id, at, key) => {
    const p = lifted(id, at, 'historia')
    return (
      <g key={key} style={drag?.moved && drag.id === Number(id) ? { pointerEvents: "none" } : undefined} className="atlas-node atlas-slide" tabIndex={0} role="button" aria-label={name(id)}
        onPointerDown={(e) => grab(e, id, 'historia')}
        onPointerUp={(e) => { e.stopPropagation(); drop(e, Number(id)) }}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen?.(Number(id)))}>
        {inLoop.has(Number(id)) && <ellipse cx={p.x} cy={p.y} rx={86} ry={24} className="atlas-loop" />}
        {cart(id, p, inConflict.has(Number(id)) ? 'is-conflict' : 'is-c')}
      </g>
    )
  }
  return (
    <figure className="atlas-figure">
      {people.length > 0 && (
        <div className="atlas-actions" style={{ marginTop: 0 }}>
          <span className="atlas-eyebrow">Carriles</span>
          <div className="atlas-seg is-solid" role="group" aria-label="Carriles" style={{ margin: 0 }}>
            {[['orden', 'Por orden'], ['personaje', 'Por personaje']].map(([k, t]) => (
              <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}>{t}</button>
            ))}
          </div>
        </div>
      )}
      {onNew && <NewEvent onNew={onNew} />}
      <p className="atlas-hint" style={{ marginTop: 0 }}>Mueve cada acontecimiento a donde quieras: de izquierda a derecha es el orden del tiempo. Tócalo para abrir su ficha. Suéltalo encima de otro para unirlos.</p>
      {Object.keys(saved).length > 0 && <button type="button" className="atlas-btn is-sm" onClick={() => keepPlaces({})}>Acomodar solo</button>}
      <div className="atlas-timeline-scroll">
      <svg ref={svg} viewBox={`0 0 ${width} ${height}`} style={{ minWidth: Math.max(640, count * 200) }} className="atlas-drawing" role="img" aria-label={`Cronología: relato arriba, historia abajo${byLanes ? ', un carril por personaje' : ''}`}
        onPointerMove={(e) => {
          if (!drag) return
          const p = toLocal(e)
          setDrag({ ...drag, x: p.x, y: p.y, moved: drag.moved || Math.hypot(p.x - drag.x0, p.y - drag.y0) > 6 })
        }}
        onPointerUp={(e) => drop(e, null)} onPointerLeave={() => setDrag(null)}>
        <defs>
          <marker id="atlas-arrow-t" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="#ece8dc" /></marker>
        </defs>
        <ellipse cx={width / 2} cy={height / 2 + 20} rx={width * 0.42} ry={height * 0.42} fill="none" stroke="rgba(236,232,220,.08)" />
        <ellipse cx={width / 2} cy={height / 2 + 20} rx={width * 0.27} ry={height * 0.25} fill="none" stroke="rgba(236,232,220,.06)" strokeDasharray="2 6" />
        <text x="14" y="20" className="atlas-axis">RELATO · ORDEN EN EL LIBRO</text>
        <text x="14" y="110" className="atlas-axis">HISTORIA · ORDEN EN EL TIEMPO</text>
        <line x1="30" x2={width - 30} y1={45} y2={45} className="atlas-baseline" />
        {!byLanes && Object.entries(lay.told).map(([id, p]) => story[id] && <line key={`j${id}`} x1={p.x} y1={p.y} x2={lifted(id, story[id], 'historia').x} y2={lifted(id, story[id], 'historia').y} className="atlas-join" />)}
        {!byLanes && (timeline?.story?.hasse || []).map(([a, b]) => {
          if (!story[a] || !story[b]) return null
          const from = lifted(a, story[a], 'historia')
          const to = lifted(b, story[b], 'historia')
          // out of the side that faces the other one, or top/bottom when they are stacked
          const stacked = Math.abs(to.x - from.x) < 190
          const s = stacked ? Math.sign(to.y - from.y) || 1 : Math.sign(to.x - from.x) || 1
          return (
            <line key={`${a}-${b}`} x1={from.x + (stacked ? 0 : s * 90)} y1={from.y + (stacked ? s * 24 : 0)} x2={to.x - (stacked ? 0 : s * 94)} y2={to.y - (stacked ? s * 28 : 0)} stroke="rgba(236,232,220,.6)" strokeWidth="1.4" markerEnd="url(#atlas-arrow-t)" />
          )
        })}
        {told.map((m, i) => {
          if (!lay.told[m.id]) return null
          const p = lifted(m.id, lay.told[m.id], 'relato')
          const t = name(m.id)
          return (
            <g key={`t${m.id}`} style={drag?.moved && drag.id === Number(m.id) ? { pointerEvents: "none" } : undefined} className="atlas-node atlas-slide" tabIndex={0} role="button" aria-label={`En el relato: ${t}`}
              onPointerDown={(e) => grab(e, m.id, 'relato')}
              onPointerUp={(e) => { e.stopPropagation(); drop(e, Number(m.id)) }}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen?.(m.id))}>
              <circle cx={p.x} cy={p.y} r={16} fill="transparent" />
              <circle cx={p.x} cy={p.y} r={4} fill="#e0b25a" />
              <text x={p.x} y={p.y + 18} textAnchor="middle" className="atlas-axis">{i + 1}</text>
              <text x={p.x} y={p.y - 10} className="atlas-star-label"><title>{t}{m.evidence?.chapter ? ` · ${m.evidence.chapter}` : ''}</title>{t.length > fit ? `${t.slice(0, fit - 1)}…` : t}</text>
            </g>
          )
        })}
        {byLanes ? (
          <>
            {byPerson.rows.map((r) => (
              <g key={`row${r.id}`}>
                <line x1="30" x2={width - 30} y1={r.y} y2={r.y} stroke="rgba(236,232,220,.12)" strokeDasharray="2 6" />
                <text x="14" y={r.y - 18} className="atlas-axis">{r.name.toUpperCase()}</text>
              </g>
            ))}
            {byPerson.nodes.map((n) => storyCart(n.id, n, `p${n.key}`))}
          </>
        ) : (
          Object.entries(story).map(([id, p]) => storyCart(id, p, `s${id}`))
        )}
      </svg>
      </div>
      {pending && (
        <form className="atlas-inbox-row" style={{ marginTop: 12 }} onSubmit={(e) => {
          e.preventDefault()
          onCreate?.({ aId: pending.a, bId: pending.b, rel: e.currentTarget.elements.namedItem('rel').value })
          setPending(null)
        }}>
          <span className="atlas-hint">{name(pending.a)} …</span>
          <AtlasSelect name="rel" aria-label="Relación temporal" defaultValue="antes">
            {values('order_rel').map((r) => <option key={r} value={r}>{REL_LABEL[r] || r}</option>)}
          </AtlasSelect>
          <span className="atlas-hint">… {name(pending.b)}</span>
          <button type="submit" className="atlas-btn is-primary">Fijar</button>
          <button type="button" className="atlas-btn" onClick={() => setPending(null)}>Cancelar</button>
        </form>
      )}
      {(timeline?.contradictions || []).length > 0 && (
      <details className="atlas-more atlas-quiet">
        <summary>{timeline.contradictions.length} {timeline.contradictions.length === 1 ? 'cosa' : 'cosas'} por revisar</summary>
      {timeline.contradictions.map((k, i) => (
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
      </details>
      )}
      <details className="atlas-more atlas-quiet">
        <summary>Cómo leer la línea</summary>
        <p className="atlas-hint">Arriba, el relato: los hitos numerados en el orden en que el libro los cuenta. Abajo, la historia: las flechas dicen «antes que»; dos hitos sin flecha entre sí van en paralelo y el Atlas no inventa cuál va primero. {timeline?.note}</p>
      </details>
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
 * Resonances of the work: a bar per chapter (height = its words, number under it) under the vault, arcs between
 * chapters that share a card, coloured by category or by distance; height = distance in chapters. A chapter or an arc
 * can be touched: the panel under the drawing says what it is and what it measures. Canvas past 2.000 arcs.
 */
export function ResonanceFilters({ color, onColor, kinds, onKinds, origin, onOrigin }) {
  const all = ['personaje', 'lugar', 'tema', 'simbolo', 'hito', 'idea', 'concepto', 'familia', 'eco']
  return (
    <>
      <div className="atlas-cajon-group">
        <span className="atlas-eyebrow">Color de los arcos</span>
        <div className="atlas-seg is-solid" role="group" aria-label="Color de los arcos">
          {[['categoria', 'Por categoría'], ['distancia', 'Por distancia']].map(([k, t]) => (
            <button key={k} type="button" aria-pressed={color === k} onClick={() => onColor?.(k)}>{t}</button>
          ))}
        </div>
      </div>
      <div className="atlas-cajon-group">
        <span className="atlas-eyebrow">Qué fichas</span>
        <div className="atlas-seg is-solid" role="group" aria-label="Qué fichas">
          {[['', 'Todas'], ['mine', 'Lo mío y confirmado'], ['generated_unconfirmed', 'Sin confirmar']].map(([k, t]) => (
            <button key={k || 'all'} type="button" aria-pressed={(origin || '') === k} onClick={() => onOrigin?.(k)}>{t}</button>
          ))}
        </div>
      </div>
      <div className="atlas-cajon-group">
        <span className="atlas-eyebrow">Mostrar solo</span>
        <div className="atlas-seg" role="group" aria-label="Mostrar solo estas categorías">
          <button type="button" aria-pressed={!kinds.length} onClick={() => onKinds?.([])}>Todas</button>
          {all.map((k) => (
            <button key={k} type="button" aria-pressed={kinds.includes(k)} onClick={() => onKinds?.(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k])}>
              <i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: ARC_COLORS[k] || '#ece8dc', marginRight: 6 }} />
              {k === 'eco' ? 'eco' : k === 'familia' ? 'familia' : kindLabel(k)}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

export function Resonances({ data, color, pick, onPick }) {
  const height = 440
  const layout = useMemo(() => resonanceLayout(data?.chapters || [], data?.arcs || [], { width: W, height }), [data])
  const chapters = data?.chapters || []
  const every = Math.max(1, Math.ceil(chapters.length / 40))
  const isArc = (a) => pick?.arc && pick.arc.entity === a.entity && pick.arc.familyKey === a.familyKey && pick.arc.from === a.from && pick.arc.to === a.to && pick.arc.kind === a.kind
  const maxWords = data?.legend?.maxWords ?? Math.max(0, ...chapters.map((c) => c.words || 0))
  return (
    <figure className="atlas-figure">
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
        <svg viewBox={`0 0 ${W} ${height + 26}`} className="atlas-drawing" role="img" aria-label={`Resonancias: ${chapters.length} capítulos y ${layout.arcs.length} arcos`}>
          <defs>
            <linearGradient id="atlas-bar-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#e0b25a" stopOpacity=".85" />
              <stop offset="1" stopColor="#e0b25a" stopOpacity=".2" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75].map((k) => (
            <line key={k} x1="0" x2={W} y1={layout.baseline * k} y2={layout.baseline * k} stroke="rgba(236,232,220,.05)" strokeDasharray="2 8" />
          ))}
          {layout.bars.map((b, i) => {
            const ch = chapters[i] || {}
            const on = pick?.chapter === i
            return (
              <g key={i} className="atlas-bar-g" role="button" tabIndex={0} aria-label={`Capítulo ${i + 1}: ${ch.title || 'sin título'}, ${ch.words} palabras`}
                onClick={() => onPick?.({ chapter: i })} onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && onPick?.({ chapter: i })}>
                <rect x={b.x} y={b.y} width={b.w} height={b.h} className={`atlas-bar-ch${on ? ' is-on' : ''}`}>
                  <title>Capítulo {i + 1} · {ch.title} · {ch.words} palabras · {ch.cards ?? 0} fichas · {ch.arcs ?? 0} arcos</title>
                </rect>
                {(i % every === 0 || on) && (
                  <text x={b.x + b.w / 2} y={b.y + b.h + 14} textAnchor="middle" className="atlas-axis" style={on ? { fill: 'var(--amber)' } : undefined}>{i + 1}</text>
                )}
              </g>
            )
          })}
          <line x1="0" x2={W} y1={layout.baseline} y2={layout.baseline} className="atlas-baseline" />
          <text x={W - 6} y={14} textAnchor="end" className="atlas-axis">BARRAS: PALABRAS ↓ · máx. {maxWords}</text>
          {layout.arcs.length <= CANVAS_FROM && layout.arcs.map((a, i) => (
            <g key={i}>
              <path d={a.path} className={`atlas-arc${isArc(a) ? ' is-on' : ''}`} stroke={ARC_COLORS[a.color] || '#ece8dc'} strokeDasharray={a.kind === 'eco' ? '3 4' : a.kind === 'familia' ? '6 3' : undefined} />
              <path d={a.path} className="atlas-arc-hit" role="button" tabIndex={-1} aria-label={`${a.name}: capítulo ${a.from + 1} a ${a.to + 1}`}
                onClick={() => onPick?.({ arc: a })}>
                <title>{a.name}: cap. {a.from + 1} → cap. {a.to + 1} · {a.chapters} capítulos · {a.words} palabras{a.method === 'modelo' ? ' · modelo' : ''}</title>
              </path>
            </g>
          ))}
        </svg>
      </div>
      <figcaption className="atlas-reso-legend">
        <span><i className="is-bar" />Barra: un capítulo, por orden de lectura (número debajo); su largo son sus palabras{maxWords ? ` (la más larga, ${maxWords})` : ''}.</span>
        <span><i className="is-arc" />Arco: una ficha que aparece en dos capítulos {data?.legend?.minGap > 1 ? 'separados' : ''} y en ninguno entre ellos; su altura es la distancia en capítulos.</span>
        <span>Toca una barra o un arco para ver qué mide y las citas.{layout.arcs.length > CANVAS_FROM ? ' Con más de 2.000 arcos el dibujo es una imagen: usa la lista.' : ''}</span>
      </figcaption>
    </figure>
  )
}

/** The continuous panel of Resonancias: a chapter (what it holds) or an arc (its rule, its numbers and the quotes). */
export function ResonancePanel({ data, pick, detail, onClose, onOpen, onGemini }) {
  if (!pick) return null
  const chapters = data?.chapters || []
  if (pick.chapter != null) {
    const ch = chapters[pick.chapter]
    if (!ch) return null
    const arcs = (data.arcs || []).filter((a) => a.from === pick.chapter || a.to === pick.chapter)
    return (
      <aside className="atlas-sheet atlas-reso-panel" aria-label={`Capítulo ${pick.chapter + 1}`} aria-live="polite">
        <PanelHead title={`Capítulo ${pick.chapter + 1} · ${ch.title || 'sin título'}`} onClose={onClose} />
        <dl className="atlas-dl">
          <dt>Palabras</dt><dd>{ch.words}</dd>
          <dt>Fichas presentes</dt><dd>{ch.cards ?? 0}</dd>
          <dt>Arcos que nacen o llegan</dt><dd>{arcs.length}</dd>
        </dl>
        <ul className="atlas-tl-list">
          {arcs.slice(0, 12).map((a, i) => (
            <li key={i} className="atlas-rel">
              <span className="atlas-dot" style={{ background: ARC_COLORS[a.color] || '#ece8dc' }} />
              {a.name}: {a.from === pick.chapter ? `vuelve en el capítulo ${a.to + 1}` : `venía del capítulo ${a.from + 1}`}
            </li>
          ))}
        </ul>
      </aside>
    )
  }
  const a = pick.arc
  if (a.kind === 'eco') {
    return (
      <aside className="atlas-sheet atlas-reso-panel" aria-label="Eco" aria-live="polite">
        <PanelHead title={`Eco · capítulo ${a.from + 1} → ${a.to + 1}`} onClose={onClose} />
        <p className="atlas-hint"><Method value="modelo" /> Un eco que el modelo local encontró entre dos pasajes. Su detalle está en Hallazgos.</p>
      </aside>
    )
  }
  if (a.kind === 'familia') return <FamilyArcPanel a={a} data={data} bookId={data?.bookId} onClose={onClose} />
  return (
    <aside className="atlas-sheet atlas-reso-panel" aria-label={`Arco de ${a.name}`} aria-live="polite">
      <PanelHead title={`${a.name} · capítulo ${a.from + 1} → ${a.to + 1}`} onClose={onClose} />
      {!detail && <p className="atlas-hint">Leyendo el arco…</p>}
      {detail?.error && <p className="atlas-hint">{detail.error}</p>}
      {detail && !detail.error && (
        <>
          <div className="atlas-actions" style={{ marginTop: 0 }}>
            <OriginTag row={detail.entity} />
            <Method value={detail.method} />
            <span className="atlas-method">{kindLabel(detail.entity.kind)}</span>
            <button type="button" className="atlas-btn is-sm" onClick={() => onOpen?.(detail.entity.id)}>Abrir la ficha</button>
          </div>
          <dl className="atlas-dl">
            <dt>Une</dt><dd>cap. {detail.from.number} «{detail.from.title}» y cap. {detail.to.number} «{detail.to.title}»</dd>
            <dt>Distancia</dt><dd>{detail.chapters} capítulo{detail.chapters === 1 ? '' : 's'} · {detail.wordsBetween} palabras entre medias</dd>
            <dt>Intensidad</dt><dd>{detail.intensity} (la menor de {detail.from.count} y {detail.to.count} apariciones)</dd>
            <dt>Umbral</dt><dd>{detail.minGap} capítulo{detail.minGap === 1 ? '' : 's'} o más entre apariciones sucesivas</dd>
          </dl>
          <p className="atlas-proposal-why">Criterio: {detail.criterion}</p>
          <div className="atlas-cols is-two">
            {[detail.from, detail.to].map((side) => (
              <div key={side.index}>
                <div className="atlas-sec">Capítulo {side.number} · {side.title}</div>
                {side.quotes.map((q, i) => <blockquote key={i} className="atlas-quote is-small">«{q.quote}»</blockquote>)}
              </div>
            ))}
          </div>
          {detail.alsoShared?.length > 0 && (
            <p className="atlas-hint">También están en los dos capítulos: {detail.alsoShared.map((x) => x.name).join(', ')}.</p>
          )}
          <div className="atlas-sec">Qué une los dos tramos</div>
          {(detail.logic || []).length === 0 ? (
            <p className="atlas-hint">Ninguna condición lógica une estos dos tramos además de la vuelta de la ficha.</p>
          ) : (
            <ul className="atlas-tl-list" aria-label="Condiciones lógicas del arco">
              {detail.logic.map((l, i) => (
                <li key={i}>
                  <div className="atlas-tl-row"><Method value={detail.logicMethod || 'regla'} /><b style={{ fontSize: '1rem' }}>{l.rule}</b></div>
                  <p className="atlas-proposal-why">{l.detail}</p>
                  {l.quotes.filter(Boolean).map((q, k) => <blockquote key={k} className="atlas-quote is-small">«{q}»</blockquote>)}
                </li>
              ))}
            </ul>
          )}
          {detail.intervene && (detail.intervene.both.length + detail.intervene.from.length + detail.intervene.to.length > 0) && (
            <p className="atlas-hint">
              En la misma escena:{detail.intervene.both.length ? ` en los dos tramos, ${detail.intervene.both.map((x) => x.name).join(', ')}.` : ''}
              {detail.intervene.from.length ? ` Solo en el capítulo ${detail.from.number}, ${detail.intervene.from.map((x) => x.name).join(', ')}.` : ''}
              {detail.intervene.to.length ? ` Solo en el capítulo ${detail.to.number}, ${detail.intervene.to.map((x) => x.name).join(', ')}.` : ''}
            </p>
          )}
          {detail.logicNote && <p className="atlas-proposal-rule">{detail.logicNote}</p>}
          {onGemini && <GeminiDraft key={`${a.entity}-${a.from}-${a.to}`} label="Leer el eco con Gemini" run={(o) => onGemini(a, o)} renderResult={ResonanceResult} />}
        </>
      )}
    </aside>
  )
}

function PanelHead({ title, onClose }) {
  return (
    <div className="atlas-actions" style={{ marginTop: 0 }}>
      <h3 className="atlas-name" style={{ margin: 0, fontSize: '1.5rem' }}>{title}</h3>
      <button type="button" className="atlas-btn is-sm" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Cerrar el panel">×</button>
    </div>
  )
}

/**
 * Resonancias · an arc of a semantic family: the family comes back after chapters without it. It says which words appeared (each as
 * the passage has it, with its type) and quotes the exact passage at both ends. Local rules, unconfirmed: nothing is stored.
 */
function FamilyArcPanel({ a, data, onClose }) {
  const chapters = data?.chapters || []
  const side = (q, i) => q && (
    <blockquote className="atlas-quote is-small">«{q.cita}»
      <small>cap. {i + 1} «{chapters[i]?.title}» · {wordLine(q)}</small>
    </blockquote>
  )
  return (
    <aside className="atlas-sheet atlas-reso-panel" aria-label={`Arco de la familia ${a.name}`} aria-live="polite">
      <PanelHead title={`Familia «${a.name}» · capítulo ${a.from + 1} → ${a.to + 1}`} onClose={onClose} />
      <div className="atlas-actions" style={{ marginTop: 0 }}>
        <Method value={a.method} />
        <span className="atlas-method">Generado · sin confirmar</span>
        <span className="atlas-method">familia semántica</span>
      </div>
      <p className="atlas-proposal-rule">La familia aparece en el capítulo {a.from + 1} y vuelve en el {a.to + 1}, a {a.chapters} capítulo{a.chapters === 1 ? '' : 's'} y {a.words} palabras de distancia; su intensidad es la menor de las dos cuentas ({a.intensity}).</p>
      {(a.terms || []).length > 0 && <p className="atlas-hint">Palabras de la familia: {a.terms.map((t) => `«${t.termino_texto}» (${typeLabel(t.tipo_coincidencia)}, ${t.count})`).join(', ')}.</p>}
      {side(a.fromQuote, a.from)}
      {side(a.toQuote, a.to)}
    </aside>
  )
}
