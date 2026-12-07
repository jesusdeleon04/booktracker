// The book laid out into pages, before anything is drawn: pure data in, pages with positioned items out.
// Fonts are only asked how wide a word is (each word once), so a novel lays out in a moment.
//
// Two modes. `print` (the interior a print shop wants): mirrored margins with a gutter that grows with the
// page count, chapters and parts on right-hand pages, running heads, no cover, an even number of pages.
// `screen`: cover and back cover, equal margins, no blank pages.
import { breakLines } from './linebreak'
import { richLines, wordsOf } from './rich'
import { LEADINGS, MARGINS, SEPARATORS, TRIMS, gutterFor } from './design'

const SCENE = /^\s*(\*\s*\*\s*\*|⁂|\*|-{3,}|~)\s*$/
const ROMAN = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]
export const roman = (n) => ROMAN.reduce((out, [v, s]) => {
  while (n >= v) {
    out += s
    n -= v
  }
  return out
}, '')

const MATTER_TITLES = { preface: 'Prólogo', acknowledgements: 'Agradecimientos', about: 'Sobre quien escribe', afterword: 'Epílogo' }

/** Blocks of lines separated by empty lines. */
export function blocksOf(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
    .map((p) => p.split('\n').map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim()))
    .filter((p) => p.length)
}

