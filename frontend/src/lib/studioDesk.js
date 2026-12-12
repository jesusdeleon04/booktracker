/**
 * El escritorio del Estudio: la imagen propia del usuario (public/room/escritorio.jpg, 1344×756) con zonas
 * interactivas sobre cada objeto. Lo que cambia según el libro elegido —los lomos, las hojas sueltas y la hoja
 * de la máquina de escribir— no está en la imagen: se dibuja encima con datos reales, y todo sale de aquí.
 * Nada de lo que se muestra se genera: son títulos y fragmentos de lo que el autor ya escribió.
 */
import { hashId, spineText } from './shelf'

export const DESK_IMG = { src: '/room/escritorio.jpg', w: 1344, h: 756 }

export const LOOSE = 'loose' // «borradores y archivo»: los escritos que no están en ningún libro

export const deskCopy = {
  sceneLabel: 'Escritorio del estudio: cada objeto abre una parte de tu trabajo',
  plaques: {
    shelf: ['Elegir libro', 'Biblioteca'],
    atlas: 'Atlas',
    typewriter: 'Seguir escribiendo →',
    ink: 'Nuevo escrito',
    book: 'Abrir libro',
    archive: ['Borradores', 'y archivo'],
  },
  blankSheet: 'Hoja en blanco',
  noBook: 'Sin libro elegido',
}

/** El interior de la repisa en la imagen: aquí se dibujan los lomos. */
export const SHELF = { x: 130, top: 123, floor: 268, bottom: 283, w: 445 }

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

/** Mezcla un color con otro (t = 0 → a, t = 1 → b): los colores pastel de los libros se oscurecen hasta parecer cuero viejo. */
export function mix(a, b, t) {
  const p = (hex) => {
    const h = String(hex || '#8c7964').replace('#', '')
    const f = h.length === 3 ? h.replace(/./g, (c) => c + c) : h.padEnd(6, '0')
    return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) || 0)
  }
  const [x, y] = [p(a), p(b)]
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}

/** Parte un texto en líneas de `cols` caracteres. Si no cabe, se queda con el principio (o con el final, con `tail`). */
export function wrapText(text, cols, maxLines, { tail = false } = {}) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  const lines = []
  let cur = ''
  for (let w of words) {
    while (w.length > cols) {
      if (cur) lines.push(cur)
      cur = ''
      lines.push(w.slice(0, cols))
      w = w.slice(cols)
    }
    if (!cur) cur = w
    else if (cur.length + 1 + w.length <= cols) cur += ` ${w}`
    else {
      lines.push(cur)
      cur = w
    }
  }
  if (cur) lines.push(cur)
  if (lines.length <= maxLines) return lines
  if (tail) {
    const out = lines.slice(-maxLines)
    out[0] = `…${out[0]}`.slice(0, cols)
    return out
  }
  const out = lines.slice(0, maxLines)
  const last = out[maxLines - 1].slice(0, cols - 1).replace(/[\s.,;:]+$/, '')
  out[maxLines - 1] = `${last}…`
  return out
}

const stamp = (w) => w.updatedAt || w.lastWrittenAt || w.createdAt || ''
const byRecent = (a, b) => stamp(b).localeCompare(stamp(a))

/**
 * El libro activo: el que pide el usuario (si sigue existiendo), si no el del último escrito modificado,
 * si no el primero. `LOOSE` es el archivo de escritos sueltos. Sin libros, null.
 */
export function activeBook({ books, writings, wanted = null }) {
  if (wanted === LOOSE) return LOOSE
  if (wanted != null && books.some((b) => b.id === wanted)) return wanted
  const last = [...writings].sort(byRecent).find((w) => w.categoryId != null && books.some((b) => b.id === w.categoryId))
  return last ? last.categoryId : (books[0]?.id ?? null)
}

