import { useEffect, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { label, values } from '../../lib/atlas/vocab'
import { Method, OriginTag, SyncTag } from './Origin'

const KIND = { personaje: 'Personaje', lugar: 'Lugar', tema: 'Tema', simbolo: 'Símbolo', nota: 'Nota', hito: 'Hito', idea: 'Idea', concepto: 'Concepto', sin_asignar: 'Sin asignar' }
export const kindLabel = (k) => KIND[k] || k

/** A list of cards (also the phone's equivalent of every graphic view). */
export function EntityList({ entities, onOpen, empty = 'Todavía no hay fichas aquí.' }) {
  if (!entities.length) return <p className="atlas-hint">{empty}</p>
  return (
    <ul className="atlas-list">
      {entities.map((e) => (
        <li key={e.id}>
          <button type="button" className="atlas-row" onClick={() => onOpen?.(e)}>
            <span className="atlas-row-name">{e.name}</span>
            <span className="atlas-row-meta">
              {kindLabel(e.kind)}
              {e.stage === 'semilla' ? ' · semilla' : e.stage === 'buzon' ? ' · buzón' : ''}
            </span>
            <OriginTag row={e} />
            <SyncTag row={e} />
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * The card of one entity: portrait or schematic, notes, aliases, quotes from the writings and relations,
 * with the origin of every datum visible. Editing a field makes it the author's (the server locks it).
 */
export function EntityCard({ bookId, entity, onChanged, onClose }) {
  const [e, setE] = useState(entity)
  const [quotes, setQuotes] = useState([])
  const [relations, setRelations] = useState([])
  const [notes, setNotes] = useState(entity.notes || '')
  const [alias, setAlias] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => {
    setE(entity)
    setNotes(entity.notes || '')
    atlasApi.evidence(bookId, 'entities', entity.id).then((d) => setQuotes(d?.evidence || [])).catch(() => setQuotes([]))
    atlasApi.relations(bookId, { entity: entity.id }).then((d) => setRelations(d?.relations || [])).catch(() => setRelations([]))
  }, [bookId, entity])
  const done = (next, text) => {
    setE(next)
    setMsg(text)
    onChanged?.(next)
  }
  const act = async (action, text) => done(await atlasApi.act(bookId, 'entities', e.id, action), text)
  const saveNotes = async () => notes !== (e.notes || '') && done(await atlasApi.updateEntity(bookId, e.id, { notes }), 'Notas guardadas: ahora son tuyas.')
  const addAlias = async (ev) => {
    ev.preventDefault()
    try {
      done(await atlasApi.addAlias(bookId, e.id, alias), `«${alias}» añadido.`)
      setAlias('')
    } catch (err) {
      setMsg(err?.payload?.conflict ? `${err.message}` : err?.message || 'No se pudo añadir.')
    }
  }
  const initial = (e.name || '?').trim().charAt(0).toUpperCase()
  return (
    <article className="atlas-card" aria-label={`Ficha: ${e.name}`}>
      <header className="atlas-card-head">
        <div className="atlas-portrait" aria-hidden="true">
          <svg viewBox="0 0 100 120">
            <ellipse cx="50" cy="60" rx="38" ry="50" className="atlas-portrait-ring" />
            {Array.from({ length: 9 }, (_, i) => (
              <line key={i} x1={14 + i * 9} y1="14" x2={14 + i * 9} y2="106" className="atlas-hatch" />
            ))}
            <text x="50" y="74" textAnchor="middle">{initial}</text>
          </svg>
        </div>
        <div className="atlas-card-title">
          <p className="atlas-eyebrow">
            {kindLabel(e.kind)} · {e.stage}
          </p>
          <h2>{e.name}</h2>
          <div className="atlas-tags">
            <OriginTag row={e} />
            <SyncTag row={e} />
            {e.method && <Method value={e.method} />}
            {e.locked && <span className="atlas-method">fijada</span>}
          </div>
        </div>
        {onClose && (
          <button type="button" className="atlas-btn" onClick={onClose} aria-label="Cerrar la ficha">
            ×
          </button>
        )}
      </header>
      <div className="atlas-actions">
        {e.origin === 'generated_unconfirmed' && (
          <>
            <button type="button" className="atlas-btn is-primary" onClick={() => act('accept', 'Confirmada.')}>Aceptar</button>
            <button type="button" className="atlas-btn" onClick={() => act('dismiss', 'Descartada: no volverá.').then(() => onClose?.())}>Descartar</button>
          </>
        )}
        {e.stage === 'semilla' && (
          <button type="button" className="atlas-btn" onClick={async () => done(await atlasApi.updateEntity(bookId, e.id, { stage: 'activa' }), 'La semilla ya es una ficha activa.')}>
            Activar semilla
          </button>
        )}
        {e.kind === 'sin_asignar' && (
          <select aria-label="Mover a una categoría" defaultValue="" onChange={async (ev) => ev.target.value && done(await atlasApi.act(bookId, 'entities', e.id, 'move', { kind: ev.target.value }), 'Movida.')}>
            <option value="" disabled>Mover a…</option>
            {values('entity_kind').filter((k) => k !== 'sin_asignar').map((k) => (
              <option key={k} value={k}>{kindLabel(k)}</option>
            ))}
          </select>
        )}
        <button type="button" className="atlas-btn" onClick={() => act(e.locked ? 'unlock' : 'lock', e.locked ? 'Soltada: el motor puede proponer cambios en lo que no es tuyo.' : 'Fijada: el motor no la tocará.')}>
          {e.locked ? 'Soltar' : 'Fijar'}
        </button>
      </div>
      <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
      <h3 className="atlas-sec">Notas</h3>
      <textarea className="atlas-notes" value={notes} onChange={(ev) => setNotes(ev.target.value)} onBlur={saveNotes} rows={4} maxLength={20000} />
      <h3 className="atlas-sec">Otros nombres</h3>
      <ul className="atlas-aliases">
        {(e.aliases || []).map((a) => (
          <li key={a.id}>
            {a.form} <OriginTag row={a} />
          </li>
        ))}
      </ul>
      <form className="atlas-inbox-row" onSubmit={addAlias}>
        <input value={alias} onChange={(ev) => setAlias(ev.target.value)} placeholder="Otro nombre" aria-label="Añadir otro nombre" maxLength={200} />
        <button type="submit" className="atlas-btn" disabled={!alias.trim()}>Añadir</button>
      </form>
      <h3 className="atlas-sec">Citas de tus escritos</h3>
      {quotes.length === 0 && <p className="atlas-hint">Sin citas todavía.</p>}
      {quotes.map((q) => (
        <blockquote key={q.id} className="atlas-quote">
          {q.quote}
          <small>
            <OriginTag row={q} /> <SyncTag row={q} />
          </small>
        </blockquote>
      ))}
      <h3 className="atlas-sec">Relaciones</h3>
      {relations.length === 0 && <p className="atlas-hint">Sin relaciones.</p>}
      <ul className="atlas-list">
        {relations.map((r) => (
          <li key={r.id} className="atlas-rel">
            <span className="atlas-method">{r.type}</span> {r.label} <OriginTag row={r} />
          </li>
        ))}
      </ul>
      <p className="atlas-hint">{label('origin', 'author_written')}: lo escribiste tú. Lo que el Atlas propone espera tu confirmación.</p>
    </article>
  )
}
