import { Feather, Landmark } from 'lucide-react'
import { lifespan } from '../../lib/poetry'

/**
 * How a poet is labelled everywhere poets are listed. `kind` is "classic" (the catalogue: Wikidata, public
 * sources) or "user" (a reader of Lectio who published a poem in the poetry selection).
 * The whole distinction lives here and in the `.poet-seal` rules of styles.css.
 */
export const POET_KINDS = {
  classic: { label: 'Clásico', Icon: Landmark },
  user: { label: 'Poeta de Lectio', Icon: Feather },
}

export function PoetSeal({ poet, className = '' }) {
  const kind = poet?.kind === 'user' ? 'user' : 'classic'
  const { label, Icon } = POET_KINDS[kind]
  const years = kind === 'classic' ? lifespan(poet) : ''
  return (
    <span className={`poet-seal ${className}`} data-kind={kind}>
      <Icon size={kind === 'user' ? 13 : 11} aria-hidden="true" />
      {label}
      {years ? <span className="opacity-70">· {years}</span> : null}
    </span>
  )
}