/** El nombre tal como se lee en el lomo: sin guiones bajos (solo a la vista; el nombre guardado no se toca). */
export function spineLabel(name) {
  return String(name || '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim() || 'Sin nombre'
}

const CH = 0.7 // ancho medio de una letra versal del lomo, en cuerpos de letra

/**
 * Cómo se escribe un nombre en un lomo de `w`×`h`: una línea con el cuerpo que quepa; si saldría muy pequeño,
 * dos líneas partidas por el espacio más cercano al centro. Solo si ni así cabe se acorta con «…».
 */
export function fitSpineLabel(label, w, h) {
  const text = spineLabel(label).toUpperCase()
  const room = h - 36 // lo que queda entre los filetes de arriba y de abajo
  const maxFs = Math.min(11, w * 0.4)
  const one = Math.min(maxFs, room / (text.length * CH))
  if (one >= 8.2) return { lines: [text], fs: round1(one) }
  const spaces = [...text].map((c, i) => (c === ' ' ? i : -1)).filter((i) => i > 0)
  if (spaces.length) {
    const cut = spaces.reduce((b, i) => (Math.abs(i - text.length / 2) < Math.abs(b - text.length / 2) ? i : b))
    const lines = [text.slice(0, cut), text.slice(cut + 1)]
    const longest = Math.max(...lines.map((l) => l.length))
    const two = Math.min(maxFs * 0.82, room / (longest * CH))
    if (two >= 6.6 && w >= two * 2.5 + 4) return { lines, fs: round1(two) }
  }
  const fs = Math.max(6.6, one)
  const cols = Math.max(3, Math.floor(room / (fs * CH)))
  return { lines: [text.length > cols ? `${text.slice(0, cols - 1).trimEnd()}…` : text], fs: round1(fs) }
}
const round1 = (n) => Math.round(n * 10) / 10

/** Los lomos sobre la repisa: ancho según el número de escritos, altura estable por libro; si no caben, un «+n». */
export function layoutSpines(books, active) {
  const gap = 3
  const base = books.map((b) => {
    const h = hashId(b.id)
    return { book: b, w: clamp(Math.round(30 + (b.count || 0) * 1.4) + (h % 11), 30, 52), h: 126 + (h % 6) * 5 }
  })
  const avail = SHELF.w - 8
  const total = (items) => items.reduce((n, s) => n + s.w + gap, 0)
  let list = base
  // primero se estrechan un poco; si aun así no caben, se quitan los últimos y se avisa con un «+n» (que también ocupa su sitio)
  if (total(list) > avail) list = list.map((s) => ({ ...s, w: Math.max(20, Math.round(s.w * 0.64)) }))
  if (total(list) > avail) {
    while (list.length > 1 && total(list) + 27 > avail) list = list.slice(0, -1)
  }
  const more = books.length - list.length
  let x = SHELF.x + 4
  const spines = list.map((s) => {
    const shade = mix(s.book.color, '#2a190d', 0.46)
    const out = {
      id: s.book.id,
      label: spineLabel(s.book.name),
      fit: fitSpineLabel(s.book.name, s.w, s.h),
      count: s.book.count || 0,
      x,
      w: s.w,
      h: s.h,
      y: SHELF.bottom - s.h,
      color: shade,
      ink: spineText(shade, 'clasica').hex,
      active: s.book.id === active,
      depth: hashId(`d${s.book.id}`) % 3, // 2 = un poco más al fondo de la repisa
    }
    x += s.w + gap
    return out
  })
  if (more) {
    spines.push({ id: 'more', label: `+${more}`, count: 0, x, w: 24, h: 112, y: SHELF.bottom - 112, color: '#3a2615', ink: '#e8d3a3', active: false, more })
  }
  return spines
}

/** Dónde caen las hojas sueltas sobre la carpeta de cuero (centro, giro y tamaño en la imagen). La primera hoja es la más reciente y va delante. */
/**
 * Las hojas caen exactamente donde la imagen ya tenía papeles sobre la carpeta: cada hueco es el contorno de uno
 * de esos papeles (esquinas TL, TR, BR, BL en la imagen, con 3 px de margen), así una hoja real lo tapa entero y
 * no hace falta borrar ni repintar la mesa. La primera es la de delante. `w`×`h` es el tamaño de la hoja «plana»
 * en la que se escribe el texto antes de llevarla a la mesa.
 */
const SHEET_SLOTS = [
  { quad: [[195, 507], [304, 497], [383, 546], [262, 574]], w: 150, h: 112 },
  { quad: [[372, 477], [474, 468], [518, 517], [401, 535]], w: 140, h: 92 },
  { quad: [[302, 484], [402, 469], [418, 524], [333, 533]], w: 130, h: 84 },
  { quad: [[139, 520], [252, 494], [262, 562], [183, 568]], w: 130, h: 92 },
].map(grow)

function grow(slot, px = 3) {
  const cx = slot.quad.reduce((n, p) => n + p[0], 0) / 4
  const cy = slot.quad.reduce((n, p) => n + p[1], 0) / 4
  const quad = slot.quad.map(([x, y]) => {
    const d = Math.hypot(x - cx, y - cy) || 1
    return [Math.round(x + ((x - cx) / d) * px), Math.round(y + ((y - cy) / d) * px)]
  })
  return { ...slot, quad, cx, cy }
}

/**
 * La matriz SVG (a b c d e f) que lleva la hoja plana (0..w, 0..h) a su sitio en la mesa: el borde de arriba
 * sigue TL→TR y el de la izquierda TL→BL. El papel se dibuja con el contorno exacto (en perspectiva); el texto,
 * que va con margen, usa esta aproximación afín.
 */
export function sheetPlane(slot) {
  const [tl, tr, , bl] = slot.quad
  return [(tr[0] - tl[0]) / slot.w, (tr[1] - tl[1]) / slot.w, (bl[0] - tl[0]) / slot.h, (bl[1] - tl[1]) / slot.h, tl[0], tl[1]]
}

function slotPoly(s) {
  return s.quad.map((p) => [...p])
}

/** Lo que se ve en una hoja: el título (dos líneas como mucho). */
function sheetOf(w, slot, to) {
  const cols = Math.floor((slot.w - 20) / 6.6)
  const title = (w.title || '').trim() || 'Sin título'
  const ecols = Math.floor((slot.w - 22) / 5)
  return { id: w.id, title, lines: wrapText(title, cols, 2), excerpt: wrapText(w.excerpt || '', ecols, slot.h >= 84 ? 4 : slot.h >= 70 ? 3 : 1), words: w.wordCount || 0, to, slot, poly: slotPoly(slot) }
}

/** La hoja que carga la máquina de escribir: el final de lo último escrito (o su comienzo, si no hay dónde se quedó). */
function typewriterOf(last, resume) {
  if (!last) return { empty: true, title: '', lines: [] }
  const where = resume && resume.id === last.id && resume.before ? resume.before : ''
  const text = (where || last.excerpt || '').trim()
  return {
    empty: false,
    title: (last.title || '').trim() || 'Sin título',
    lines: wrapText(text, 20, 5, { tail: !!where }),
  }
}

/**
 * Todo lo que el escritorio necesita para dibujarse, a partir de los libros y escritos reales.
 * `active` es el libro elegido (un id, LOOSE o null). Las hojas y la máquina de escribir siguen siempre a ese libro.
 */
export function deskModel({ books, writings, resume = null, active = null, ready = true }) {
  const inBook = (w) => (active === LOOSE ? w.categoryId == null : active == null ? true : w.categoryId === active)
  const mine = writings.filter(inBook).sort(byRecent)
  const last = mine[0] || null
  const book = typeof active === 'number' ? books.find((b) => b.id === active) || null : null
  const loose = writings.filter((w) => w.categoryId == null).length
  const newTo = typeof active === 'number' ? `/estudio/libro/${active}/escrito/nuevo` : '/estudio/escrito/nuevo'
  // la hoja i (0 = la más reciente) cae en el hueco i; la primera va delante, así que se dibuja y se pisa la última
  const sheets = mine.slice(0, SHEET_SLOTS.length).map((w, i) => sheetOf(w, SHEET_SLOTS[i], `/estudio/escrito/${w.id}`))
  if (ready && !mine.length) {
    // un libro vacío no deja la mesa vacía: una hoja en blanco que lo empieza
    sheets.push({ id: 'blank', title: deskCopy.blankSheet, lines: [deskCopy.blankSheet], excerpt: [], words: 0, to: newTo, slot: SHEET_SLOTS[0], poly: slotPoly(SHEET_SLOTS[0]), blank: true })
  }
  return {
    ready,
    active,
    book,
    bookName: active === LOOSE ? 'Borradores y archivo' : book?.name || deskCopy.noBook,
    count: mine.length,
    loose,
    spines: layoutSpines(books, active),
    sheets,
    typewriter: { ...typewriterOf(last, resume), to: last ? `/estudio/escrito/${last.id}` : newTo },
    routes: {
      new: newTo,
      book: typeof active === 'number' ? `/estudio/libro/${active}` : null,
      atlas: typeof active === 'number' ? `/estudio/libro/${active}/atlas` : null,
    },
  }
}

const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]

