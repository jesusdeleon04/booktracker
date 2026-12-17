import { useEffect, useMemo, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import LinkMap, { BH, BW } from './LinkMap'

/**
 * The author's own board for places and symbols: each card is a point to put wherever it belongs, and a line between two is
 * named by the author (a road, an echo, anything). New cards are born on the board; a tap opens them.
 */
export default function CardMap({ bookId, cards = [], all = [], kind, label, lineWord, onOpen, onChanged }) {
  const rev = useAtlasRevision(bookId)
  const [rels, setRels] = useState([])
  const [turn, setTurn] = useState(0)
  const [sel, setSel] = useState(null)
  const [edge, setEdge] = useState(null)
  const [linking, setLinking] = useState(null)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    let live = true
    atlasApi.relations?.(bookId)?.then((d) => live && setRels(d?.relations || d || [])).catch(() => {})
    return () => {
      live = false
    }
  }, [bookId, rev, turn])
  const byId = useMemo(() => Object.fromEntries(all.map((c) => [c.id, c])), [all])
  const ids = useMemo(() => {
    const own = new Set(cards.map((c) => c.id))
    for (const r of rels) {
      if (own.has(r.sourceId) || own.has(r.targetId)) [r.sourceId, r.targetId].forEach((i) => byId[i] && own.add(i))
    }
    return [...own].filter((i) => byId[i])
  }, [cards, rels, byId])
  const auto = useMemo(() => Object.fromEntries(ids.map((i, n) => [i, { x: 30 + (n % 4) * (BW + 120) + (Math.floor(n / 4) % 2) * 70, y: 30 + Math.floor(n / 4) * (BH + 90) }])), [ids])
  const run = async (fn, text) => {
    try {
      await fn()
      setMsg(text)
      setEdge(null)
      setTurn((t) => t + 1)
      onChanged?.()
    } catch (e) {
      setMsg(e?.message || 'No se pudo.')
    }
  }
  const name = (i) => byId[i]?.name || '?'
  const rel = rels.find((r) => r.id === edge)

  return (
    <div className="atlas-causal">
      <p className="atlas-hint" style={{ marginTop: 0 }}>Coloca cada punto donde quieras y arrastra desde su punto dorado hasta otro para unirlos. Toca una línea para nombrarla.</p>
      <form className="atlas-tl-form" aria-label={`Añadir a ${label}`} onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget
        const n = form.elements.namedItem('name').value.trim()
        if (n) run(async () => { await atlasApi.createEntity(bookId, { name: n, kind }); form.reset() }, `«${n}» ya está en el tablero.`)
      }}>
        <label>Nuevo en el tablero <input name="name" maxLength={200} /></label>
        <button type="submit" className="atlas-btn is-sm">Poner</button>
      </form>
      {ids.length > 0 && (
        <LinkMap label={label} storageKey={`atlas-board-${kind}-${bookId}`} ids={ids} nameOf={name} auto={auto} linking={linking}
          edges={rels.map((r) => ({ id: r.id, a: r.sourceId, b: r.targetId, label: r.label, arrow: r.directed, pending: r.origin === 'generated_unconfirmed', title: `Línea: ${name(r.sourceId)} y ${name(r.targetId)}` }))}
          selected={sel} edge={edge} onEdge={setEdge} onSelect={(i) => { setEdge(null); setSel(sel === i ? null : i) }}
          onConnect={(a, b) => { setLinking(null); run(() => atlasApi.createRelation(bookId, { sourceId: a, targetId: b, type: 'coaparece' }), 'Unidos. Toca la línea para darle nombre.') }} />
      )}
      {sel && byId[sel] && (
        <div className="atlas-actions">
          <b>{name(sel)}</b>
          <button type="button" className="atlas-btn is-sm" onClick={() => onOpen?.(byId[sel])}>Abrir la ficha</button>
          <button type="button" className="atlas-btn is-sm" aria-pressed={linking != null} onClick={() => setLinking(linking != null ? null : sel)}>{linking != null ? 'Toca el otro…' : 'Unir desde aquí'}</button>
        </div>
      )}
      {rel && (
        <form key={rel.id} className="atlas-tl-form" aria-label="Editar la línea" onSubmit={(e) => {
          e.preventDefault()
          const text = e.currentTarget.elements.namedItem('label').value.trim()
          run(() => atlasApi.updateRelation(bookId, rel.id, { label: text }), 'Línea guardada: ahora es tuya.')
        }}>
          <b>«{name(rel.sourceId)}» y «{name(rel.targetId)}»</b>
          <label>{lineWord} <input name="label" defaultValue={rel.label || ''} maxLength={200} /></label>
          <button type="submit" className="atlas-btn is-primary is-sm">Guardar</button>
          <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.deleteRelation(bookId, rel.id), 'Línea quitada. Puedes deshacerlo en Historial.')}>Quitar línea</button>
          <button type="button" className="atlas-btn is-sm" onClick={() => setEdge(null)}>Cerrar</button>
        </form>
      )}
      <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
    </div>
  )
}
