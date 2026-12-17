import Expandable from './Expandable'
import { useCallback, useEffect, useState, useRef } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { EntityList } from './Cards'
import { Constellation, DualTimeline, ResonancePanel, Resonances, ResonanceFilters } from './Drawings'
import TimelineEditor from './TimelineEditor'
import LivingCanvas from './LivingCanvas'
import { GroupSelect, inGroup } from './Analysis'
import { useAtlasConfig } from './Editing'
import { OriginTag, inLayer } from './Origin'
import { InDrawer } from './FilterDrawer'
import Board from './Board'

const PHONE = '(max-width: 640px)'

function usePhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE).matches)
  useEffect(() => {
    const m = window.matchMedia?.(PHONE)
    if (!m) return
    const on = () => setPhone(m.matches)
    m.addEventListener?.('change', on)
    return () => m.removeEventListener?.('change', on)
  }, [])
  return phone
}

/**
 * The graphic views of the Atlas (Fase 8). On a phone (≤ 640 px) each one is its list equivalent, with
 * a button to see the drawing anyway.
 */
/** A slide on the timeline: in the telling, a new pinned place; in the story, the orders of that milestone that the new
 *  place contradicts go away (they are in the history, undoable) and its new neighbours are fixed by the author. */
export async function moveMilestone(bookId, data, axis, id, { prev, next, sequence }) {
  if (axis === 'relato') return atlasApi.place(bookId, id, next != null ? { axis, where: 'antes', ref: next } : { axis, where: 'despues', ref: prev })
  const rank = new Map(sequence.map((x, i) => [x, i]))
  for (const c of data?.constraints || []) {
    if (!c.orderId || (c.a !== id && c.b !== id) || !rank.has(c.a) || !rank.has(c.b)) continue
    if (c.rel !== 'antes' || rank.get(c.a) > rank.get(c.b)) await atlasApi.deleteOrder(bookId, c.orderId)
  }
  if (prev != null) await atlasApi.place(bookId, id, { axis, where: 'despues', ref: prev })
  if (next != null) await atlasApi.place(bookId, id, { axis, where: 'antes', ref: next })
}

