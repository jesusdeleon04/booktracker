/** Retos de lectura: agrupación del tablero (sin red, para poder probarla). */

export const BLOCKS = [
  { key: 'active', state: 'active' },
  { key: 'available', state: null },
  { key: 'paused', state: 'paused' },
  { key: 'done', state: 'done' },
]

/**
 * Cuatro bloques (En curso · Por empezar · En pausa · Sellados), cada uno agrupado por rama.
 * Respeta el orden de las ramas y el del catálogo; los bloques vacíos no aparecen.
 */
export function groupChallenges(challenges, branches) {
  return BLOCKS.map(({ key, state }) => {
    const inBlock = challenges.filter((c) => (c.state ?? null) === state)
    const groups = branches
      .map((b) => ({ branch: b, items: inBlock.filter((c) => c.branch === b.key) }))
      .filter((g) => g.items.length)
    return { key, count: inBlock.length, groups }
  }).filter((b) => b.count)
}

/** Fecha corta en español para «Sellado el …». */
export function sealDate(iso) {
  if (!iso) return ''
  const d = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : `${iso}Z`)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })
}
