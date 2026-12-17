import { useEffect, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { values } from '../../lib/atlas/vocab'
import { OriginTag } from './Origin'
import CardSelect from './CardSelect'
import { contextKinds } from '../../lib/atlas/kinds'
import AtlasSelect from './AtlasSelect'

/**
 * Bloque A · editing by hand, everywhere: the book's own menus (relation types and work stages mapped to the base
 * vocabulary), the relation form shared by the card and the constellation, a relation row that edits and deletes, and
 * the merge of two cards with a preview of what is kept. Everything goes through atlasApi: it is the author's, logged in
 * the history, undoable, and every view reloads.
 */

export const BASE_REL = { parentesco: 'parentesco', afecto: 'afecto', conflicto: 'conflicto', causa: 'causa', motivo: 'motivo', consecuencia: 'consecuencia', ocurre_en: 'ocurre en', participa_en: 'participa en', simboliza: 'simboliza', coaparece: 'coaparece' }
export const BASE_STAGE = { buzon: 'buzón', semilla: 'semilla', activa: 'activa', archivada: 'archivada' }

export function useAtlasConfig(bookId) {
  const rev = useAtlasRevision(bookId)
  const [cfg, setCfg] = useState({ relationTypes: [], stages: [], relationTags: {} })
  useEffect(() => {
    let live = true
    atlasApi.config?.(bookId)?.then((d) => live && d && setCfg(d)).catch(() => {})
    return () => {
      live = false
    }
  }, [bookId, rev])
  return cfg
}

/** The label of a relation: the author's own type if it has one, else the base type. */
export function relationLabel(r, cfg) {
  const key = cfg?.relationTags?.[String(r.id)]
  const own = key && (cfg.relationTypes || []).find((t) => t.key === key)
  return own ? own.label : BASE_REL[r.type] || r.type
}

/** «tipo» options: the author's visible types first (they carry their base), then the base types. */
function typeOptions(cfg) {
  return [
    ...(cfg?.relationTypes || []).filter((t) => !t.hidden).map((t) => ({ value: `own:${t.key}`, label: `${t.label} (${BASE_REL[t.base] || t.base})` })),
    ...values('relation_type').map((t) => ({ value: t, label: BASE_REL[t] || t })),
  ]
}

function resolveType(value, cfg) {
  if (value.startsWith('own:')) {
    const t = (cfg.relationTypes || []).find((x) => x.key === value.slice(4))
    return { type: t.base, own: t.key, directed: t.directed }
  }
  return { type: value, own: null }
}

export function RelationForm({ bookId, cards = [], cfg, source = null, onDone }) {
  const [err, setErr] = useState('')
  const opts = typeOptions(cfg)
  return (
    <form className="atlas-rel-form" aria-label="Nueva relación" onSubmit={async (ev) => {
      ev.preventDefault()
      const f = ev.currentTarget.elements
      const { type, own, directed } = resolveType(f.namedItem('type').value, cfg)
      try {
        const r = await atlasApi.createRelation(bookId, {
          sourceId: Number(f.namedItem('source').value), targetId: Number(f.namedItem('target').value), type,
          directed: f.namedItem('directed').checked || !!directed, sign: Number(f.namedItem('sign').value), label: f.namedItem('label').value.trim(),
        })
        if (own) await atlasApi.tagRelation(bookId, r.id, own)
        setErr('')
        ev.currentTarget?.reset?.()
        onDone?.('Relación creada: es tuya.')
      } catch (e) {
        setErr(e?.message || 'No se pudo crear.')
      }
    }}>
      {source != null ? (
        <input type="hidden" name="source" value={source} />
      ) : (
        <span className="atlas-label">Origen
          <CardSelect cards={cards} kinds={contextKinds('relaciones')} name="source" defaultValue={cards[0]?.id} label="Origen" />
        </span>
      )}
      <label>Tipo
        <AtlasSelect name="type" defaultValue="afecto">{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</AtlasSelect>
      </label>
      <span className="atlas-label">Destino
        <CardSelect cards={cards} kinds={contextKinds('relaciones')} name="target" exclude={source != null ? [source] : []} defaultValue={cards.find((c) => c.id !== source)?.id} label="Destino" />
      </span>
      <label>Signo
        <AtlasSelect name="sign" defaultValue="0"><option value="1">a favor (+)</option><option value="0">neutro</option><option value="-1">en contra (−)</option></AtlasSelect>
      </label>
      <label className="atlas-check"><input type="checkbox" name="directed" /> con dirección (origen → destino)</label>
      <label>Nota <input autoComplete="off" name="label" maxLength={200} placeholder="opcional: porque…, desde…" /></label>
      <button type="submit" className="atlas-btn is-primary is-sm">Crear relación</button>
      {err && <p className="atlas-hint" role="alert">{err}</p>}
    </form>
  )
}

/** One relation: its readable label, and editing (type, direction, sign, note) or deleting it. */
export function RelationRow({ bookId, r, cfg, from, to, onDone }) {
  const [editing, setEditing] = useState(false)
  const [sure, setSure] = useState(false)
  const lbl = relationLabel(r, cfg)
  if (editing) {
    const current = cfg?.relationTags?.[String(r.id)] ? `own:${cfg.relationTags[String(r.id)]}` : r.type
    return (
      <form className="atlas-rel-form" aria-label={`Editar relación ${from} ${lbl} ${to}`} onSubmit={async (ev) => {
        ev.preventDefault()
        const f = ev.currentTarget.elements
        const { type, own } = resolveType(f.namedItem('type').value, cfg)
        await atlasApi.updateRelation(bookId, r.id, { type, directed: f.namedItem('directed').checked, sign: Number(f.namedItem('sign').value), label: f.namedItem('label').value.trim() })
        await atlasApi.tagRelation(bookId, r.id, own)
        setEditing(false)
        onDone?.('Relación guardada: ahora es tuya.')
      }}>
        <span className="atlas-hint" style={{ margin: 0 }}>{from} → {to}</span>
        <label>Tipo <AtlasSelect name="type" defaultValue={current}>{typeOptions(cfg).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</AtlasSelect></label>
        <label>Signo <AtlasSelect name="sign" defaultValue={String(r.sign)}><option value="1">+</option><option value="0">neutro</option><option value="-1">−</option></AtlasSelect></label>
        <label className="atlas-check"><input type="checkbox" name="directed" defaultChecked={r.directed} /> con dirección</label>
        <label>Nota <input autoComplete="off" name="label" defaultValue={r.label || ''} maxLength={200} /></label>
        <button type="submit" className="atlas-btn is-primary is-sm">Guardar</button>
        <button type="button" className="atlas-btn is-sm" onClick={() => setEditing(false)}>Cancelar</button>
      </form>
    )
  }
  return (
    <div className="atlas-rel">
      <span>{from} <em className="atlas-rel-type">{lbl}{r.directed ? ' →' : ''}{r.sign > 0 ? ' (+)' : r.sign < 0 ? ' (−)' : ''}</em> {to}</span>
      {r.label ? <span className="atlas-hint" style={{ margin: 0 }}>· {r.label}</span> : null}
      <OriginTag row={r} />
      <button type="button" className="atlas-btn is-sm" onClick={() => setEditing(true)} aria-label={`Editar la relación con ${to}`}>Editar</button>
      {sure ? (
        <button type="button" className="atlas-btn is-sm is-danger" onClick={async () => { await atlasApi.deleteRelation(bookId, r.id); onDone?.('Relación borrada. Puedes deshacerlo en Historial.') }}>Sí, borrar</button>
      ) : (
        <button type="button" className="atlas-btn is-sm" onClick={() => setSure(true)} aria-label={`Borrar la relación con ${to}`}>Borrar</button>
      )}
    </div>
  )
}

/** Merge another card into this one, after seeing what each brings. */
export function MergePanel({ bookId, keep, cards = [], onDone }) {
  const [other, setOther] = useState('')
  const [preview, setPreview] = useState(null)
  useEffect(() => {
    setPreview(null)
    if (!other) return
    Promise.all([
      atlasApi.entity(bookId, other),
      atlasApi.evidence(bookId, 'entities', other).catch(() => ({ evidence: [] })),
      atlasApi.relations(bookId, { entity: other }).catch(() => ({ relations: [] })),
    ]).then(([e, ev, rel]) => setPreview({ e, quotes: (ev?.evidence || []).length, relations: (rel?.relations || []).length })).catch(() => {})
  }, [bookId, other])
  return (
    <div className="atlas-merge">
      <span className="atlas-label">Unir con
        <CardSelect cards={cards} kinds={contextKinds('fusionar', keep)} exclude={[keep.id]} value={other} onChange={setOther} label="Ficha que se une a esta" placeholder="Elige otra ficha…" />
      </span>
      {preview && (
        <div className="atlas-diagnostic" role="status">
          <p style={{ margin: 0 }}>Se queda «{keep.name}». De «{preview.e.name}» pasan aquí:</p>
          <ul>
            <li>su nombre, como otro nombre, y sus {preview.e.aliases?.length || 0} otros nombres</li>
            <li>{preview.quotes} {preview.quotes === 1 ? 'cita anclada' : 'citas ancladas'} y {preview.relations} {preview.relations === 1 ? 'relación' : 'relaciones'}, re-apuntadas a «{keep.name}»</li>
            <li>sus menciones en el texto; sus notas no se pierden: quedan en el historial y puedes copiarlas antes</li>
          </ul>
          <button type="button" className="atlas-btn is-primary is-sm" onClick={async () => {
            await atlasApi.merge(bookId, keep.id, [Number(other)])
            setOther('')
            onDone?.(`«${preview.e.name}» se unió a «${keep.name}». Puedes deshacerlo en Historial.`)
          }}>Unir</button>
        </div>
      )}
    </div>
  )
}
