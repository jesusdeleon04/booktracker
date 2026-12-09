import { useEffect, useMemo, useState } from 'react'
import { KIND_LABEL, filterCards, kindsLabel } from '../../lib/atlas/kinds'

/**
 * Ajuste 1 · the one selector of an existing card in the Atlas: it shows first the cards of the kinds its place asks for
 * (lib/atlas/kinds.contextKinds), says which, and lets the author switch to every card («Mostrar todas») or search.
 * Controlled (`value` + `onChange`) or inside a form (`name`, read with FormData / elements).
 */
export default function CardSelect({ cards = [], kinds = null, value, defaultValue, onChange, name, label, placeholder = 'Elige una ficha…',
  exclude = [], search = null, className = '', extra = null, required = false }) {
  const [all, setAll] = useState(false)
  const [query, setQuery] = useState('')
  const key = (kinds || []).join(',')
  useEffect(() => setAll(false), [key])
  const shown = useMemo(() => filterCards(cards, { kinds, all, query, exclude }), [cards, key, all, query, exclude.join(',')]) // eslint-disable-line react-hooks/exhaustive-deps
  const withSearch = search ?? cards.length > 12
  const restricted = !!kinds?.length
  const hidden = restricted && !all ? filterCards(cards, { all: true, query, exclude }).length - shown.length : 0
  const selectProps = value !== undefined ? { value, onChange: (e) => onChange?.(e.target.value) } : { defaultValue, onChange: (e) => onChange?.(e.target.value) }
  return (
    <span className={`atlas-cardselect ${className}`} data-kinds={restricted && !all ? key : 'todas'}>
      {withSearch && (
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar…" aria-label={`Buscar en ${label}`} />
      )}
      <select name={name} aria-label={label} required={required} {...selectProps}>
        <option value="">{placeholder}</option>
        {extra}
        {shown.map((c) => <option key={c.id} value={c.id}>{c.name}{all || !restricted || kinds.length > 1 ? ` · ${KIND_LABEL[c.kind] || c.kind}` : ''}</option>)}
      </select>
      {restricted && (
        <span className="atlas-cardselect-kinds">
          <small>{all ? 'todos los tipos' : `solo ${kindsLabel(kinds).toLowerCase()}`}</small>
          {(all || hidden > 0) && (
            <button type="button" className="atlas-cardselect-all" onClick={() => setAll(!all)} aria-pressed={all}>
              {all ? `Solo ${kindsLabel(kinds).toLowerCase()}` : `Mostrar todas (${hidden} más)`}
            </button>
          )}
        </span>
      )}
    </span>
  )
}
