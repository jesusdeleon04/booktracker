import { useEffect, useState } from 'react'
import { PoemCard, useJurisdiction } from './PoetryBits'
import { api } from '../../lib/api'
import { LANG_NAME } from '../../lib/poetry'

const ERAS = [
  ['antigua', 'Antigüedad'], ['medieval', 'Edad Media'], ['xvi-xvii', 'Siglos XVI–XVII'], ['xviii', 'Siglo XVIII'],
  ['xix', 'Siglo XIX'], ['xx', 'Siglo XX'],
]

/**
 * Search among the poems the library already holds (no network), with filters
 * by form, period, country and language.
 */
export default function IndexSearch({ q, lang, era: eraFromQuery, ready, savedPids, forms }) {
  const [j] = useJurisdiction()
  const [filters, setFilters] = useState({ form: '', era: '', country: '', lang: '' })
  const [data, setData] = useState(null)
  const [limit, setLimit] = useState(6)
  const era = filters.era || eraFromQuery
  const language = filters.lang || lang
  const filtering = Object.values(filters).some(Boolean)

  useEffect(() => {
    if (!ready) return
    const ctrl = new AbortController()
    api
      .get('/poetry/search', { source: 'index', q, lang: language, form: filters.form, era, country: filters.country, limit, j }, { signal: ctrl.signal })
      .then(setData)
      .catch(() => {})
    return () => ctrl.abort()
  }, [q, language, filters.form, filters.country, era, ready, limit, j])

  // Nothing stored yet and nobody filtering: stay out of the way.
  if (!data || (!data.total && !filtering)) return null
  const select = (key, label, options) => (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select className="field h-9 w-auto rounded-full py-0 text-sm" value={filters[key]} onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value }))}>
        <option value="">{label}</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <section className="mb-12">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-2xl">Ya en la biblioteca</h2>
        <span className="font-mono text-[11px] text-ink-3">{data.total} resultados</span>
      </div>
      <p className="mb-3 text-sm text-ink-3">Poemas que ya se han abierto aquí; se buscan sin conectar con las fuentes. La forma es una estimación.</p>
      <div className="mb-4 flex flex-wrap gap-2">
        {select('form', 'Cualquier forma', Object.entries(forms))}
        {select('era', 'Cualquier época', ERAS)}
        {data.countries?.length > 0 && select('country', 'Cualquier país', data.countries.map((c) => [c, c]))}
        {select('lang', 'Cualquier idioma', Object.entries(LANG_NAME))}
      </div>
      {data.items.length ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.items.map((it, i) => (
              <PoemCard key={it.id} item={it} index={i} saved={savedPids.has(it.id)} />
            ))}
          </div>
          {data.next != null && limit < 24 && (
            <div className="mt-5 text-center">
              <button className="btn" onClick={() => setLimit(24)}>
                Ver más
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="text-sm text-ink-3">Nada guardado todavía con esos filtros. Abre algún poemario y vuelve.</p>
      )}
    </section>
  )
}
