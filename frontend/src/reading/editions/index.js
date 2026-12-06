/**
 * Editions: how a book is dressed. Pure data (no JSX, no DOM) so the same object can
 * drive the room (CSS variables), an EPUB's injected stylesheet and, later, the CSS of a
 * generated EPUB (see toEpubCss.js).
 *
 *   binding   the cover/spine seen around the pages (colours, foil lettering, ribbon)
 *   paper     page colour, ink, rules, accent; `night` marks dark papers
 *   type      body/display font stacks, size (em), leading, alignment, hyphenation
 *   dropcap   'illuminated' | 'plain' | 'none'
 *   ornament  glyph used between sections; separator: how chapters/scenes are divided
 *   numbering 'roman' | 'arabic' | 'none' for chapter numbers
 *
 * To add an edition: add an object here (nothing else), run the edition test.
 */

const SERIF = '"EB Garamond Variable", Georgia, serif'
const DISPLAY = '"Cormorant Garamond", "EB Garamond Variable", Georgia, serif'
const SANS = '"Instrument Sans Variable", ui-sans-serif, system-ui, sans-serif'
const MONO = '"Courier Prime", "Courier New", ui-monospace, monospace'

export const EDITIONS = {
  antigua: {
    id: 'antigua',
    name: 'Antigua',
    note: 'Pergamino y cuero: como un tomo de biblioteca.',
    binding: { cover: '#4a2418', spine: '#33170f', foil: '#d9bb73', ribbon: '#8c2a1f', edge: '#e8d9b0' },
    paper: { bg: '#eedfbf', bg2: '#e2cfa6', ink: '#2c1d11', soft: '#7a5b38', rule: 'rgba(90,60,25,0.22)', accent: '#8a3f1c', night: false },
    type: { body: SERIF, display: DISPLAY, size: 1.16, leading: 1.62, justify: true, hyphens: true },
    dropcap: 'illuminated',
    ornament: '❦',
    separator: 'ornament',
    numbering: 'roman',
  },
  clasica: {
    id: 'clasica',
    name: 'Clásica',
    note: 'Papel crema y tinta negra, la página de siempre.',
    binding: { cover: '#233a2c', spine: '#182a20', foil: '#dcc27f', ribbon: '#a8321f', edge: '#efe6cf' },
    paper: { bg: '#f6eedd', bg2: '#ece0c7', ink: '#2a1e15', soft: '#7a6650', rule: 'rgba(60,40,22,0.18)', accent: '#9c5a22', night: false },
    type: { body: SERIF, display: DISPLAY, size: 1.12, leading: 1.6, justify: true, hyphens: true },
    dropcap: 'plain',
    ornament: '✦',
    separator: 'rule',
    numbering: 'arabic',
  },
  moderna: {
    id: 'moderna',
    name: 'Moderna',
    note: 'Papel blanco, sin adornos, párrafos al aire.',
    binding: { cover: '#2b3140', spine: '#1d222d', foil: '#e8e2d2', ribbon: '#c0473a', edge: '#f4f1ea' },
    paper: { bg: '#fdfbf6', bg2: '#f4f0e6', ink: '#22201c', soft: '#77705f', rule: 'rgba(34,32,28,0.14)', accent: '#3e5985', night: false },
    type: { body: SANS, display: DISPLAY, size: 1.02, leading: 1.7, justify: false, hyphens: false },
    dropcap: 'none',
    ornament: '·  ·  ·',
    separator: 'asterism',
    numbering: 'arabic',
  },
  mecanografiada: {
    id: 'mecanografiada',
    name: 'Mecanografiada',
    note: 'Cuartillas de máquina de escribir, con cinta roja.',
    binding: { cover: '#6a5a45', spine: '#4f4232', foil: '#2a1f17', ribbon: '#a8321f', edge: '#efe4cd' },
    paper: { bg: '#f3e9d4', bg2: '#ece0c7', ink: '#2a1f17', soft: '#7d6b55', rule: 'rgba(42,31,23,0.16)', accent: '#a8321f', night: false },
    type: { body: MONO, display: MONO, size: 0.98, leading: 1.85, justify: false, hyphens: false },
    dropcap: 'none',
    ornament: '* * *',
    separator: 'asterism',
    numbering: 'none',
  },
  horaAzul: {
    id: 'horaAzul',
    name: 'Hora azul',
    note: 'Papel de crepúsculo, para leer cuando ya casi es de noche.',
    binding: { cover: '#141b2c', spine: '#0d1220', foil: '#e9b56a', ribbon: '#e9b56a', edge: '#9fb0cf' },
    paper: { bg: '#1b2438', bg2: '#121826', ink: '#e6ebf5', soft: '#93a3c0', rule: 'rgba(147,171,212,0.22)', accent: '#e9b56a', night: true },
    type: { body: SERIF, display: DISPLAY, size: 1.16, leading: 1.66, justify: false, hyphens: false },
    dropcap: 'plain',
    ornament: '☾',
    separator: 'ornament',
    numbering: 'roman',
  },
}

export const EDITION_LIST = Object.values(EDITIONS)
export const DEFAULT_EDITION = 'clasica'

export const getEdition = (id) => EDITIONS[id] || EDITIONS[DEFAULT_EDITION]

/** CSS custom properties for the room (frame, paper, ink…). */
export function editionVars(ed) {
  return {
    '--ed-cover': ed.binding.cover,
    '--ed-spine': ed.binding.spine,
    '--ed-foil': ed.binding.foil,
    '--ed-ribbon': ed.binding.ribbon,
    '--ed-edge': ed.binding.edge,
    '--ed-paper': ed.paper.bg,
    '--ed-paper-2': ed.paper.bg2,
    '--ed-ink': ed.paper.ink,
    '--ed-soft': ed.paper.soft,
    '--ed-rule': ed.paper.rule,
    '--ed-accent': ed.paper.accent,
    '--ed-body': ed.type.body,
    '--ed-display': ed.type.display,
  }
}

const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]

/** Chapter number as the edition prints it ('' when it prints none). */
export function chapterNumber(ed, n) {
  if (ed.numbering === 'none' || !Number.isFinite(n) || n < 1) return ''
  if (ed.numbering === 'arabic') return String(n)
  let out = ''
  let rest = Math.floor(n)
  for (const [v, s] of ROMAN) while (rest >= v) ((out += s), (rest -= v))
  return out
}
