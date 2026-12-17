import { useState } from 'react'

export const RINGS = [['variants', 'Variantes'], ['field', 'Campo semántico'], ['exclude', 'No confundir con']]

/** One term from a ring to another, or out of the family (to = null). */
export function moveTerm(family, term, from, to) {
  const next = { ...family }
  if (from) next[from] = (next[from] || []).filter((t) => t !== term)
  if (to) next[to] = [...(next[to] || []).filter((t) => t !== term), term]
  return next
}

/**
 * A semantic family as a cluster: the central word and its terms around it. Drag a term from one zone to another, tap it to
 * move or remove it, write in a zone to add. Every change is saved as the author's.
 */
export default function FamilyCluster({ family, onChange }) {
  const [open, setOpen] = useState(null)
  const [held, setHeld] = useState(null)
  const change = (term, from, to) => {
    setOpen(null)
    if (from !== to) onChange(moveTerm(family, term, from, to))
  }
  const release = (e) => {
    if (!held) return
    setHeld(null)
    const zone = document.elementFromPoint?.(e.clientX, e.clientY)?.closest('[data-ring]')
    if (zone && zone.dataset.family === family.key && zone.dataset.ring !== held.ring) change(held.term, held.ring, zone.dataset.ring)
  }
  return (
    <div className="atlas-cluster" role="group" aria-label={`Racimo de ${family.label}`} onPointerUp={release} onPointerLeave={() => setHeld(null)}>
      <div className="atlas-cluster-core">{family.canonical}</div>
      {RINGS.map(([ring, title]) => (
        <div key={ring} className={`atlas-cluster-zone is-${ring}`} data-ring={ring} data-family={family.key}>
          <span className="atlas-eyebrow">{title}</span>
          <div className="atlas-cluster-terms">
            {(family[ring] || []).map((term) => {
              const mine = open?.term === term && open.ring === ring
              return (
                <span key={term} className="atlas-cluster-item">
                  <button type="button" className="atlas-cluster-term" aria-expanded={mine} aria-label={`${title}: ${term}`}
                    onPointerDown={(e) => { e.target.releasePointerCapture?.(e.pointerId); setHeld({ term, ring }) }} onClick={() => setOpen(mine ? null : { term, ring })}>{term}</button>
                  {mine && (
                    <span className="atlas-cluster-menu">
                      {RINGS.filter(([r]) => r !== ring).map(([r, t]) => <button key={r} type="button" className="atlas-btn is-sm" onClick={() => change(term, ring, r)}>A {t.toLowerCase()}</button>)}
                      <button type="button" className="atlas-btn is-sm" onClick={() => change(term, ring, null)}>Separar</button>
                    </span>
                  )}
                </span>
              )
            })}
            <form aria-label={`Añadir a ${title.toLowerCase()} de ${family.label}`} onSubmit={(e) => {
              e.preventDefault()
              const form = e.currentTarget
              const term = form.elements.namedItem('term').value.trim()
              if (!term) return
              form.reset()
              onChange(moveTerm(family, term, null, ring))
            }}>
              <input autoComplete="off" name="term" maxLength={60} placeholder="+ palabra" aria-label={`Palabra nueva en ${title.toLowerCase()} de ${family.label}`} />
            </form>
          </div>
        </div>
      ))}
    </div>
  )
}
