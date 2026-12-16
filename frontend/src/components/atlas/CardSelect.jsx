import { useEffect, useMemo, useState } from 'react'
import { KIND_LABEL, KIND_ORDER, filterCards, kindsLabel } from '../../lib/atlas/kinds'
import AtlasSelect from './AtlasSelect'

/**
 * Ajuste 1 · the one selector of an existing card in the Atlas: it shows first the cards of the kinds its place asks for
 * (lib/atlas/kinds.contextKinds), says which, and lets the author switch to every card («Mostrar todas»). The panel
 * (AtlasSelect) groups the cards by kind and searches by name or other names.
 * Controlled (`value` + `onChange`) or inside a form (`name`, read with FormData / elements).
 */
export default function CardSelect({ cards = [], kinds = null, value, defaultValue, onChange, name, label, placeholder = 'Elige una ficha…',
  exclude = [], className = '', extra = null, required = false }) {
  const [all, setAll] = useState(false)
  const key = (kinds || []).join(',')
  useEffect(() => setAll(false), [key])
  const shown = useMemo(() => filterCards(cards, { kinds, all, exclude }), [cards, key, all, exclude.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const restricted = !!kinds?.length
  const hidden = restricted && !all ? filterCards(cards, { all: true, exclude }).length - shown.length : 0
  const selectProps = value !== undefined ? { value, onChange: (e) => onChange?.(e.target.value) } : { defaultValue, onChange: (e) => onChange?.(e.target.value) }
  const more = restricted && (all || hidden > 0) && (
    <button type="button" className="atlas-cardselect-all" onClick={() => setAll(!all)} aria-pressed={all}>
      {all ? `Solo ${kindsLabel(kinds).toLowerCase()}` : `Mostrar todas (${hidden} más)`}
    </button>
  )
  return (
    <span className={`atlas-cardselect ${className}`} data-kinds={restricted && !all ? key : 'todas'}>
      <AtlasSelect name={name} aria-label={label} required={required} {...selectProps}
        footer={more && <>{all ? 'Todos los tipos. ' : `Solo ${kindsLabel(kinds).toLowerCase()}. `}{more}</>}>
        <option value="">{placeholder}</option>
        {extra}
        {shown.map((c) => (
          <option key={c.id} value={c.id} data-name={c.name} data-group={KIND_LABEL[c.kind] || c.kind} data-order={KIND_ORDER.indexOf(c.kind)}
            data-alias={(c.aliases || []).map((a) => a.form).join(' ')}>
            {c.name}{all || !restricted || kinds.length > 1 ? ` · ${KIND_LABEL[c.kind] || c.kind}` : ''}
          </option>
        ))}
      </AtlasSelect>
      {restricted && (
        <span className="atlas-cardselect-kinds">
          <small>{all ? 'todos los tipos' : `solo ${kindsLabel(kinds).toLowerCase()}`}</small>
          {more}
        </span>
      )}
    </span>
  )
}
