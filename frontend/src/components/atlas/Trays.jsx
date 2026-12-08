import { useMemo, useState } from 'react'
import { label } from '../../lib/atlas/vocab'
import { Method } from './Origin'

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
 * The findings tray: each finding says its method and quotes the text. Nothing changes until the author acts:
 * Aceptar (seen, it leaves), Editar (opens the card), Posponer, Descartar (does not come back while the
 * passage stays the same).
 */
export function FindingsTray({ findings, entities = {}, onAct, onEdit }) {
  const [filter, setFilter] = useState('todo')
  const shown = useMemo(() => filterFindings(findings, filter, entities), [findings, filter, entities])
  const pending = findings.filter((f) => f.status !== 'pospuesto').length
  const later = findings.length - pending
  return (
    <section aria-label="Bandeja de hallazgos">
      <p className="atlas-lead">Son pistas calculadas con reglas, conteos y heurísticas en tu equipo. El Atlas no entiende tu texto: nada cambia hasta que decides.</p>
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
      {shown.map((f) => (
        <article key={f.id} className={`atlas-find is-${f.severity}`}>
          <div className="meta">
            <Method value={f.method} />
            <span className="atlas-eyebrow">{f.code.replace(/_/g, ' ')}</span>
            {f.status === 'pospuesto' && <span className="atlas-method">pospuesto</span>}
          </div>
          <h4>{f.message}</h4>
          {(f.evidence || []).filter((q) => q.quote).map((q, i) => (
            <div key={i} className="ev2">«{q.quote}»</div>
          ))}
          <div className="atlas-actions" style={{ marginTop: 0 }}>
            <button type="button" className="atlas-btn is-primary is-sm" onClick={() => onAct?.(f, 'accept')}>Aceptar</button>
            {(f.entityIds || []).length > 0 && (
              <button type="button" className="atlas-btn is-sm" onClick={() => onEdit?.(f.entityIds[0])}>Editar</button>
            )}
            <button type="button" className="atlas-btn is-sm" onClick={() => onAct?.(f, 'postpone')}>Posponer</button>
            <button type="button" className="atlas-btn is-sm" onClick={() => onAct?.(f, 'dismiss')}>Descartar</button>
          </div>
        </article>
      ))}
    </section>
  )
}

/** The orphans tray: quotes whose passage changed, went to the trash, left the book or was deleted. */
export function OrphansTray({ orphans, onAct }) {
  if (!orphans.length) return <p className="atlas-empty">Todas las citas están en su sitio.</p>
  return (
    <section aria-label="Bandeja de huérfanos">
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
    </section>
  )
}
