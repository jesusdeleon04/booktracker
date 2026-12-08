import { label, originLabel } from '../../lib/atlas/vocab'

const MARK = { author_written: 'm', generated_confirmed: 'c', generated_unconfirmed: 'g' }

/** Where a datum comes from, always visible: the exact labels of vocab.json. */
export function OriginTag({ row }) {
  if (!row?.origin) return null
  return <span className={`atlas-origin is-${MARK[row.origin] || 'g'}`}>{originLabel(row)}</span>
}

/** The anchor's state, only when it says something («El pasaje cambió», «Sin escrito de origen»…). */
export function SyncTag({ row }) {
  const text = label('sync_state', row?.syncState)
  return text ? <span className="atlas-sync">{text}</span> : null
}

export function OriginLegend() {
  return (
    <div className="atlas-legend" aria-label="Origen de cada dato">
      <span className="atlas-eyebrow">Origen</span>
      {['generated_unconfirmed', 'generated_confirmed', 'author_written'].map((o) => (
        <OriginTag key={o} row={{ origin: o }} />
      ))}
    </div>
  )
}

/** The method of a finding or a datum, in Courier Prime. */
export function Method({ value }) {
  if (!value) return null
  return <span className="atlas-method">{label('method', value) || value}</span>
}
