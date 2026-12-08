// The celestial chart of the Atlas cover: seven spheres around the work, geometry only (pure, tested).
//
// The seven categories of the sketches, each a door to a part of the Atlas. Their place on the chart is not
// decoration: the radius of each orbit grows with how much the category holds (log scale), so a book rich in
// places shows its places further out, on a wider orbit; the angle follows the order of a heptagon.

export const CATEGORIES = [
  { key: 'personajes', title: 'Personajes', hint: 'Quién habita la historia', kinds: ['personaje'], view: 'lista' },
  { key: 'relaciones', title: 'Relaciones', hint: 'Vínculos y tensiones', kinds: [], view: 'constelacion' },
  { key: 'cronologia', title: 'Cronología', hint: 'Qué pasó y cuándo', kinds: ['hito'], view: 'cronologia' },
  { key: 'lugares', title: 'Lugares', hint: 'Dónde ocurre todo', kinds: ['lugar'], view: 'lista' },
  { key: 'temas', title: 'Temas', hint: 'Ideas que se repiten', kinds: ['tema', 'idea', 'concepto'], view: 'lista' },
  { key: 'notas', title: 'Notas', hint: 'Apuntes sueltos y buzón', kinds: ['nota', 'sin_asignar'], view: 'lista' },
  { key: 'simbolos', title: 'Símbolos', hint: 'Imágenes con carga propia', kinds: ['simbolo'], view: 'lista' },
]

/** How many items each category holds, from the book's summary (byKind + relations + order). */
export function categoryCounts(summary) {
  const by = summary?.byKind || {}
  const out = {}
  for (const c of CATEGORIES) {
    if (c.key === 'relaciones') out[c.key] = summary?.relations || 0
    else out[c.key] = c.kinds.reduce((n, k) => n + (by[k] || 0), 0)
  }
  return out
}

/** Positions of the seven spheres on a chart of `size` (square). -> [{ ...category, x, y, r, angle, count }] */
export function spherePositions(counts, size = 460) {
  const cx = size / 2
  const cy = size / 2
  const max = Math.max(1, ...CATEGORIES.map((c) => counts[c.key] || 0))
  const inner = size * 0.22
  const outer = size * 0.4
  return CATEGORIES.map((c, i) => {
    const n = counts[c.key] || 0
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / CATEGORIES.length
    const orbit = inner + (outer - inner) * (Math.log1p(n) / Math.log1p(max))
    return { ...c, count: n, angle, orbit, x: cx + orbit * Math.cos(angle), y: cy + orbit * Math.sin(angle), r: 5 + Math.min(9, Math.log1p(n) * 2) }
  })
}

/** The heptagram {7/2} joining the spheres: the engraved figure behind them. */
export function heptagram(points) {
  return points.map((p, i) => [p, points[(i + 2) % points.length]])
}

/** Graduation ticks of the outer ring: every 10°, longer every 30°. */
export function ticks(size = 460, every = 10) {
  const c = size / 2
  const r1 = size * 0.46
  const out = []
  for (let a = 0; a < 360; a += every) {
    const r2 = a % 30 ? r1 + size * 0.012 : r1 + size * 0.028
    const rad = (a * Math.PI) / 180
    out.push({ x1: c + r1 * Math.cos(rad), y1: c + r1 * Math.sin(rad), x2: c + r2 * Math.cos(rad), y2: c + r2 * Math.sin(rad), major: a % 30 === 0 })
  }
  return out
}

/** Deterministic star layers (seeded): 3 layers with growing size and parallax. */
export function starLayers(seed = 7, perLayer = [140, 70, 24]) {
  let s = seed >>> 0
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  return perLayer.map((n, layer) =>
    Array.from({ length: n }, () => ({ x: rnd() * 100, y: rnd() * 100, r: 0.4 + layer * 0.35 + rnd() * 0.4, o: 0.25 + rnd() * 0.5 })),
  )
}

