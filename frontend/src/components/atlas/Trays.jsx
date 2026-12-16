import { BasisLegend, EvidenceList } from './Basis'
import { useMemo, useState } from 'react'
import { label, values } from '../../lib/atlas/vocab'
import { Method } from './Origin'
import AtlasSelect from './AtlasSelect'
import Board from './Board'

const LINKS = ['posible_relacion', 'vinculo_nuevo']
const FILTERS = [
  ['todo', 'Todo'],
  ['mio', 'Solo lo mío y confirmado'],
  ['sin', 'Sin confirmar'],
]

/** Which findings a filter keeps: findings concern data; «mine» = about cards that are confirmed or the author's. */
export function filterFindings(findings, filter, entities = {}) {
  if (filter === 'todo') return findings
  const confirmed = (f) => (f.entityIds || []).length > 0 && f.entityIds.every((id) => entities[id] && entities[id].origin !== 'generated_unconfirmed')
  return findings.filter((f) => (filter === 'mio' ? confirmed(f) : !confirmed(f)))
}

/**
 * The findings tray: each finding says its method and quotes the text. Nothing changes until the author acts.
 * The accept button says what it does (Bloque 3: Fusionar, Crear la relación, Confirmar la causa, Activar la semilla…
 * or «Dar por visto» when there is no automatic consequence); Editar opens the card; Posponer; Descartar (does not come
 * back while the passage stays the same).
 */
export function FindingsTray({ findings, entities = {}, onAct, onEdit }) {
  const [filter, setFilter] = useState('todo')
  const [types, setTypes] = useState({})
  const shown = useMemo(() => filterFindings(findings, filter, entities), [findings, filter, entities])
  const pending = findings.filter((f) => f.status !== 'pospuesto').length
  const later = findings.length - pending
  return (
    <section aria-label="Bandeja de hallazgos">
      <p className="atlas-lead">Son pistas calculadas con reglas, conteos y heurísticas en tu equipo. El Atlas no entiende tu texto: nada cambia hasta que decides.</p>
      <BasisLegend />
      <p className="atlas-hint">Lo que aceptas o descartas queda en Historial y se puede deshacer allí.</p>
      <p className="atlas-hint">Orden: primero los avisos y sugerencias (tus reglas, contradicciones, posibles alias o figuras), luego los datos; los conectores sueltos entre fichas de poco peso van al final.</p>
      <div className="atlas-fcount">
        <span><b>{pending}</b>pendientes</span>
        <span><b>{later}</b>pospuestos</span>
      </div>
      <div className="atlas-seg" role="group" aria-label="Filtro">
        {FILTERS.map(([k, t]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {t}
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="atlas-hint">No hay hallazgos aquí.</p>}
      {shown.length > 0 && <Board title="Hallazgos"><div className="atlas-notes-grid is-wide">
      {shown.map((f) => (
        <article key={f.id} className={`atlas-find is-${f.severity}`}>
          <div className="meta">
            <Method value={f.method} />
            <span className="atlas-eyebrow">{f.code.replace(/_/g, ' ')}</span>
            {f.status === 'pospuesto' && <span className="atlas-method">pospuesto</span>}
          </div>
          <h4>{f.message}</h4>
          <EvidenceList evidence={f.evidence} />
          {f.evidence?.[0]?.senales?.length > 0 && (
            <ul className="atlas-signals" aria-label="Desglose de señales">
              {f.evidence[0].senales.map((s, i) => <li key={i}><b>+{s.points}</b> {s.detail}</li>)}
            </ul>
          )}
          {f.acceptEffect && <p className="atlas-hint" style={{ margin: '0 0 6px' }}>Al pulsar «{f.acceptLabel}»: {f.acceptEffect}</p>}
          <div className="atlas-actions" style={{ marginTop: 0 }}>
            {LINKS.includes(f.code) && (
              <AtlasSelect aria-label={`Tipo de relación para ${f.code.replace(/_/g, ' ')}`} value={types[f.id] || 'coaparece'} onChange={(ev) => setTypes((t) => ({ ...t, [f.id]: ev.target.value }))}>
                {values('relation_type').map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
              </AtlasSelect>
            )}
            <button type="button" className="atlas-btn is-primary is-sm" onClick={() => onAct?.(f, 'accept', LINKS.includes(f.code) ? { type: types[f.id] || 'coaparece' } : undefined)}>
              {f.acceptLabel || 'Aceptar'}
            </button>
            {(f.entityIds || []).length > 0 && (
              <button type="button" className="atlas-btn is-sm" onClick={() => onEdit?.(f.entityIds[0])}>Editar</button>
            )}
            <button type="button" className="atlas-btn is-sm" onClick={() => onAct?.(f, 'postpone')}>Posponer</button>
            <button type="button" className="atlas-btn is-sm" onClick={() => onAct?.(f, 'dismiss')}>Descartar</button>
          </div>
        </article>
      ))}
      </div></Board>}
    </section>
  )
}

/** The orphans tray: quotes whose passage changed, went to the trash, left the book or was deleted. */
export function OrphansTray({ orphans, onAct }) {
  if (!orphans.length) return <p className="atlas-empty">Todas las citas están en su sitio.</p>
  return (
    <section aria-label="Bandeja de huérfanos">
      <Board title="Citas huérfanas"><div className="atlas-notes-grid is-wide">
      {orphans.map((o) => (
        <article key={o.id} className="atlas-find is-aviso">
          <div className="meta">
            <span className="atlas-sync">{label('sync_state', o.syncState)}</span>
          </div>
          <div className="ev2">«{o.quote}»</div>
          <div className="atlas-actions" style={{ marginTop: 0 }}>
            <button type="button" className="atlas-btn is-sm" onClick={() => onAct?.(o, 'keep')}>Conservar como canon libre</button>
            <button type="button" className="atlas-btn is-sm" onClick={() => onAct?.(o, 'unlink')}>Desvincular</button>
          </div>
        </article>
      ))}
      </div></Board>
    </section>
  )
}
