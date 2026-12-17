import { useEffect, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { label, values } from '../../lib/atlas/vocab'
import { Method, OriginTag, SyncTag } from './Origin'
import { ProposalNote } from './Proposal'
import { BASE_STAGE, MergePanel, RelationForm, RelationRow, useAtlasConfig } from './Editing'
import { NoteMedia } from './QuickNote'
import CardSelect from './CardSelect'
import Board from './Board'
import CardImages from './CardImages'
import { thumbUrl } from '../../lib/shelf'
import GeminiDraft, { SymbolResult, symbolDraftText } from './GeminiDraft'
import CharacterGemini from './CharacterGemini'
import KindFields from './KindFields'
import { contextKinds } from '../../lib/atlas/kinds'
import AtlasSelect from './AtlasSelect'

const KIND = { personaje: 'Personaje', lugar: 'Lugar', tema: 'Tema', simbolo: 'Símbolo', nota: 'Nota', hito: 'Hito', idea: 'Idea', concepto: 'Concepto', sin_asignar: 'Sin asignar' }
export const kindLabel = (k) => KIND[k] || k
export const REL_COLOR = { parentesco: '#e0b25a', afecto: '#c9706a', conflicto: '#b36b59', coaparece: '#7fa3a0', causa: '#efe4cf', consecuencia: '#efe4cf', motivo: '#efe4cf', ocurre_en: '#7fa3a0', participa_en: '#7fa3a0', simboliza: '#b79bd1' }

/** A list of cards (also the phone's equivalent of every graphic view). With `onAct`, each proposal shows why the
 *  Atlas made it and its quick actions (confirm, change the kind, dismiss). */
export function EntityList({ entities, onOpen, onAct, empty = 'Todavía no hay fichas aquí.', title = 'Fichas', threads }) {
  if (!entities.length) return <p className="atlas-hint">{empty}</p>
  return (
    <Board title={title} threads={threads}>
    <ul className="atlas-list atlas-notes-grid">
      {entities.map((e) => {
        const photo = e.attrs?.adjuntos?.find((m) => m.type === 'imagen')
        const [head, rest] = noteParts(e)
        return (
        <li key={e.id} data-pin={e.id}>
          <button type="button" className="atlas-row" title={e.name} onClick={() => onOpen?.(e)}>
            {photo && <img className="atlas-row-photo" src={thumbUrl(`/api/studio/media/${photo.token}`, 320)} alt="" loading="lazy" />}
            <span className="atlas-row-name">{head}</span>
            {rest && <span className="atlas-row-excerpt">{rest}</span>}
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
        )
      })}
    </ul>
    </Board>
  )
}

/** A note's title and its few lines: a very long name splits at its first pause; otherwise the author's own text. */
export function noteParts(e) {
  const name = e.name || ''
  const cut = name.length > 40 ? name.search(/[:,;.]\s/) : -1
  if (cut > 2 && cut < 40) return [name.slice(0, cut), name.slice(cut + 1).trim()]
  const a = e.attrs || {}
  const own = a.descripcion || a.formulacion || a.significado || a.ocurre || e.notes || ''
  return [name, own.trim() === name.trim() ? '' : own.trim().slice(0, 160)]
}

/**
 * The card of one entity: portrait or schematic, notes, aliases, quotes from the writings and relations,
 * with the origin of every datum visible. Editing a field makes it the author's (the server locks it).
 */
export function EntityCard({ bookId, entity, names = {}, cards = [], onChanged, onClose }) {
  const [e, setE] = useState(entity)
  const [quotes, setQuotes] = useState([])
  const [seen, setSeen] = useState(null)
  const rev = useAtlasRevision(bookId)
  const [relations, setRelations] = useState([])
  const [notes, setNotes] = useState(entity.notes || '')
  const [alias, setAlias] = useState('')
  const [msg, setMsg] = useState('')
  const [name, setName] = useState(entity.name)
  const [sure, setSure] = useState(false)
  const cfg = useAtlasConfig(bookId)
  useEffect(() => {
    setName(entity.name)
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
  const citasBlock = (
    <>
          <div className="atlas-sec">Citas</div>
          <div className="atlas-subsec">Ancladas</div>
          {quotes.length === 0 && <p className="atlas-hint">Sin citas ancladas todavía. Selecciona un pasaje en la máquina de escribir y pulsa «Como cita».</p>}
          {quotes.map((q) => (
            <blockquote key={q.id} className="atlas-quote">
              «{q.quote}»
              <small>
                <OriginTag row={q} /> <SyncTag row={q} />
                {cards.length > 1 && (
                  <CardSelect cards={cards} kinds={contextKinds('mover_cita', e)} exclude={[e.id]} value="" label="Pasar la cita a otra ficha" placeholder="Pasar a otra ficha…" onChange={async (v) => {
                    if (!v) return
                    await atlasApi.moveEvidence(bookId, q.id, Number(v))
                    setMsg('Cita pasada a otra ficha. Puedes deshacerlo en Historial.')
                  }} />
                )}
                <button type="button" className="atlas-btn is-sm" onClick={async () => { await atlasApi.unlinkEvidence(bookId, q.id); setMsg('Cita quitada. Puedes deshacerlo en Historial.') }}>Quitar</button>
              </small>
            </blockquote>
          ))}
          <div className="atlas-subsec">Menciones del texto</div>
          {!seen?.quotes?.length && <p className="atlas-hint">El texto aún no la nombra (o falta «Leer libro»).</p>}
          {(seen?.quotes || []).slice(0, 5).map((q, i) => (
            <blockquote key={i} className="atlas-quote is-small">«{q.quote}»
              <small>cap. {q.chapter} · {q.title} · {q.method}
                <button type="button" className="atlas-btn is-sm" onClick={async () => {
                  try {
                    await atlasApi.addEvidence(bookId, 'entities', e.id, { writingId: q.writingId, start: q.start, end: q.end })
                    setMsg('Cita anclada: es tuya y sigue al pasaje si el texto cambia.')
                  } catch (err) { setMsg(err?.message || 'No se pudo anclar.') }
                }}>Anclar</button>
              </small>
            </blockquote>
          ))}
          {seen?.total > 5 && <p className="atlas-hint">Y {seen.total - 5} menciones más.</p>}
    </>
  )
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
          <form onSubmit={async (ev) => { ev.preventDefault(); if (name.trim() && name.trim() !== e.name) done(await atlasApi.updateEntity(bookId, e.id, { name: name.trim() }), 'Nombre guardado: ahora es tuyo.') }}>
            <input autoComplete="off" className="atlas-name atlas-name-edit" value={name} onChange={(ev) => setName(ev.target.value)} aria-label="Nombre de la ficha" maxLength={200}
              onBlur={async () => name.trim() && name.trim() !== e.name && done(await atlasApi.updateEntity(bookId, e.id, { name: name.trim() }), 'Nombre guardado: ahora es tuyo.')} />
          </form>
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
          <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
          <KindFields entity={e} cards={cards} onSave={async (body) => done(await atlasApi.updateEntity(bookId, e.id, body), 'Guardado: ahora es tuyo.')} />
          {e.kind === 'simbolo' && citasBlock}
          {e.kind === 'simbolo' && (
            <GeminiDraft label="Analizar símbolo con Gemini" run={(o) => atlasApi.geminiSymbol(bookId, e.id, o)} renderResult={SymbolResult}
              onAccept={async (r) => done(await atlasApi.updateEntity(bookId, e.id, { notes: [e.notes || '', symbolDraftText(r)].filter(Boolean).join('\n\n') }), 'Guardado en tus notas: ahora es tuyo.')} />
          )}
          {e.kind === 'personaje' && <CharacterGemini bookId={bookId} entity={e} />}
          <div className="atlas-sec">{e.kind === 'nota' ? 'Texto de la nota' : 'Notas del autor'}</div>
          <textarea className="atlas-notes" value={notes} onChange={(ev) => setNotes(ev.target.value)} onBlur={saveNotes} rows={Math.min(16, Math.max(4, Math.ceil(notes.length / 60)))} maxLength={20000} style={{ width: '100%' }} />
          <NoteMedia items={e.attrs?.adjuntos?.filter((m) => m.type !== 'imagen')} />
          <CardImages entity={e} onSave={async (attrs) => done(await atlasApi.updateEntity(bookId, e.id, { attrs }), 'Imágenes guardadas.')} />
          <div className="atlas-sec">Otros nombres</div>
          {(e.aliases || []).map((a) => (
            <div key={a.id} className="atlas-rel">
              {a.form} <OriginTag row={a} />
              <button type="button" className="atlas-btn is-sm" aria-label={`Quitar el nombre ${a.form}`}
                onClick={async () => { await atlasApi.removeAlias(bookId, a.id); setMsg(`«${a.form}» quitado. Puedes deshacerlo en Historial.`); onChanged?.() }}>Quitar</button>
            </div>
          ))}
          <form className="atlas-inbox-row" style={{ marginTop: 8 }} onSubmit={addAlias}>
            <input autoComplete="off" value={alias} onChange={(ev) => setAlias(ev.target.value)} placeholder="Otro nombre o apodo" aria-label="Añadir otro nombre" maxLength={200} />
            <button type="submit" className="atlas-btn" disabled={!alias.trim()}>Añadir</button>
          </form>
          <div className="atlas-sec">Relaciones</div>
          {relations.length === 0 && <p className="atlas-hint">Sin relaciones todavía.</p>}
          {relations.map((r) => (
            <RelationRow key={r.id} bookId={bookId} r={r} cfg={cfg} from={names[r.sourceId] || 'otra ficha'} to={names[r.targetId] || 'otra ficha'} onDone={setMsg} />
          ))}
          {cards.length > 1 && (
            <details className="atlas-more">
              <summary>Nueva relación desde «{e.name}»</summary>
              <RelationForm bookId={bookId} cards={cards} cfg={cfg} source={e.id} onDone={setMsg} />
            </details>
          )}
          {e.kind !== 'simbolo' && citasBlock}
          <p className="atlas-hint">{label('origin', 'author_written')}: lo escribiste tú. Lo que el Atlas propone espera tu confirmación.</p>
          <details className="atlas-more atlas-datos" open={e.kind === 'sin_asignar' || e.stage === 'semilla' || undefined}>
            <summary>Datos del Atlas</summary>
          <dl className="atlas-dl">
            <dt>Tipo</dt>
            <dd>
              <AtlasSelect aria-label="Tipo de ficha" value={e.kind} onChange={async (ev) => done(await atlasApi.updateEntity(bookId, e.id, { kind: ev.target.value }), 'Tipo guardado.')}>
                {values('entity_kind').map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
              </AtlasSelect>
            </dd>
            <dt>Etapa</dt>
            <dd>
              <AtlasSelect aria-label="Etapa" value={e.stage} onChange={async (ev) => done(await atlasApi.updateEntity(bookId, e.id, { stage: ev.target.value }), 'Etapa guardada.')}>
                {values('stage').map((k) => <option key={k} value={k}>{BASE_STAGE[k] || k}</option>)}
              </AtlasSelect>
              {(cfg.stages || []).some((x) => !x.hidden) && (
                <AtlasSelect aria-label="Etapa de trabajo" value={e.attrs?.etapaTrabajo || ''} onChange={async (ev) => {
                  const own = (cfg.stages || []).find((x) => x.key === ev.target.value)
                  done(await atlasApi.updateEntity(bookId, e.id, { attrs: { ...(e.attrs || {}), etapaTrabajo: ev.target.value || undefined }, ...(own ? { stage: own.base } : {}) }), 'Etapa de trabajo guardada.')
                }}>
                  <option value="">sin etapa propia</option>
                  {cfg.stages.filter((x) => !x.hidden || x.key === e.attrs?.etapaTrabajo).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                </AtlasSelect>
              )}
            </dd>
            {e.presence?.of ? (<><dt>Aparece</dt><dd>en {e.presence.writings} de {e.presence.of} escritos · {e.presence.mentions} {e.presence.mentions === 1 ? 'mención' : 'menciones'}</dd></>)
              : e.attrs?.apariciones ? (<><dt>Aparece</dt><dd>{e.attrs.apariciones} veces</dd></>) : null}
            {e.presence ? (<><dt>Enraizamiento</dt><dd title="lugares en el texto: menciones por regla y pasajes que anclaste">{e.presence.grounded ?? e.presence.mentions} · {e.presence.mentions} menciones, {e.presence.anchored || 0} citas ancladas</dd>
              <dt>Densidad</dt><dd title="fichas distintas unidas por una relación tuya o confirmada">{e.presence.density ?? 0}{e.presence.densityAll > (e.presence.density || 0) ? ` (${e.presence.densityAll} con las propuestas)` : ''}</dd></>) : null}
            <dt>Versión</dt>
            <dd>{e.version}</dd>
          </dl>
          <div className="atlas-actions">
            {e.stage === 'semilla' && (
              <button type="button" className="atlas-btn is-sm" onClick={async () => done(await atlasApi.updateEntity(bookId, e.id, { stage: 'activa' }), 'La semilla ya es una ficha activa.')}>
                Activar semilla
              </button>
            )}
            {e.kind === 'sin_asignar' && e.origin !== 'generated_unconfirmed' && (
              <AtlasSelect aria-label="Mover a una categoría" defaultValue="" onChange={async (ev) => ev.target.value && done(await atlasApi.act(bookId, 'entities', e.id, 'move', { kind: ev.target.value }), 'Movida.')}>
                <option value="" disabled>Mover a…</option>
                {values('entity_kind').filter((k) => k !== 'sin_asignar').map((k) => (
                  <option key={k} value={k}>{kindLabel(k)}</option>
                ))}
              </AtlasSelect>
            )}
            <button type="button" className="atlas-btn is-sm" onClick={() => act(e.locked ? 'unlock' : 'lock', e.locked ? 'Soltada: el Atlas puede proponer cambios en lo que no es tuyo.' : 'Fijada: el Atlas no la tocará.')}>
              {e.locked ? 'Soltar' : 'Fijar'}
            </button>
          </div>
          </details>
          <details className="atlas-more">
            <summary>Más</summary>
          {cards.length > 1 && (
            <details className="atlas-more">
              <summary>Unir con otra ficha</summary>
              <MergePanel bookId={bookId} keep={e} cards={cards} onDone={setMsg} />
            </details>
          )}
          <div className="atlas-actions">
            {sure ? (
              <>
                <span className="atlas-hint" style={{ margin: 0 }}>Se borra la ficha con sus otros nombres, citas y relaciones. Se puede deshacer en Historial.</span>
                <button type="button" className="atlas-btn is-sm is-danger" onClick={async () => { await atlasApi.deleteEntity(bookId, e.id); onClose?.() }}>Sí, borrar la ficha</button>
                <button type="button" className="atlas-btn is-sm" onClick={() => setSure(false)}>Cancelar</button>
              </>
            ) : (
              <button type="button" className="atlas-btn is-sm" onClick={() => setSure(true)}>Borrar la ficha</button>
            )}
          </div>
          </details>
        </div>
      </div>
    </article>
  )
}
