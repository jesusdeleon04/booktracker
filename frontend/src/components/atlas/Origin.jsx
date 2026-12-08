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
      <b>ORIGEN</b>
      {['generated_unconfirmed', 'generated_confirmed', 'author_written'].map((o) => (
        <OriginTag key={o} row={{ origin: o }} />
      ))}
    </div>
  )
}

/** The method of a finding or a datum, in Courier Prime. */
export function Method({ value }) {
  if (!value) return null
  return <span className={`atlas-pill is-${value}`}>{label('method', value) || value}</span>
}

/** Which layers a view shows: everything, only what is the author's or confirmed, or only what is generated. */
export const LAYERS = [
  ['todo', 'Todo'],
  ['mio', 'Lo mío'],
  ['gen', 'Solo generado'],
]

export function inLayer(row, layer) {
  if (!row || layer === 'todo' || !layer) return true
  const generated = row.origin === 'generated_unconfirmed'
  return layer === 'gen' ? generated : !generated
}

export function LayerFilter({ value, onChange }) {
  return (
    <div className="atlas-seg is-solid" role="group" aria-label="Capas">
      {LAYERS.map(([k, t]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange?.(k)}>
          {t}
        </button>
      ))}
    </div>
  )
}