function setter(book, design, { mode, width, images, numberOf, gutter, imageSize }) {
  const trim = TRIMS[design.trim]
  const mg = MARGINS[design.margins]
  const print = mode === 'print'
  const inside = Math.max(mg.inside, gutter)
  const full = trim.w - inside - mg.outside
  let measure = full // the width being set into: a column's while the body runs in two
  const size = design.size
  const lh = size * LEADINGS[design.leading].value
  const top = trim.h - mg.top
  const bottom = mg.bottom + 8
  const pages = []
  let page = null
  let y = 0
  const cols = { on: false, i: 0, top: 0, gap: size * 1.6 }

  const left = () => (!print ? (trim.w - full) / 2 : pages.length % 2 === 1 ? inside : mg.outside) + (cols.on ? cols.i * (measure + cols.gap) : 0)
  const newPage = (kind = 'body', extra = {}) => {
    page = { kind, items: [], head: page?.head || '', section: page?.section || 'front', ...extra }
    pages.push(page)
    y = top - size
    cols.i = 0
    cols.top = y
    return page
  }
  /** No more room here: the second column, or a new page. */
  const more = () => {
    if (cols.on && cols.i === 0) {
      cols.i = 1
      y = cols.top
    } else newPage('body')
  }
  const columns = (on) => {
    cols.on = on && design.columns === 2
    cols.i = 0
    cols.top = y
    measure = cols.on ? (full - cols.gap) / 2 : full
  }
  /** Start a page; in print, on the right-hand side when asked. */
  const open = (kind, extra, recto = false) => {
    if (print && recto && pages.length % 2 === 1) newPage('blank')
    return newPage(kind, extra)
  }

  const text = (words, { x, yy = y, font = 'body', sz = size, color = 'ink', extra = 0 }) => {
    page.items.push({ t: 'text', words, x, y: yy, font, size: sz, color, extra })
  }
  const lineWidth = (words, font, sz) => words.reduce((a, w) => a + width(font, w, sz), 0) + Math.max(0, words.length - 1) * width(font, ' ', sz)
  const at = (align, w, indent = 0) => (align === 'center' ? left() + (measure - w) / 2 : align === 'right' ? left() + measure - w : left() + indent)
  const lines = (str, { font = 'body', sz = size, room = () => measure, hyphenate = false } = {}) =>
    breakLines(str.split(/\s+/).filter(Boolean), { width: (s) => width(font, s, sz), space: width(font, ' ', sz), widthFor: room, hyphenate })

  /** Short centred or aligned text (titles, dedications): no widow rules. */
  const block = (str, { font = 'body', sz = size, color = 'ink', align = 'center', gap = 1.28, room = measure, indent = 0 } = {}) => {
    for (const l of lines(str, { font, sz, room: () => room })) {
      if (y < bottom) more()
      text(l.words, { x: at(align, lineWidth(l.words, font, sz), indent), font, sz, color })
      y -= sz * gap
    }
  }

  const ornament = () => {
    if (design.separator === 'rule') page.items.push({ t: 'rule', x: left() + measure / 2 - 22, y: y + 3, w: 44 })
    else if (SEPARATORS[design.separator]) block(SEPARATORS[design.separator], { font: 'italic', color: 'accent', gap: 1 })
    y -= lh
  }

  /** One source line as a paragraph, obeying widows and orphans (never one line alone on either page). */
  const paragraph = (str, { indent = 0, justify = false, font = 'body', color = 'ink', hang = 0, dropcap = false } = {}) => {
    let s = str.trim()
    let cap = null
    if (dropcap && /^\p{L}/u.test(s) && s.length > 40) {
      const capSize = size + lh
      cap = { ch: s[0], size: capSize, w: width('title', s[0], capSize) + 4 }
      s = s.slice(1)
      indent = 0
    }
    const offset = (i) => (cap && i < 2 ? cap.w : i === 0 ? indent : hang)
    const set = lines(s, { font, room: (i) => measure - offset(i), hyphenate: justify })
    let i = 0
    while (i < set.length) {
      const room = Math.max(0, Math.floor((y - bottom) / lh) + 1)
      const rest = set.length - i
      let take = Math.min(rest, room)
      if (take < rest) {
        if (rest - take < 2) take = rest - 2 // do not leave one line for the next page
        const fresh = cols.on ? y >= cols.top - 0.1 : page.items.length === 0
        if (take < 2 && !fresh) {
          more()
          continue
        }
        take = Math.max(1, take)
      }
      for (let k = 0; k < take; k++, i++) {
        const l = set[i]
        const space = width(font, ' ', size)
        const free = measure - offset(i) - l.width
        const extra = justify && !l.last && l.words.length > 1 && free / (l.words.length - 1) <= space * 2.5 ? free / (l.words.length - 1) : 0
        if (cap && i === 0) text([cap.ch], { x: left(), yy: y - lh, font: 'title', sz: cap.size, color: 'accent' })
        text(l.words, { x: left() + offset(i), font, color, extra })
        y -= lh
      }
      if (i < set.length) more()
    }
    if (cap && set.length < 2) y -= lh // the capital is two lines tall: nothing may run into it
  }

  /** Prose and verse of a text: a block of one line is prose; several lines are verse, kept as written. */
  const prose = (src, { chapterStart = false, justify = design.justify, font = 'body' } = {}) => {
    let first = true
    let previousVerse = false
    for (const group of blocksOf(src)) {
      if (group.length === 1 && SCENE.test(group[0])) {
        y -= lh * 0.4
        if (y < bottom + lh) more()
        block(design.separator === 'space' ? ' ' : SEPARATORS[design.separator] || '* * *', { font: 'italic', color: 'accent', gap: 1 })
        y -= lh
        first = true
        previousVerse = false
        continue
      }
      const verse = group.length > 1 && group.every((l) => l.length < 90)
      if (!first && (verse || previousVerse || !design.indent)) y -= lh * 0.55
      for (const [n, raw] of group.entries()) {
        if (verse) paragraph(raw, { font, hang: size * 1.6 })
        else {
          const start = chapterStart && first && n === 0
          paragraph(raw, { font, justify, indent: design.indent && !(first && n === 0) ? size * 1.4 : 0, dropcap: start && design.dropcap })
        }
      }
      first = false
      previousVerse = verse
    }
    y -= lh * 0.3
  }

  /** A formatted chapter: a paragraph per line, with the quote, list or box it belongs to. */
  const rich = (paragraphs, source) => {
    let gap = false
    let first = true
    let frame = null // { id, page, column, x, top } of the box being filled
    const closeFrame = () => {
      if (!frame) return
      const low = frame.page === page && frame.column === cols.i ? y + lh * 0.55 : bottom - 4
      frame.page.items.push({ t: 'frame', x: frame.x, y: low, w: frame.w, h: Math.max(0, frame.top - low), thin: true })
      frame = null
    }
    const openFrame = (id) => {
      frame = { id, page, column: cols.i, x: left(), w: measure, top: y + size * 1.15 }
    }
    paragraphs.forEach((par, n) => {
      const line = source[n] || ''
      if (!line.trim()) {
        gap = true
        return
      }
      if (frame && frame.id !== par.box) {
        closeFrame()
        y -= lh * 0.3
      }
      if (gap && !first) y -= lh * 0.55
      if (par.k === 'p' && SCENE.test(line)) {
        gap = false
        first = true
        if (y < bottom + lh) more()
        ornament()
        return
      }
      const head = par.k !== 'p'
      const words = wordsOf(par, { design, size, width, print })
      if (!words.length) return
      const tall = Math.max(...words.flatMap((w) => w.pieces.map((p) => p.size)), size)
      const step = tall * (head ? 1.3 : LEADINGS[design.leading].value)
      if (head && y - step - lh * 2 < bottom) more()
      if (head && !first) y -= lh * 0.4
      if (par.box && !frame) {
        if (y - lh * 2 < bottom) more()
        y -= size * 0.5
        openFrame(par.box)
      }
      const mark = par.li ? (par.li === 'ol' ? `${par.n}.` : '•') : ''
      const pad = par.box ? size * 0.8 : 0
      const lead = pad + (par.li ? size * 1.6 : 0) + (par.q ? size * 1.8 : 0)
      const plain = !head && !par.li && !par.q && !par.box && !par.a
      const indent = par.in || (plain && design.indent && !first && !gap) ? size * 1.4 : 0
      const align = par.a || (design.justify && !head && !par.li ? 'justify' : 'left')
      const room = (i) => measure - lead - pad - (i === 0 ? indent : 0)
      const set = richLines(words, room, width)
      if (tall > size && !first) y -= tall - size // a bigger letter needs its own headroom
      let i = 0
      while (i < set.length) {
        const fits = Math.max(0, Math.floor((y - bottom) / step) + 1)
        const rest = set.length - i
        let take = Math.min(rest, fits)
        if (take < rest) {
          if (rest - take < 2) take = rest - 2
          const fresh = cols.on ? y >= cols.top - 0.1 : page.items.length === 0
          if (take < 2 && !fresh) {
            const id = frame?.id
            closeFrame()
            more()
            if (id) openFrame(id)
            continue
          }
          take = Math.max(1, take)
        }
        for (let k = 0; k < take; k++, i++) {
          const l = set[i]
          const free = room(i) - l.width
          const space = l.words[0].space
          const extra = align === 'justify' && !l.last && l.words.length > 1 && free / (l.words.length - 1) <= space * 2.5 ? free / (l.words.length - 1) : 0
          let x = left() + lead + (i === 0 ? indent : 0) + (align === 'center' ? free / 2 : align === 'right' ? free : 0)
          if (mark && i === 0) text([mark], { x: left() + pad + size * 0.3 })
          l.words.forEach((word, w) => {
            const gapAfter = w === l.words.length - 1 ? 0 : word.space + extra
            word.pieces.forEach((p, q) => {
              text([p.text], { x, font: p.font, sz: p.size, color: p.color })
              // a line under or through the word also covers the space when the next word has it too
              const next = q === word.pieces.length - 1 ? l.words[w + 1]?.pieces[0] : null
              if (p.u) page.items.push({ t: 'line', x, y: y - p.size * 0.14, w: p.w + (next?.u ? gapAfter : 0), color: p.color, thick: p.size * 0.055 })
              if (p.s) page.items.push({ t: 'line', x, y: y + p.size * 0.27, w: p.w + (next?.s ? gapAfter : 0), color: p.color, thick: p.size * 0.055 })
              x += p.w
            })
            x += gapAfter
          })
          y -= step
        }
        if (i < set.length) {
          const id = frame?.id
          closeFrame()
          more()
          if (id) openFrame(id)
        }
      }
      if (par.sp || head) y -= lh * (head ? 0.2 : 0.55)
      first = head
      gap = false
    })
    closeFrame()
    y -= lh * 0.3
  }

  const image = (b) => {
    const dim = images.get(b.token || b.src)
    if (!dim) {
      block('[Imagen no disponible]', { font: 'italic', sz: size - 1, color: 'soft' })
      return
    }
    const maxH = Math.min((top - bottom) * 0.7, trim.h * 0.55)
    const scale = Math.min(1, measure / (dim.width * 0.75), maxH / (dim.height * 0.75))
    const w = dim.width * 0.75 * scale
    const h = dim.height * 0.75 * scale
    const caption = b.caption ? lh * 1.6 : lh * 0.4
    if (y - h - caption < bottom) more()
    y -= h - size
    page.items.push({ t: 'image', key: b.token || b.src, x: left() + (measure - w) / 2, y, w, h })
    y -= lh
    if (b.caption) block(b.caption, { font: 'italic', sz: size - 1.5, color: 'soft' })
    y -= lh * 0.4
  }

  const heading = (title, { number = '', sink = 0.12 } = {}) => {
    y -= trim.h * sink
    if (number) {
      block(number, { font: 'italic', sz: size + 1, color: 'accent' })
      y -= size
    }
    block(title, { font: 'title', sz: size + 9, gap: 1.2 })
    y -= 4
    ornament()
    y -= lh * 0.6
  }

  return { trim, mg, print, inside, measure: full, size, lh, top, bottom, pages, block, prose, rich, columns, more, image, heading, ornament, open, newPage, text, lineWidth, left, at, numberOf, width, imageSize, get page() { return page }, get y() { return y }, set y(v) { y = v } }
}

