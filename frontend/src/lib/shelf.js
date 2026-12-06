/** Pure helpers for the «Mis libros» shelf: nothing here touches the DOM, so it is all testable. */

/** Light and dark ink printed on a spine. The two are chosen by contrast, never by hand. */
export const SPINE_INK = { light: '#f6ecd8', dark: '#241c14' }
export const MIN_BODY_CONTRAST = 4.5
export const MIN_LARGE_CONTRAST = 3

/** A small stable hash of an id: the same book always gets the same number. */
export function hashId(id) {
  let h = 2166136261
  const s = String(id)
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

/** Thickness grows with the number of chapters (20–48 px). */
export function spineThickness(chapters) {
  return Math.round(clamp(17 + (Number(chapters) || 0) * 1.2, 20, 48))
}

/** Height varies a little and always the same way for a given book (104–136 px). */
export function spineHeight(id) {
  return 104 + (hashId(id) % 5) * 8
}

const FINISHES = ['antigua', 'clasica', 'moderna', 'mecanografiada', 'horaAzul']

/** The finish of a spine follows the book's edition; no edition (or an unknown one) is Clásica. */
export function finishOf(edition) {
  return FINISHES.includes(edition) ? edition : 'clasica'
}

/** How many books fit on one shelf for a given width: 3–5 on a phone, 6–10 on a desk. */
export function perShelf(width) {
  const w = Number(width) || 0
  if (w < 640) return clamp(Math.floor(w / 64), 3, 5)
  return clamp(Math.floor(w / 80), 6, 10)
}

/** Split the books into shelves of `size` books, keeping their order. */
export function toShelves(items, size) {
  const n = Math.max(1, size | 0)
  const rows = []
  for (let i = 0; i < items.length; i += n) rows.push(items.slice(i, i + n))
  return rows
}

// ── colour and contrast ─────────────────────────────────────────────────────

/** `#rgb` / `#rrggbb` -> [r, g, b], or null when it is not a colour we understand. */
export function parseHex(value) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value || '').trim())
  if (!m) return null
  let h = m[1]
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}

export function luminance(hex) {
  const rgb = parseHex(hex)
  if (!rgb) return 0
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio between two colours (1–21). */
export function contrastRatio(a, b) {
  const la = luminance(a)
  const lb = luminance(b)
  const [hi, lo] = la > lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * Which ink reads better on a spine of this colour.
 * `preferred` ('light' | 'dark') is honoured when it is readable; otherwise we say so and offer the other one.
 * Returns { ink, hex, ratio, ok, warn, alternative }.
 */
export function spineInk(color, preferred = 'auto') {
  const light = contrastRatio(color, SPINE_INK.light)
  const dark = contrastRatio(color, SPINE_INK.dark)
  const best = light >= dark ? 'light' : 'dark'
  const ratioOf = (k) => (k === 'light' ? light : dark)
  const wanted = preferred === 'light' || preferred === 'dark' ? preferred : best
  const ok = ratioOf(wanted) >= MIN_BODY_CONTRAST
  return {
    ink: wanted,
    hex: SPINE_INK[wanted],
    ratio: Math.round(ratioOf(wanted) * 10) / 10,
    ok,
    warn: !ok,
    alternative: ok ? null : best === wanted ? null : best,
  }
}
