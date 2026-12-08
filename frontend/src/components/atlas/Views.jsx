import { useCallback, useEffect, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { EntityList } from './Cards'
import { Constellation, DualTimeline, Resonances } from './Drawings'
import { OriginTag, inLayer } from './Origin'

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
export default function Views({ vista, bookId, entities, layer = 'todo', onOpen }) {
  const phone = usePhone()
  const [drawing, setDrawing] = useState(false)
  const [data, setData] = useState(null)
  const [color, setColor] = useState('categoria')
  const [kinds, setKinds] = useState([])
  const [origin, setOrigin] = useState('')
  const load = useCallback(() => {
    setData(null)
    const req = vista === 'constelacion' ? atlasApi.graph(bookId) : vista === 'cronologia' ? atlasApi.timeline(bookId)
      : atlasApi.resonances(bookId, { color, kinds: kinds.join(','), origin: origin || undefined })
    req.then(setData).catch(() => setData({}))
  }, [vista, bookId, color, kinds, origin])
  useEffect(() => {
    load()
  }, [load])
  if (!data) return <p className="atlas-hint">Calculando…</p>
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
          <ul className="atlas-list atlas-sheet" aria-label="Relaciones">
            {(data.edges || []).filter((r) => inLayer(r, layer)).map((r) => (
              <li key={r.id} className="atlas-rel">
                {byId[r.source]?.name} <span className="atlas-method">{r.type}</span> {byId[r.target]?.name} <OriginTag row={r} />
              </li>
            ))}
          </ul>
        </section>
      )
    }
    return (
      <section>
        {toggle}
        <Constellation graph={data} layer={layer} onOpen={(n) => byId[n.id] && onOpen?.(byId[n.id])}
          onCreate={async (body) => { await atlasApi.createRelation(bookId, body); load() }}
          onAct={async (rel, action) => { await atlasApi.act(bookId, 'relations', rel.id, action); load() }} />
      </section>
    )
  }
  if (vista === 'cronologia') {
    if (asList) {
      return (
        <section>
          {toggle}
          <EntityList entities={(data.narrative || []).map((m) => byId[m.id]).filter(Boolean)} onOpen={onOpen} empty="Aún no hay hitos." />
        </section>
      )
    }
    return (
      <section>
        {toggle}
        <DualTimeline timeline={data} names={names} origins={Object.fromEntries(entities.map((e) => [e.id, e.origin]))} onCreate={async (body) => { await atlasApi.createOrder(bookId, body); load() }} />
      </section>
    )
  }
  if (asList) {
    return (
      <section>
        {toggle}
        <ul className="atlas-list" aria-label="Resonancias">
          {(data.arcs || []).map((a, i) => (
            <li key={i} className="atlas-rel">
              {a.name}: capítulo {a.from + 1} → {a.to + 1} <span className="atlas-method">{a.chapters} capítulos · {a.words} palabras</span>
            </li>
          ))}
        </ul>
      </section>
    )
  }
  return (
    <section>
      {toggle}
      <Resonances data={data} color={color} onColor={setColor} kinds={kinds} onKinds={setKinds} origin={origin} onOrigin={setOrigin} />
    </section>
  )
}
