import { useEffect, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { EntityList } from './Cards'
import { OriginTag } from './Origin'

/**
 * The graphic views of the Atlas. Until the drawings arrive (Fase 8) every view is its list equivalent —
 * the same one a phone keeps at 375 px.
 */
export default function Views({ vista, bookId, entities, onOpen }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    setData(null)
    const get = vista === 'constelacion' ? atlasApi.graph : vista === 'cronologia' ? atlasApi.timeline : atlasApi.resonances
    get(bookId).then(setData).catch(() => setData({}))
  }, [vista, bookId])
  if (!data) return <p className="atlas-hint">Calculando…</p>
  const byId = Object.fromEntries(entities.map((e) => [e.id, e]))
  if (vista === 'constelacion') {
    return (
      <ul className="atlas-list" aria-label="Relaciones">
        {(data.edges || []).map((r) => (
          <li key={r.id} className="atlas-rel">
            {byId[r.source]?.name} <span className="atlas-method">{r.type}</span> {byId[r.target]?.name} <OriginTag row={r} />
          </li>
        ))}
      </ul>
    )
  }
  if (vista === 'cronologia') {
    return <EntityList entities={(data.narrative || []).map((m) => byId[m.id]).filter(Boolean)} onOpen={onOpen} empty="Aún no hay hitos." />
  }
  return (
    <ul className="atlas-list" aria-label="Resonancias">
      {(data.arcs || []).map((a, i) => (
        <li key={i} className="atlas-rel">
          {a.name}: capítulo {a.from + 1} → {a.to + 1} <span className="atlas-method">{a.chapters} capítulos · {a.words} palabras</span>
        </li>
      ))}
    </ul>
  )
}
