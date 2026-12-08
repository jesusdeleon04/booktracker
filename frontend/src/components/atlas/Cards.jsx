import { useEffect, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { label, values } from '../../lib/atlas/vocab'
import { Method, OriginTag, SyncTag } from './Origin'
import { ProposalNote } from './Proposal'
import { NoteMedia } from './QuickNote'

const KIND = { personaje: 'Personaje', lugar: 'Lugar', tema: 'Tema', simbolo: 'Símbolo', nota: 'Nota', hito: 'Hito', idea: 'Idea', concepto: 'Concepto', sin_asignar: 'Sin asignar' }
export const kindLabel = (k) => KIND[k] || k
export const REL_COLOR = { parentesco: '#e0b25a', afecto: '#c9706a', conflicto: '#b36b59', coaparece: '#7fa3a0', causa: '#efe4cf', consecuencia: '#efe4cf', motivo: '#efe4cf', ocurre_en: '#7fa3a0', participa_en: '#7fa3a0', simboliza: '#b79bd1' }

/** A list of cards (also the phone's equivalent of every graphic view). With `onAct`, each proposal shows why the
 *  Atlas made it and its quick actions (confirm, change the kind, dismiss). */
export function EntityList({ entities, onOpen, onAct, empty = 'Todavía no hay fichas aquí.' }) {
  if (!entities.length) return <p className="atlas-hint">{empty}</p>
  return (
    <ul className="atlas-list">
      {entities.map((e) => (
        <li key={e.id}>
          <button type="button" className="atlas-row" onClick={() => onOpen?.(e)}>
            <span className="atlas-row-name">{e.name}</span>
            <span className="atlas-row-meta">
              {kindLabel(e.kind)}
              {e.origin === 'generated_unconfirmed' && e.kind !== 'sin_asignar' ? ' (sugerido)' : ''}
              {e.stage === 'semilla' ? ' · semilla' : e.stage === 'buzon' ? ' · buzón' : ''}
              {e.presence?.of && !e.attrs?.marca ? ` · en ${e.presence.writings} de ${e.presence.of} escritos` : ''}
            </span>
            <OriginTag row={e} />
            <SyncTag row={e} />
          </button>
          {onAct && (
            <ProposalNote entity={e} compact onConfirm={(x) => onAct(x, 'accept')} onKind={(x, kind) => onAct(x, 'move', kind)}
              onDismiss={(x) => onAct(x, 'dismiss')} />
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * The card of one entity: portrait or schematic, notes, aliases, quotes from the writings and relations,
 * with the origin of every datum visible. Editing a field makes it the author's (the server locks it).
 */
export function EntityCard({ bookId, entity, names = {}, onChanged, onClose }) {
  const [e, setE] = useState(entity)
  const [quotes, setQuotes] = useState([])
  const [seen, setSeen] = useState(null)
  const rev = useAtlasRevision(bookId)
  const [relations, setRelations] = useState([])
  const [notes, setNotes] = useState(entity.notes || '')
  const [alias, setAlias] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => {
    setE(entity)
    setNotes(entity.notes || '')
    atlasApi.evidence(bookId, 'entities', entity.id).then((d) => setQuotes(d?.evidence || [])).catch(() => setQuotes([]))
    atlasApi.quotes?.(bookId, entity.id).then((d) => setSeen(d || null)).catch(() => setSeen(null))
    atlasApi.relations(bookId, { entity: entity.id }).then((d) => setRelations(d?.relations || [])).catch(() => setRelations([]))
  }, [bookId, entity, rev])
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
  const ring = quotes.map((q) => `«${q.quote.slice(0, 60)}»`).join(' · ') || `«${e.name}» · ${kindLabel(e.kind)} · `
  const pathId = `atlas-pq-${e.id}`
  return (
    <article className="atlas-sheet" aria-label={`Ficha: ${e.name}`}>
      <div className="atlas-cols is-two">
        <div>
          <div className="atlas-portrait" aria-hidden="true">
            <svg viewBox="-8 0 216 250" fill="none" stroke="currentColor" strokeWidth="1">
              <circle cx="100" cy="125" r="90" strokeOpacity=".35" />
              <path id={pathId} d="M100 125 m-99 0 a99 99 0 1 1 198 0 a99 99 0 1 1 -198 0" stroke="none" />
              <text style={{ fontFamily: 'var(--mono)', fontSize: 7, fill: 'currentColor', stroke: 'none', letterSpacing: '.5px', opacity: 0.75 }}>
                <textPath href={`#${pathId}`}>{ring}</textPath>
              </text>
              <circle cx="100" cy="125" r="62" strokeOpacity=".5" strokeDasharray="2 4" />
              {e.kind === 'personaje' ? (
                <>
                  <path d="M70 190c0-34 14-46 30-46s30 12 30 46" strokeWidth="1.4" />
                  <circle cx="100" cy="104" r="22" strokeWidth="1.4" />
                </>
              ) : (
                <text x="100" y="140" textAnchor="middle" style={{ fontFamily: 'var(--display)', fontSize: 48, fill: 'currentColor', stroke: 'none' }}>{initial}</text>
              )}
              <path d="M100 20v30M100 200v30M10 125h30M160 125h30" strokeOpacity=".5" />
              <text x="100" y="244" textAnchor="middle" style={{ fontFamily: 'var(--display)', fontSize: 18, fill: 'currentColor', stroke: 'none' }}>{kindLabel(e.kind)}</text>
            </svg>
          </div>
          <p className="atlas-hint">Esquema · {e.stage}</p>
        </div>
        <div>
          <div className="atlas-actions" style={{ marginTop: 0 }}>
            <span className="atlas-stamp">{kindLabel(e.kind)}</span>
            <OriginTag row={e} />
            <SyncTag row={e} />
            {e.method && <Method value={e.method} />}
            {e.locked && <span className="atlas-method">fijada</span>}
            {onClose && (
              <button type="button" className="atlas-btn is-sm" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Cerrar la ficha">
                ×
              </button>
            )}
          </div>
          <h3 className="atlas-name">{e.name}</h3>
          <dl className="atlas-dl">
            <dt>Etapa</dt>
            <dd>{e.stage}</dd>
            {e.presence?.of ? (<><dt>Aparece</dt><dd>en {e.presence.writings} de {e.presence.of} escritos · {e.presence.mentions} {e.presence.mentions === 1 ? 'mención' : 'menciones'}</dd></>)
              : e.attrs?.apariciones ? (<><dt>Aparece</dt><dd>{e.attrs.apariciones} veces</dd></>) : null}
            <dt>Versión</dt>
            <dd>{e.version}</dd>
          </dl>
          {e.origin === 'generated_unconfirmed' && (
            <div className="atlas-sugg">
              <span>
                <OriginTag row={e} /> El Atlas propuso esta ficha. No es definitiva hasta que la confirmes.
              </span>
              <ProposalNote entity={e} onConfirm={() => act('accept', 'Confirmada.')}
                onKind={async (_x, kind) => done(await atlasApi.move(bookId, e.id, kind), `Confirmada como ${kindLabel(kind).toLowerCase()}.`)}
                onDismiss={() => act('dismiss', 'Descartada: no volverá.').then(() => onClose?.())} />
            </div>
          )}
          <div className="atlas-actions">
            {e.stage === 'semilla' && (
              <button type="button" className="atlas-btn is-sm" onClick={async () => done(await atlasApi.updateEntity(bookId, e.id, { stage: 'activa' }), 'La semilla ya es una ficha activa.')}>
                Activar semilla
              </button>
            )}
            {e.kind === 'sin_asignar' && e.origin !== 'generated_unconfirmed' && (
              <select aria-label="Mover a una categoría" defaultValue="" onChange={async (ev) => ev.target.value && done(await atlasApi.act(bookId, 'entities', e.id, 'move', { kind: ev.target.value }), 'Movida.')}>
                <option value="" disabled>Mover a…</option>
                {values('entity_kind').filter((k) => k !== 'sin_asignar').map((k) => (
                  <option key={k} value={k}>{kindLabel(k)}</option>
                ))}
              </select>
            )}
            <button type="button" className="atlas-btn is-sm" onClick={() => act(e.locked ? 'unlock' : 'lock', e.locked ? 'Soltada: el Atlas puede proponer cambios en lo que no es tuyo.' : 'Fijada: el Atlas no la tocará.')}>
              {e.locked ? 'Soltar' : 'Fijar'}
            </button>
          </div>
          <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
          <div className="atlas-sec">Notas del autor</div>
          <textarea className="atlas-notes" value={notes} onChange={(ev) => setNotes(ev.target.value)} onBlur={saveNotes} rows={Math.min(16, Math.max(4, Math.ceil(notes.length / 60)))} maxLength={20000} style={{ width: '100%' }} />
          <NoteMedia items={e.attrs?.adjuntos} />
          <div className="atlas-sec">Otros nombres</div>
          {(e.aliases || []).map((a) => (
            <div key={a.id} className="atlas-rel">
              {a.form} <OriginTag row={a} />
            </div>
          ))}
          <form className="atlas-inbox-row" style={{ marginTop: 8 }} onSubmit={addAlias}>
            <input value={alias} onChange={(ev) => setAlias(ev.target.value)} placeholder="Otro nombre o apodo" aria-label="Añadir otro nombre" maxLength={200} />
            <button type="submit" className="atlas-btn" disabled={!alias.trim()}>Añadir</button>
          </form>
          <div className="atlas-sec">Relaciones</div>
          {relations.length === 0 && <p className="atlas-hint">Sin relaciones todavía.</p>}
          {relations.map((r) => (
            <div key={r.id} className="atlas-rel">
              <span className="atlas-dot" style={{ background: REL_COLOR[r.type] || '#a5a2b6' }} />
              {r.sourceId === e.id ? '→ ' : '← '}
              {names[r.sourceId === e.id ? r.targetId : r.sourceId] || 'otra ficha'}
              {r.label ? <span className="atlas-hint" style={{ margin: 0 }}>· {['causa', 'consecuencia', 'motivo'].includes(r.type) ? `porque: ${r.label}` : r.label}</span> : null}
              <em style={{ marginLeft: 'auto', fontStyle: 'normal', color: 'var(--amber-soft)' }}>{r.type.replace('_', ' ')}</em>
              <OriginTag row={r} />
            </div>
          ))}
          <div className="atlas-sec">Dónde la nombra el texto</div>
          {!seen?.quotes?.length && <p className="atlas-hint">El texto aún no la nombra (o falta «Leer libro»).</p>}
          {(seen?.quotes || []).slice(0, 5).map((q, i) => (
            <blockquote key={i} className="atlas-quote is-small">«{q.quote}»<small>cap. {q.chapter} · {q.title} · {q.method}</small></blockquote>
          ))}
          {seen?.total > 5 && <p className="atlas-hint">Y {seen.total - 5} menciones más.</p>}
          <div className="atlas-sec">Citas ancladas</div>
          {quotes.length === 0 && <p className="atlas-hint">Sin citas ancladas todavía.</p>}
          {quotes.map((q) => (
            <blockquote key={q.id} className="atlas-quote">
              «{q.quote}»
              <small>
                <OriginTag row={q} /> <SyncTag row={q} />
              </small>
            </blockquote>
          ))}
          <p className="atlas-hint">{label('origin', 'author_written')}: lo escribiste tú. Lo que el Atlas propone espera tu confirmación.</p>
        </div>
      </div>
    </article>
  )
}
