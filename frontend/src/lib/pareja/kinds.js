import { BookHeart, Camera, Film, Flag, Music2, Quote } from 'lucide-react'

export const KINDS = {
  memory: { icon: BookHeart, hue: '#e0b25a' },
  quote: { icon: Quote, hue: '#9b8cf0' },
  milestone: { icon: Flag, hue: '#c9706a' },
  photo: { icon: Camera, hue: '#ece8dc' },
  song: { icon: Music2, hue: '#7fa3a0' },
  video: { icon: Film, hue: '#93abd4' },
}

/** A stable small number from an id: gives each piece its own tilt without randomness between renders. */
export function seed(id, mod = 7) {
  let h = 2166136261
  for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return (h >>> 0) % mod
}

export function tilt(id, spread = 3) {
  return (seed(id, 2 * spread * 10 + 1) / 10 - spread).toFixed(1)
}

/** YYYY-MM-DD → "14 de febrero de 2020" (the couple's own dates are shown as written, never guessed). */
export function dayLabel(iso) {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return ''
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })
}