export default function Views({ vista, bookId, entities, layer = 'todo', onOpen, onChanged }) {
  const phone = usePhone()
  const [drawing, setDrawing] = useState(false)
  const [data, setData] = useState(null)
  const [color, setColor] = useState('categoria')
  const [kinds, setKinds] = useState([])
  const [origin, setOrigin] = useState('')
  const [pick, setPick] = useState(null)
  const cfg = useAtlasConfig(bookId)
  const [group, setGroup] = useState('')
  const rev = useAtlasRevision(bookId) // { arc } | { chapter }
  const [detail, setDetail] = useState(null)
  const choose = (p) => {
    setPick(p)
    setDetail(null)
    if (p?.arc?.entity) {
      atlasApi.resonanceArc(bookId, p.arc.entity, p.arc.from, p.arc.to).then(setDetail).catch((err) => setDetail({ error: err?.message || 'No se pudo leer el arco.' }))
    }
  }
  const quotesOf = useCallback((id) => atlasApi.quotes(bookId, id).then((d) => (d?.quotes || []).map((q) => q.quote)), [bookId])
  const onScreen = useRef('')
  const load = useCallback(() => {
    // only another view starts empty: a refresh after a change keeps the drawing, its zoom and its scroll in place
    if (onScreen.current !== `${vista}:${bookId}`) setData(null)
    onScreen.current = `${vista}:${bookId}`
    const req = vista === 'constelacion' ? atlasApi.graph(bookId) : vista === 'cronologia' ? atlasApi.timeline(bookId)
      : atlasApi.resonances(bookId, { color, kinds: kinds.join(','), origin: origin || undefined })
    req.then(setData).catch(() => setData({}))
  }, [vista, bookId, color, kinds, origin, rev])
  useEffect(() => {
    load()
  }, [load])
  // the filters stay in the drawer while the view reloads and when a phone shows the list instead of the drawing
  const filters = vista === 'resonancias' && (
    <InDrawer>
      <ResonanceFilters color={color} onColor={setColor} kinds={kinds} onKinds={setKinds} origin={origin} onOrigin={setOrigin} />
    </InDrawer>
  )
  if (!data) return <>{filters}<p className="atlas-hint">Calculando…</p></>
  const byId = Object.fromEntries(entities.map((e) => [e.id, e]))
  const names = Object.fromEntries(entities.map((e) => [e.id, e.name]))
  const asList = phone && !drawing
  const toggle = phone && (
    <button type="button" className="atlas-btn" onClick={() => setDrawing((d) => !d)}>{drawing ? 'Ver como lista' : 'Ver el dibujo'}</button>
  )
  if (vista === 'constelacion') {
    if (asList) {
      return (
        <section>
          {toggle}
          <Board title="Relaciones">
          <ul className="atlas-notes-grid is-wide atlas-list atlas-sheet" aria-label="Relaciones">
            {(data.edges || []).filter((r) => inLayer(r, layer)).map((r) => (
              <li key={r.id} className="atlas-rel">
                {byId[r.source]?.name} <span className="atlas-method">{r.type}</span> {byId[r.target]?.name} <OriginTag row={r} />
              </li>
            ))}
          </ul>
          </Board>
        </section>
      )
    }
    return (
      <section>
        {toggle}
        <InDrawer><GroupSelect cfg={cfg} value={group} onChange={setGroup} /></InDrawer>
        <Expandable label="Lienzo de la obra"><LivingCanvas bookId={bookId} cards={entities.filter((e) => !group || inGroup(cfg, group, e.id))} layer={layer} onOpen={onOpen} onChanged={load} /></Expandable>
        <details className="atlas-more atlas-quiet">
          <summary>Ver la constelación y sus medidas</summary>
          <Expandable label="Red de vínculos"><Constellation graph={group ? { ...data, nodes: (data.nodes || []).filter((n) => inGroup(cfg, group, n.id)), edges: (data.edges || []).filter((x) => inGroup(cfg, group, x.source) && inGroup(cfg, group, x.target)) } : data} layer={layer} bookId={bookId} cards={entities} onOpen={(n) => byId[n.id] && onOpen?.(byId[n.id])} loadQuotes={quotesOf}
          onCreate={async (body) => { await atlasApi.createRelation(bookId, body); load() }}
          onAct={async (rel, action) => { await atlasApi.act(bookId, 'relations', rel.id, action); load() }} /></Expandable>
        </details>
      </section>
    )
  }
  if (vista === 'cronologia') {
    const editor = <TimelineEditor bookId={bookId} timeline={data} entities={entities} onChanged={() => { load(); onChanged?.() }} />
    if (asList) {
      return (
        <section>
          {toggle}
          {editor}
        </section>
      )
    }
    return (
      <section>
        {toggle}
        <Expandable label="Cronología"><DualTimeline timeline={data} names={names} origins={Object.fromEntries(entities.map((e) => [e.id, e.origin]))} onCreate={async (body) => { await atlasApi.createOrder(bookId, body); load() }}
          storageKey={`atlas-timeline-${bookId}`}
          onNew={async (name) => { await atlasApi.createEntity(bookId, { name, kind: 'hito' }); load(); onChanged?.() }}
          onOpen={(id) => byId[id] && onOpen?.(byId[id])}
          onMove={async (axis, id, to) => {
            try {
              await moveMilestone(bookId, data, axis, id, to)
            } finally {
              load()
              onChanged?.()
            }
          }} /></Expandable>
        <details className="atlas-more atlas-quiet">
          <summary>Editar como lista (fechas, días, confirmar y borrar)</summary>
          {editor}
        </details>
      </section>
    )
  }
  const panel = <ResonancePanel data={data} pick={pick} detail={detail} onClose={() => choose(null)} onOpen={(id) => byId[id] && onOpen?.(byId[id])}
    onGemini={(a, o) => atlasApi.geminiArc(bookId, a.entity, a.from, a.to, o)} />
  if (asList) {
    return (
      <section>
        {filters}
        {toggle}
        {panel}
        <Board title="Resonancias">
        <ul className="atlas-notes-grid is-wide atlas-list" aria-label="Resonancias">
          {(data.arcs || []).map((a, i) => (
            <li key={i}>
              <button type="button" className="atlas-row" onClick={() => choose({ arc: a })}>
                <span className="atlas-row-name" style={{ fontSize: '1.1rem' }}>{a.name}</span>
                <span className="atlas-row-meta">cap. {a.from + 1} «{data.chapters[a.from]?.title}» → cap. {a.to + 1} «{data.chapters[a.to]?.title}» · {a.chapters} capítulo{a.chapters === 1 ? '' : 's'} de distancia · {a.words} palabras entre medias</span>
              </button>
            </li>
          ))}
        </ul>
        </Board>
      </section>
    )
  }
  return (
    <section>
      {filters}
      {toggle}
      <Expandable label="Arcos de capítulos"><Resonances data={data} color={color} pick={pick} onPick={choose} /></Expandable>
      {panel}
    </section>
  )
}
