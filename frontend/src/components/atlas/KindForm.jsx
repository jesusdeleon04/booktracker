import { KIND_FIELDS } from '../../lib/atlas/kinds'
import CardSelect from './CardSelect'

/**
 * The one form of a kind of card (lib/atlas/kinds.KIND_FIELDS): the «esencial» fields, then the rest folded under «Más
 * detalles». Controlled: `values` ({key: text}) and `onChange(key, value)`. With `onCommit(field, value)` it also reports
 * when the author leaves a field (or picks a card), which is how a card saves as it goes. Used by the card (KindFields), the
 * drawer's coding strip (`variant="drawer"`) and «Nueva ficha». Every field is the author's and optional.
 */
export default function KindForm({ kind, values = {}, onChange, onCommit, cards = [], exclude = [], variant = 'atlas', skip = [], idPrefix = 'kf' }) {
  const fields = (KIND_FIELDS[kind] || []).filter((f) => !skip.includes(f.key))
  const essential = fields.filter((f) => f.group !== 'mas')
  const more = fields.filter((f) => f.group === 'mas')
  if (!fields.length) return null
  const drawer = variant === 'drawer'
  const cls = drawer ? 'atlas-drawer-field' : ''
  const val = (f) => values[f.key] ?? ''
  const one = (f) => {
    const id = `${idPrefix}-${kind}-${f.key}`
    let control
    if (f.card) {
      control = (
        <div className="atlas-kindform-card">
          <span className="atlas-kindform-label">{f.label}</span>
          <CardSelect cards={cards} kinds={f.card.length ? f.card : null} exclude={exclude} value={String(val(f) || '')} label={f.label} placeholder="ninguno"
            className={cls} onChange={(v) => { onChange?.(f.key, v); onCommit?.(f, v) }} />
        </div>
      )
    } else if (f.area) {
      control = (
        <label htmlFor={id}>{f.label}
          <textarea id={id} className={cls} rows={drawer ? 2 : 3} maxLength={4000} value={val(f)} placeholder={f.hint}
            onChange={(e) => onChange?.(f.key, e.target.value)} onBlur={(e) => onCommit?.(f, e.target.value.trim())} />
        </label>
      )
    } else {
      control = (
        <label htmlFor={id}>{f.label}
          <input autoComplete="off" id={id} className={cls} type={f.number ? 'number' : 'text'} step={f.number ? '0.1' : undefined} maxLength={300} value={val(f)} placeholder={f.hint}
            onChange={(e) => onChange?.(f.key, e.target.value)} onBlur={(e) => onCommit?.(f, e.target.value.trim())} />
        </label>
      )
    }
    return <div key={f.key} className="atlas-kindfield">{control}</div>
  }
  return (
    <div className={`atlas-kindform is-${variant}`}>
      {essential.map(one)}
      {more.length > 0 && (
        <details className="atlas-more atlas-kindform-more" open={more.some((f) => String(val(f)) !== '') || undefined}>
          <summary>Más detalles</summary>
          {more.map(one)}
        </details>
      )}
    </div>
  )
}
