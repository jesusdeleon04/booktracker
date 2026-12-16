import { values } from '../../lib/atlas/vocab'
import { Method } from './Origin'
import AtlasSelect from './AtlasSelect'

const KIND = { personaje: 'Personaje', lugar: 'Lugar', tema: 'Tema', simbolo: 'Símbolo', nota: 'Nota', hito: 'Hito', idea: 'Idea', concepto: 'Concepto', sin_asignar: 'Sin asignar' }
const kindName = (k) => KIND[k] || k
const times = (n) => `${n} ${n === 1 ? 'vez' : 'veces'}`

/**
 * What the Atlas measured about one proposal, as data for a mechanical description (no prose is written here:
 * every sentence is a template filled with counts, labels and the quotes of the text).
 */
export function proposalFacts(e) {
  const a = e?.attrs || {}
  const tipo = a.tipo || null
  const p = e?.presence || null
  const mentions = p?.mentions || a.apariciones || 0
  const writings = p?.writings ?? a.escritos
  const of = p?.of ?? a.deEscritos
  const where = writings != null && of ? ` en ${writings} de ${of} escritos` : ''
  const facts = {
    unconfirmed: e?.origin === 'generated_unconfirmed',
    kind: e?.kind,
    suggested: tipo ? tipo.kind || null : e?.kind !== 'sin_asignar' ? e?.kind : null,
    confidence: tipo?.confianza || null,
    method: tipo?.method || e?.method || null,
    why: tipo?.motivo || null,
    rule: a.regla || null,
    count: a.marca ? '' : mentions ? `${times(mentions)}${where}` : where ? `0 veces${where}` : '', // a milestone is a sentence, not a name
    first: a.primera?.quote || '',
    signal: tipo?.cita && tipo.cita !== a.primera?.quote ? tipo.cita : '',
    mark: a.marca || null,
    chapter: a.capitulo || null,
  }
  return facts
}

/** The description of a proposal (card and list): why, how, how often, where, and the quick actions. */
export function ProposalNote({ entity, onConfirm, onKind, onDismiss, compact = false }) {
  const f = proposalFacts(entity)
  if (!f.unconfirmed) return null
  const head = f.suggested
    ? `${kindName(f.suggested)} sugerido${f.confidence ? ` · confianza ${f.confidence}` : ''}`
    : `Sin tipo${f.confidence === 'baja' ? ' · señal débil' : ''}`
  return (
    <div className={`atlas-proposal${compact ? ' is-compact' : ''}`} aria-label={`Propuesta: ${entity.name}`}>
      <div className="atlas-proposal-head">
        <b>{head}</b>
        {f.method && <Method value={f.method} />}
        {f.count && <span className="atlas-hint" style={{ margin: 0 }}>{f.count}</span>}
      </div>
      {f.why && <p className="atlas-proposal-why">Por qué: {f.why}</p>}
      {f.rule && <p className="atlas-proposal-rule">Cómo se encontró: {f.rule}.</p>}
      {f.first && <blockquote className="atlas-quote is-small">«{f.first}»<small>{f.mark ? `marca «${f.mark}»${f.chapter ? ` · ${f.chapter}` : ''}` : 'primera aparición'}</small></blockquote>}
      {!compact && f.signal && <blockquote className="atlas-quote is-small">«{f.signal}»<small>la señal del tipo</small></blockquote>}
      <div className="atlas-actions" style={{ marginTop: 6 }}>
        <button type="button" className="atlas-btn is-primary is-sm" onClick={() => onConfirm?.(entity)}>
          {f.suggested ? `Confirmar como ${kindName(f.suggested).toLowerCase()}` : 'Confirmar'}
        </button>
        <AtlasSelect aria-label={`Editar tipo de ${entity.name}`} value="" onChange={(ev) => ev.target.value && onKind?.(entity, ev.target.value)}>
          <option value="" disabled>Editar tipo…</option>
          {values('entity_kind').filter((k) => k !== 'sin_asignar' && k !== entity.kind).map((k) => (
            <option key={k} value={k}>{kindName(k)}</option>
          ))}
        </AtlasSelect>
        <button type="button" className="atlas-btn is-sm" onClick={() => onDismiss?.(entity)}>Descartar</button>
      </div>
    </div>
  )
}