function compose(book, design, env) {
  const s = setter(book, design, env)
  const { print, trim, measure, size, lh } = s
  const front = book.front || {}
  const toc = [] // { id, label, level }
  const starts = {} // id → page index
  const refs = [] // index entries waiting for their page number

  const centeredPage = (str, { font = 'italic', align = 'center', room = measure * 0.75, kind = 'plain' } = {}) => {
    s.open(kind, { section: 'front' }, kind !== 'plain')
    s.y = trim.h * 0.62
    for (const group of blocksOf(str)) {
      for (const l of group) s.block(l, { font, align, room, indent: align === 'left' ? measure - room : 0 })
      s.y -= lh * 0.6
    }
  }

  if (!print) {
    s.open('cover', { section: 'cover' })
    cover(s, book, design)
  }

  // title page
  s.open('plain', { section: 'front' }, true)
  s.y = trim.h * 0.64
  s.block(book.title || '', { font: 'title', sz: size + 15, gap: 1.18 })
  if (book.subtitle) {
    s.y -= 6
    s.block(book.subtitle, { font: 'italic', sz: size + 1, color: 'soft' })
  }
  s.y -= 14
  s.ornament()
  if (book.author) {
    s.y = s.bottom + trim.h * 0.12
    s.block(book.author, { sz: size + 1 })
  }

  const items = front.items || []
  for (const m of items.filter((m) => m.kind === 'credits')) {
    s.open('plain', { section: 'front' })
    s.y = s.bottom + lh * 9
    for (const group of blocksOf(m.text)) {
      for (const l of group) s.block(l, { sz: size - 2, color: 'soft', align: 'left' })
      s.y -= lh * 0.5
    }
  }
  if (front.dedication) centeredPage(front.dedication, { align: 'right', room: measure * 0.6 })
  for (const m of items.filter((m) => m.kind === 'dedication')) centeredPage(m.text, { align: 'right', room: measure * 0.6 })
  if (front.epigraph) centeredPage(front.epigraph, { align: 'left', room: measure * 0.7 })
  for (const m of items.filter((m) => m.kind === 'epigraph')) centeredPage(m.text, { align: 'left', room: measure * 0.7 })

  // what the index will list, in reading order
  const matter = items.filter((m) => !['credits', 'dedication', 'epigraph'].includes(m.kind))
  const pieces = [
    ...(front.preface ? [{ id: 'preface', title: 'Prólogo', text: front.preface }] : []),
    ...matter.map((m) => ({ id: m.id, title: m.title || MATTER_TITLES[m.kind] || '', text: m.text })),
  ]
  const back = (book.back?.items || []).map((m) => ({ id: m.id, title: m.title || MATTER_TITLES[m.kind] || '', text: m.text }))
  if (design.aboutText) back.push({ id: 'about-author', title: 'Sobre quien escribe', text: design.aboutText })
  for (const p of pieces) toc.push({ id: p.id, label: p.title, level: 0 })
  book.chapters.forEach((c, i) => {
    for (const part of c.parts || []) toc.push({ id: part.id, label: part.title, level: 0, part: true })
    const n = s.numberOf(i + 1)
    toc.push({ id: c.id, label: `${n ? `${n}. ` : ''}${c.title || ''}`, level: c.depth > 1 ? 1 : 0 })
  })
  for (const p of back) toc.push({ id: p.id, label: p.title, level: 0 })

  // index
  s.open('index', { section: 'front', head: '' }, true)
  s.block('Índice', { font: 'title', sz: size + 8, gap: 1.4 })
  s.y -= 12
  for (const e of toc) {
    if (s.y < s.bottom) s.newPage('index')
    const font = e.part ? 'title' : 'body'
    const indent = e.level * size * 1.2
    const room = measure - indent - 34
    const words = String(e.label || ' ').split(/\s+/).filter(Boolean)
    while (words.length > 1 && s.lineWidth(words, font, size) > room) words.pop()
    if (e.part) s.y -= lh * 0.35
    s.text(words, { x: s.left() + indent, font })
    const used = indent + s.lineWidth(words, font, size)
    const dot = s.width('body', '.', size)
    const dots = Math.max(0, Math.floor((measure - used - 30) / dot))
    if (dots > 2) s.text(['.'.repeat(dots)], { x: s.left() + used + 4, color: 'soft' })
    const ref = { t: 'text', words: [''], x: s.left() + measure, y: s.y, font: 'body', size, color: 'ink', extra: 0, right: true }
    s.page.items.push(ref)
    refs.push({ ref, id: e.id })
    s.y -= lh * 1.15
  }

  // body
  const piece = (p, section) => {
    s.open('opening', { section, head: p.title }, section === 'body')
    starts[p.id] = s.pages.length - 1
    s.heading(p.title)
    s.prose(p.text)
  }
  pieces.forEach((p) => piece(p, 'front'))
  let first = true
  book.chapters.forEach((c, i) => {
    for (const part of c.parts || []) {
      if ((part.depth || 1) > 1) continue
      s.open('plain', { section: 'body', head: part.title }, true)
      starts[part.id] = s.pages.length - 1
      s.y = trim.h * 0.62
      if (part.number) s.block(`Parte ${part.number}`, { font: 'italic', sz: size + 2, color: 'accent' })
      s.y -= 8
      s.block(part.title, { font: 'title', sz: size + 13, gap: 1.2 })
      first = false
    }
    s.open('opening', { section: 'body', head: c.title || book.title }, true)
    first = false
    starts[c.id] = s.pages.length - 1
    // a named group inside a part (a section on the second level) is printed above its first chapter
    for (const part of c.parts || []) {
      if ((part.depth || 1) > 1) {
        starts[part.id] = s.pages.length - 1
        s.y -= lh
        s.block(part.title, { font: 'italic', color: 'soft' })
      }
    }
    s.heading(c.title || '', { number: s.numberOf(i + 1) })
    if (c.date) {
      s.block(c.date, { font: 'italic', sz: size - 1, color: 'soft' })
      s.y -= lh * 0.8
    }
    let start = true
    s.columns(true)
    for (const b of c.blocks) {
      if (b.type === 'text') {
        if (b.rich) s.rich(b.rich, b.text.split('\n'))
        else s.prose(b.text, { chapterStart: start })
        start = false
      } else if (b.type === 'break') {
        s.newPage('body')
      } else if (b.type === 'audio') {
        if (s.y < s.bottom + lh) s.more()
        s.block(`[Audio${b.title ? `: ${b.title}` : ''}]`, { font: 'italic', sz: size - 1, color: 'soft' })
        s.y -= lh * 0.3
      } else if (b.type === 'image') s.image(b)
    }
    s.columns(false)
  })
  back.forEach((p) => piece(p, 'body'))

  if (!print && design.backText) {
    s.open('cover', { section: 'cover' })
    s.y = trim.h * 0.7
    for (const group of blocksOf(design.backText)) {
      for (const l of group) s.block(l, { align: 'left' })
      s.y -= lh * 0.6
    }
  }
  if (print && s.pages.length % 2 === 1) s.newPage('blank')

  // folios: roman for what comes before the first chapter, arabic from there on
  const bodyAt = s.pages.findIndex((p) => p.section === 'body')
  const folioOf = (i) => (bodyAt >= 0 && i >= bodyAt ? String(i - bodyAt + 1) : roman(i + 1))
  for (const { ref, id } of refs) {
    if (starts[id] != null) {
      const label = folioOf(starts[id])
      ref.words = [label]
      ref.x -= s.width('body', label, ref.size)
    }
  }
  s.pages.forEach((p, i) => {
    const recto = i % 2 === 0
    const lx = !print ? (trim.w - measure) / 2 : recto ? s.inside : s.mg.outside
    if (p.kind === 'body' || p.kind === 'opening' || p.kind === 'index') {
      const folio = folioOf(i)
      p.folio = folio
      const label = design.footerText ? `${design.footerText} · ${folio}` : folio
      p.items.push({ t: 'text', words: [label], x: lx + (measure - s.width('italic', label, 8.5)) / 2, y: s.mg.bottom / 2, font: 'italic', size: 8.5, color: 'soft', extra: 0, folio: true })
    }
    if (p.kind === 'body' && (print || design.headerText)) {
      let head = design.headerText || (recto ? p.head || book.title : book.title)
      const words = String(head || '').split(/\s+/).filter(Boolean)
      while (words.length > 1 && s.lineWidth(words, 'italic', 8.5) > measure) words.pop()
      if (words.length) p.items.push({ t: 'text', words, x: lx + (measure - s.lineWidth(words, 'italic', 8.5)) / 2, y: trim.h - s.mg.top / 2, font: 'italic', size: 8.5, color: 'soft', extra: 0, head: true })
    }
  })
  return { pages: s.pages, trim, margins: { ...s.mg, inside: s.inside }, starts: Object.fromEntries(Object.entries(starts).map(([id, i]) => [id, folioOf(i)])), at: starts }
}

