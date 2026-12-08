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
  return (
    <section className="atlas-tray" aria-label="Bandeja de hallazgos">
      <div className="atlas-seg" role="group" aria-label="Filtro">
        {FILTERS.map(([k, t]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {t}
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="atlas-hint">No hay hallazgos aquí.</p>}
      {shown.map((f) => (
        <article key={f.id} className={`atlas-finding is-${f.severity}`}>
          <header>
            <span className="atlas-eyebrow">{f.code.replace(/_/g, ' ')}</span>
            <Method value={f.method} />
            {f.status === 'pospuesto' && <span className="atlas-method">pospuesto</span>}
          </header>
          <p>{f.message}</p>
          {(f.evidence || []).filter((q) => q.quote).map((q, i) => (
            <blockquote key={i} className="atlas-quote">
              {q.quote}
            </blockquote>
          ))}
          <div className="atlas-actions">
            <button type="button" className="atlas-btn is-primary" onClick={() => onAct?.(f, 'accept')}>Aceptar</button>
            {(f.entityIds || []).length > 0 && (
              <button type="button" className="atlas-btn" onClick={() => onEdit?.(f.entityIds[0])}>Editar</button>
            )}
            <button type="button" className="atlas-btn" onClick={() => onAct?.(f, 'postpone')}>Posponer</button>
            <button type="button" className="atlas-btn" onClick={() => onAct?.(f, 'dismiss')}>Descartar</button>
          </div>
        </article>
      ))}
    </section>
  )
}

/** The orphans tray: quotes whose passage changed, went to the trash, left the book or was deleted. */
export function OrphansTray({ orphans, onAct }) {
  if (!orphans.length) return <p className="atlas-hint">Todas las citas están en su sitio.</p>
  return (
    <section className="atlas-tray" aria-label="Bandeja de huérfanos">
      {orphans.map((o) => (
        <article key={o.id} className="atlas-finding">
          <header>
            <span className="atlas-sync">{label('sync_state', o.syncState)}</span>
          </header>
          <blockquote className="atlas-quote">{o.quote}</blockquote>
          <div className="atlas-actions">
            <button type="button" className="atlas-btn" onClick={() => onAct?.(o, 'keep')}>Conservar como canon libre</button>
            <button type="button" className="atlas-btn" onClick={() => onAct?.(o, 'unlink')}>Desvincular</button>
          </div>
        </article>
      ))}
    </section>
  )
}