/**
 * Las zonas activas del escritorio. Cada una lleva `to` (una ruta real) o `onActivate` (una acción de la página).
 * Las que se solapan van después: la última gana el clic. `act` trae las acciones de la página.
 */
export function deskObjects(model, act = {}) {
  const { routes } = model
  const noBookHint = 'Aún no hay un libro: crea el primero'
  const objs = [
    { id: 'map', label: 'Atlas', hint: routes.atlas ? `Personajes, lugares y relaciones de «${model.bookName}»` : noBookHint, group: 'atlas',
      poly: [[728, 76], [920, 62], [926, 290], [742, 282]], ...(routes.atlas ? { to: routes.atlas } : { onActivate: act.manage }) },
    { id: 'cork', label: 'Atlas', hint: routes.atlas ? `Personajes, lugares y relaciones de «${model.bookName}»` : noBookHint, group: 'atlas',
      poly: [[948, 62], [1315, 38], [1322, 262], [1262, 325], [950, 298]], ...(routes.atlas ? { to: routes.atlas } : { onActivate: act.manage }) },
    { id: 'shelf', label: 'Biblioteca', hint: 'Todos tus libros y escritos, más abajo', group: 'books', poly: rect(312, 64, 118, 40), onActivate: act.library },
    { id: 'archive', label: 'Borradores y archivo', hint: model.loose ? `${model.loose} ${model.loose === 1 ? 'escrito suelto' : 'escritos sueltos'}: retómalos o mándalos a un libro` : 'Aquí caen los escritos que no están en ningún libro', group: 'archive',
      poly: [[478, 348], [630, 348], [655, 382], [655, 440], [520, 446], [462, 425], [462, 385]], onActivate: act.archive },
    { id: 'typewriter', label: 'Seguir escribiendo', hint: model.typewriter.empty ? 'Empieza el primer escrito de este libro' : `«${model.typewriter.title}»: sigue donde lo dejaste`, group: 'write',
      poly: [[858, 320], [1006, 336], [1022, 372], [1166, 392], [1160, 414], [1032, 424], [1028, 470], [1000, 545], [900, 582], [760, 580], [700, 525], [702, 495], [790, 440], [822, 402]], to: model.typewriter.to },
    { id: 'book', label: 'Abrir libro', hint: routes.book ? `Recorre «${model.bookName}» capítulo a capítulo` : noBookHint, group: 'books',
      poly: [[905, 575], [1010, 538], [1110, 540], [1245, 595], [1250, 625], [1185, 672], [1078, 668], [1076, 664], [968, 660], [965, 625], [925, 600]], ...(routes.book ? { to: routes.book } : { onActivate: act.manage }) },
    { id: 'ink', label: 'Nuevo escrito', hint: model.book ? `Una hoja en blanco dentro de «${model.bookName}»` : 'Una hoja en blanco te espera', group: 'write',
      poly: [[1100, 455], [1170, 455], [1180, 490], [1250, 500], [1300, 520], [1318, 545], [1275, 568], [1220, 578], [1113, 578], [1075, 548], [1055, 520], [1085, 500]], to: routes.new },
    ...[...model.sheets].reverse().map((s) => ({
      id: `sheet-${s.id}`, label: s.title, hint: s.blank ? 'Empieza este libro con una hoja en blanco' : 'Abre este escrito en el editor', group: 'sheets', poly: s.poly, to: s.to, sheet: true,
    })),
    ...model.spines.map((s) => ({
      id: `spine-${s.id}`,
      label: s.more ? `${s.more} libros más` : s.label,
      hint: s.more ? 'Mira todos tus libros en la biblioteca' : `${s.count} ${s.count === 1 ? 'escrito' : 'escritos'} · elegir este libro`,
      group: 'spines', poly: rect(s.x, s.y - (s.active ? 9 : 0), s.w, s.h), pressed: s.active, spine: true,
      onActivate: s.more ? act.library : () => act.pick?.(s.id),
    })),
  ]
  return objs
}