/** The front cover of the screen PDF: the author's image, or one of three typeset compositions. */
function cover(s, book, design) {
  const { trim, size, measure } = s
  const key = book.front?.cover?.token || book.front?.cover?.url
  const dim = key && s.imageSize(key)
  if (dim) {
    const scale = Math.min((trim.w - 48) / dim.width, (trim.h - 48) / dim.height)
    const w = dim.width * scale
    const h = dim.height * scale
    s.page.items.push({ t: 'image', key, x: (trim.w - w) / 2, y: (trim.h - h) / 2, w, h })
    return
  }
  if (design.cover === 'classic') {
    s.page.items.push({ t: 'frame', x: 26, y: 26, w: trim.w - 52, h: trim.h - 52 })
    s.y = trim.h * 0.62
    s.block(book.title || '', { font: 'title', sz: size + 19, gap: 1.2, room: measure })
    s.y -= 10
    s.ornament()
    s.y = 110
  } else if (design.cover === 'modern') {
    s.page.items.push({ t: 'band', x: 0, y: trim.h * 0.34, w: trim.w, h: 3 })
    s.y = trim.h * 0.74
    s.block(book.title || '', { font: 'title', sz: size + 21, gap: 1.15, align: 'left' })
    s.y = trim.h * 0.28
  } else {
    s.y = trim.h * 0.7
    s.block((book.title || '').toUpperCase(), { font: 'title', sz: size + 8, gap: 1.5 })
    s.y -= 6
    s.block('· · ·', { color: 'accent' })
    s.y = 120
  }
  if (book.author) s.block(book.author, { font: 'italic', sz: size + 1, color: 'soft', align: design.cover === 'modern' ? 'left' : 'center' })
}

/**
 * book → { pages, trim, margins, starts }. In print the gutter is the one the final page count asks for.
 * env: { mode, width(font, text, size), images: Map(key → {width,height}), numberOf(n) }
 */
export function layoutBook(book, design, { mode = 'screen', width, images = new Map(), numberOf = () => '' }) {
  const cache = new Map()
  const measured = (font, str, size) => {
    const k = `${font}|${str}`
    let w = cache.get(k)
    if (w == null) {
      w = width(font, str, 1000)
      cache.set(k, w)
    }
    return (w * size) / 1000
  }
  const run = (gutter) => compose(book, design, { mode, width: measured, images, numberOf, gutter, imageSize: (k) => images.get(k) })
  let out = run(mode === 'print' ? gutterFor(150) : 0)
  if (mode === 'print') {
    const need = gutterFor(out.pages.length)
    if (need > out.margins.inside) out = run(need)
  }
  return out
}
