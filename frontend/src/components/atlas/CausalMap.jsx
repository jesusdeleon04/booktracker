import { useEffect, useMemo, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import CardSelect from './CardSelect'
import { contextKinds } from '../../lib/atlas/kinds'
import LinkMap, { BH, BW } from './LinkMap'

const CAUSAL = ['causa', 'consecuencia', 'motivo']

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

/**
 * «¿Por qué?» drawn by hand: every cause of the book as an arrow between cards. Drag from the dot of one card to another to
 * say «this leads to that»; drag a card to place it; tap a card or an arrow to work on it. Everything written is the author's.
 */
export default function CausalMap({ bookId, cards = [], selected, onSelect, onOpen }) {
  const rev = useAtlasRevision(bookId)
  const [rels, setRels] = useState([])
  const [added, setAdded] = useState([])
  const [linking, setLinking] = useState(null)
  const [edge, setEdge] = useState(null)
  const [msg, setMsg] = useState('')
  const [turn, setTurn] = useState(0)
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
    setLinking(null)
    if (a === b) return
    run(() => atlasApi.createRelation(bookId, { sourceId: a, targetId: b, type: 'causa', directed: true }), `«${byId[a].name}» lleva a «${byId[b].name}».`)
  }
  const rel = rels.find((r) => r.id === edge)
  const sel = selected ? Number(selected) : null

  return (
    <div className="atlas-causal">
      <p className="atlas-hint" style={{ marginTop: 0 }}>Arrastra desde el punto de una ficha hasta otra para decir que una lleva a la otra. Toca una flecha para cambiarla.</p>
      <CardSelect cards={cards.filter((c) => !ids.includes(c.id))} kinds={contextKinds('porque')} value="" onChange={(v) => v && setAdded((a) => [...a, Number(v)])} label="Añadir al mapa" placeholder="añadir una ficha…" />
      {ids.length === 0 && <p className="atlas-empty">El mapa está en blanco: añade una ficha o un hito.</p>}
      {ids.length > 0 && (
        <LinkMap variant="causa" onOpen={(i) => onOpen?.(byId[i])} label="Mapa de causas" storageKey={`atlas-map-${bookId}`} ids={ids} nameOf={(i) => byId[i].name} auto={auto} linking={linking}
          edges={rels.filter((r) => byId[r.sourceId] && byId[r.targetId]).map((r) => ({ id: r.id, a: r.sourceId, b: r.targetId, arrow: true, pending: r.origin === 'generated_unconfirmed', title: `Causa: ${byId[r.sourceId].name} lleva a ${byId[r.targetId].name}` }))}
          selected={sel} edge={edge} onEdge={setEdge} onConnect={connect} onSelect={(i) => { setEdge(null); onSelect?.(String(i)) }} />
      )}
      {sel && byId[sel] && (
        <div className="atlas-actions">
          <b>{byId[sel].name}</b>
          <button type="button" className="atlas-btn is-sm" onClick={() => onOpen?.(byId[sel])}>Abrir la ficha</button>
          <button type="button" className="atlas-btn is-sm" aria-pressed={linking != null} onClick={() => setLinking(linking != null ? null : sel)}>{linking != null ? 'Toca la consecuencia…' : 'Conectar desde aquí'}</button>
        </div>
      )}
      {rel && (
        <form key={rel.id} className="atlas-tl-form" aria-label="Editar la causa" onSubmit={(e) => {
          e.preventDefault()
          const label = e.currentTarget.elements.namedItem('label').value.trim()
          run(() => atlasApi.updateRelation(bookId, rel.id, { label }), 'Nota guardada: ahora es tuya.')
        }}>
          <b>«{byId[rel.sourceId]?.name}» → «{byId[rel.targetId]?.name}»</b>
          <label>Por qué <input autoComplete="off" name="label" defaultValue={rel.label || ''} maxLength={200} placeholder="tu nota" /></label>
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
