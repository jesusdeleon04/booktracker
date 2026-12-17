import { useMemo, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import AtlasSelect from './AtlasSelect'
import LinkMap, { BH, BW } from './LinkMap'

/** The chosen type, or the one the author has just invented (saved in the book's menus before it is used). */
async function kinKey(bookId, picked, invented, oneWay) {
  const label = invented.trim()
  if (!label) return picked
  const cfg = await atlasApi.config(bookId)
  const mine = cfg?.relationTypes || []
  const same = (t) => t.base === 'parentesco' && t.label.toLowerCase() === label.toLowerCase()
  const have = mine.find(same)
  if (have) return have.key
  const saved = await atlasApi.putConfig(bookId, { relationTypes: [...mine, { label, base: 'parentesco', role: 'otro', directed: oneWay, symmetric: !oneWay }] })
  return saved.relationTypes.find(same).key
}

function TypeFields({ types, current }) {
  return (
    <>
      <AtlasSelect name="key" aria-label="Vínculo" defaultValue={current}>
        {types.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
      </AtlasSelect>
      <label>O invéntalo <input autoComplete="off" name="nuevo" maxLength={40} placeholder="ahijada de fuego, deuda jurada…" /></label>
      <label className="atlas-check"><input type="checkbox" name="sentido" /> el inventado va en un solo sentido</label>
    </>
  )
}

const read = (form) => {
  const f = form.elements
  return [f.namedItem('key').value, f.namedItem('nuevo').value, f.namedItem('sentido').checked]
}

/** Linaje drawn by hand: people placed by generation, ties as lines. Drag from a person's dot to another to make a tie. */
export default function KinMap({ bookId, tree, cards = [], types = [], selected, onSelect, onOpen, onDone }) {
  const [edge, setEdge] = useState(null)
  const [pending, setPending] = useState(null)
  const [linking, setLinking] = useState(null)
  const byId = useMemo(() => Object.fromEntries([...(tree?.people || []), ...cards].map((p) => [p.id, p])), [tree, cards])
  const ids = useMemo(() => [...new Set([...(tree?.people || []).map((p) => p.id), ...cards.filter((c) => c.kind === "personaje").map((c) => c.id)])].filter((i) => byId[i]), [tree, cards, byId])
  const auto = useMemo(() => {
    const used = {}
    const last = Math.max(-1, ...ids.map((i) => byId[i].generation ?? -1))
    let loose = 0
    return Object.fromEntries(ids.map((i) => {
      const g = byId[i].generation
      if (g == null) {
        const n = loose++
        return [i, { x: 20 + (n % 5) * (BW + 160), y: 20 + (last + 1 + Math.floor(n / 5)) * (BH + 80) }]
      }
      used[g] = (used[g] || 0) + 1
      return [i, { x: 20 + (used[g] - 1) * (BW + 160), y: 20 + g * (BH + 80) }]
    }))
  }, [ids, byId])
  const name = (i) => byId[i]?.name || '?'
  const ties = tree?.edges || []
  const tie = ties.find((t) => t.id === edge)
  const oneWay = (t) => ['progenitor', 'hijo', 'tutor'].includes(t.role) || types.find((x) => x.key === t.key)?.directed
  const run = async (fn, text) => {
    try {
      await fn()
      setEdge(null)
      setPending(null)
      onDone?.(text)
    } catch (e) {
      onDone?.(e?.message || 'No se pudo.')
    }
  }
  const sel = selected && byId[selected] ? selected : null

  return (
    <div className="atlas-causal">
      <p className="atlas-hint" style={{ marginTop: 0 }}>Arrastra desde el punto de una persona hasta otra para unirlas. Toca una línea para cambiar el vínculo.</p>
      {ids.length === 0 ? <p className="atlas-empty">El árbol está en blanco: crea personajes y aquí podrás unirlos.</p> : (
        <LinkMap variant="linaje" onOpen={(i) => onOpen?.(byId[i])} label="Árbol de parentescos" storageKey={`atlas-kin-${bookId}`} ids={ids} nameOf={name} auto={auto} dot="bottom" linking={linking}
          edges={ties.map((t) => ({ id: t.id, a: t.a, b: t.b, label: t.label, pending: t.origin === 'generated_unconfirmed', arrow: oneWay(t), title: `Vínculo: ${name(t.a)} ${t.label} ${name(t.b)}` }))}
          selected={sel} edge={edge} onEdge={(i) => { setPending(null); setEdge(i) }}
          onSelect={(i) => { setEdge(null); onSelect?.(i) }}
          onConnect={(a, b) => { setLinking(null); setEdge(null); setPending({ a, b }) }} />
      )}
      {sel && (
        <div className="atlas-actions">
          <b>{name(sel)}</b>
          {onOpen && <button type="button" className="atlas-btn is-sm" onClick={() => onOpen(byId[sel])}>Abrir la ficha</button>}
          <button type="button" className="atlas-btn is-sm" aria-pressed={linking != null} onClick={() => setLinking(linking != null ? null : sel)}>{linking != null ? 'Toca la otra persona…' : 'Unir desde aquí'}</button>
        </div>
      )}
      {pending && (
        <form className="atlas-tl-form" aria-label="Nuevo vínculo" onSubmit={(e) => {
          e.preventDefault()
          const [picked, invented, one] = read(e.currentTarget)
          run(async () => atlasApi.kinCreate(bookId, { sourceId: pending.a, targetId: pending.b, key: await kinKey(bookId, picked, invented, one) }), 'Vínculo creado: es tuyo.')
        }}>
          <b>{name(pending.a)} es, para {name(pending.b)}…</b>
          <TypeFields types={types} current="progenitor" />
          <button type="submit" className="atlas-btn is-primary is-sm">Unir</button>
          <button type="button" className="atlas-btn is-sm" onClick={() => setPending(null)}>Cancelar</button>
        </form>
      )}
      {tie && (
        <form key={tie.id} className="atlas-tl-form" aria-label="Editar el vínculo" onSubmit={(e) => {
          e.preventDefault()
          const [picked, invented, one] = read(e.currentTarget)
          const note = e.currentTarget.elements.namedItem('note').value.trim()
          run(async () => {
            const key = await kinKey(bookId, picked, invented, one)
            if (key && key !== tie.key) await atlasApi.kinType(bookId, tie.id, key)
            if (note !== (tie.note || '')) await atlasApi.updateRelation(bookId, tie.id, { label: note })
          }, 'Vínculo guardado: ahora es tuyo.')
        }}>
          <b>«{name(tie.a)}» {tie.label} «{name(tie.b)}»</b>
          <TypeFields types={types} current={tie.key || 'progenitor'} />
          <label>Nota <input autoComplete="off" name="note" defaultValue={tie.note || ''} maxLength={200} /></label>
          <button type="submit" className="atlas-btn is-primary is-sm">Guardar</button>
          <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.updateRelation(bookId, tie.id, { sourceId: tie.b, targetId: tie.a }), 'Sentido invertido.')}>Invertir</button>
          {tie.origin === 'generated_unconfirmed' && <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.act(bookId, 'relations', tie.id, 'accept'), 'Vínculo confirmado.')}>Confirmar</button>}
          <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.deleteRelation(bookId, tie.id), 'Vínculo borrado. Puedes deshacerlo en Historial.')}>Borrar</button>
          <button type="button" className="atlas-btn is-sm" onClick={() => setEdge(null)}>Cerrar</button>
        </form>
      )}
    </div>
  )
}
