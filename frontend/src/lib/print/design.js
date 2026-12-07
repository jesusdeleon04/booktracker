// How a book is set on paper: page size, margins, fonts and typographic choices. The edition (style) gives
// the defaults; what the author changes lives in `extra.design` of the sheet. The server checks the same ids
// (backend/services/book_design.py).
import { getEdition } from '../../reading/editions'

const inch = (v) => Math.round(v * 72 * 100) / 100

// A5 and the paperback trim sizes of Amazon KDP (width × height, points).
export const TRIMS = {
  a5: { label: 'A5', hint: '14,8 × 21 cm', w: 419.53, h: 595.28 },
  '5x8': { label: 'Bolsillo', hint: '12,7 × 20,3 cm', w: inch(5), h: inch(8) },
  '5.25x8': { label: 'Compacto', hint: '13,3 × 20,3 cm', w: inch(5.25), h: inch(8) },
  '5.5x8.5': { label: 'Digest', hint: '14 × 21,6 cm', w: inch(5.5), h: inch(8.5) },
  '6x9': { label: 'Novela', hint: '15,2 × 22,9 cm', w: inch(6), h: inch(9) },
  '6.14x9.21': { label: 'Real', hint: '15,6 × 23,4 cm', w: inch(6.14), h: inch(9.21) },
}

// top, bottom and outside margins; the inside one also respects the gutter the page count asks for
export const MARGINS = {
  narrow: { label: 'Estrechos', top: 44, bottom: 48, outside: 34, inside: 40 },
  normal: { label: 'Normales', top: 56, bottom: 60, outside: 45, inside: 54 },
  wide: { label: 'Amplios', top: 66, bottom: 72, outside: 56, inside: 66 },
}

export const BODY_FONTS = { eb: 'EB Garamond', cormorant: 'Cormorant', sans: 'Instrument Sans', courier: 'Courier Prime' }
export const TITLE_FONTS = BODY_FONTS
export const SIZES = [10, 11, 12, 13]
export const LEADINGS = { tight: { label: 'Apretado', value: 1.3 }, normal: { label: 'Normal', value: 1.45 }, airy: { label: 'Aireado', value: 1.65 } }
export const SEPARATORS = { asterism: '* * *', ornament: '✦', rule: '', space: '' }

const BY_EDITION = {
  antigua: { bodyFont: 'eb', titleFont: 'cormorant', size: 11, justify: true, indent: true, dropcap: true, separator: 'ornament' },
  clasica: { bodyFont: 'eb', titleFont: 'cormorant', size: 11, justify: true, indent: true, dropcap: true, separator: 'rule' },
  moderna: { bodyFont: 'sans', titleFont: 'sans', size: 10, justify: false, indent: false, dropcap: false, separator: 'asterism' },
  mecanografiada: { bodyFont: 'courier', titleFont: 'courier', size: 10, justify: false, indent: false, dropcap: false, separator: 'asterism' },
  horaAzul: { bodyFont: 'eb', titleFont: 'cormorant', size: 11, justify: false, indent: true, dropcap: true, separator: 'ornament' },
}

const pick = (v, table, fallback) => (v != null && Object.hasOwn(table, v) ? v : fallback)

/** The full design of a book: the edition's defaults with the author's valid choices on top. */
export function resolveDesign(editionId, chosen = {}) {
  const ed = getEdition(editionId)
  const base = BY_EDITION[ed.id] || BY_EDITION.clasica
  const c = chosen && typeof chosen === 'object' ? chosen : {}
  const bool = (k) => (typeof c[k] === 'boolean' ? c[k] : base[k])
  return {
    edition: ed.id,
    trim: pick(c.trim, TRIMS, 'a5'),
    margins: pick(c.margins, MARGINS, 'normal'),
    bodyFont: pick(c.bodyFont, BODY_FONTS, base.bodyFont),
    titleFont: pick(c.titleFont, TITLE_FONTS, base.titleFont),
    size: SIZES.includes(Number(c.size)) ? Number(c.size) : base.size,
    leading: pick(c.leading, LEADINGS, 'normal'),
    justify: bool('justify'),
    indent: bool('indent'),
    dropcap: bool('dropcap'),
    separator: pick(c.separator, SEPARATORS, base.separator),
    columns: Number(c.columns) === 2 ? 2 : 1,
    numbering: ['arabic', 'roman', 'none'].includes(c.numbering) ? c.numbering : ed.numbering,
    headerText: String(c.headerText || '').slice(0, 120),
    footerText: String(c.footerText || '').slice(0, 120),
    backText: String(c.backText || '').slice(0, 1200),
    aboutText: String(c.aboutText || '').slice(0, 600),
    cover: ['classic', 'modern', 'typed'].includes(c.cover) ? c.cover : ed.id === 'moderna' ? 'modern' : ed.id === 'mecanografiada' ? 'typed' : 'classic',
  }
}

/** Minimum inside margin (points) KDP asks for a paperback of `pages` pages. */
export function gutterFor(pages) {
  if (pages <= 150) return inch(0.375)
  if (pages <= 300) return inch(0.5)
  if (pages <= 500) return inch(0.625)
  if (pages <= 700) return inch(0.75)
  return inch(0.875)
}
