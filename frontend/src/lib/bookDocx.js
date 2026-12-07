// A Writer's Studio book as a Word document, made in the browser. Two shapes:
//   'book':       the page size, margins and letters of the book's design, parts and chapters as headings.
//   'manuscript': what a publisher or a contest asks for: A4, Courier 12, double spacing, 2,5 cm margins,
//                 a header with author, title and page number, and a title page with the word count.
// Word uses the fonts by name: they print as designed where they are installed.
import { AlignmentType, Document, Header, HeadingLevel, ImageRun, Packer, PageBreak, PageNumber, Paragraph, TableOfContents, TextRun } from 'docx'
import { chapterNumber, getEdition } from '../reading/editions'
import { BODY_FONTS, LEADINGS, MARGINS, SEPARATORS, TRIMS, resolveDesign } from './print/design'
import { blocksOf } from './print/layout'
import { authHeaders } from './api'

const SCENE = /^\s*(\*\s*\*\s*\*|⁂|\*|-{3,}|~)\s*$/
const twip = (pt) => Math.round(pt * 20)
const TITLES = { preface: 'Prólogo', acknowledgements: 'Agradecimientos', about: 'Sobre quien escribe', afterword: 'Epílogo', other: 'Otras obras' }
const SHORT = ['credits', 'dedication', 'epigraph']

export const wordCount = (book) => book.chapters.reduce((n, c) => n + c.blocks.reduce((m, b) => m + (b.type === 'text' ? (b.text.match(/\S*[\p{L}\p{N}]\S*/gu) || []).length : 0), 0), 0)

async function fetchBytes(src, token) {
  const priv = /^\/api\/(book-|studio\/editions\/)/.test(src || '')
  const res = await fetch(priv ? src : `/api/studio/media/${token || src.split('/').pop()}`, priv ? { headers: authHeaders() } : undefined)
  if (!res.ok) throw new Error('missing')
  const blob = await res.blob()
  let data = new Uint8Array(await blob.arrayBuffer())
  const png = data[0] === 0x89 && data[1] === 0x50
  const jpg = data[0] === 0xff && data[1] === 0xd8
  const bmp = await createImageBitmap(blob)
  if (!png && !jpg) {
    // Word does not read WebP: redraw it as PNG
    const canvas = document.createElement('canvas')
    canvas.width = bmp.width
    canvas.height = bmp.height
    canvas.getContext('2d').drawImage(bmp, 0, 0)
    data = new Uint8Array(await (await new Promise((r) => canvas.toBlob(r, 'image/png'))).arrayBuffer())
  }
  return { data, type: jpg ? 'jpg' : 'png', width: bmp.width, height: bmp.height }
}

export async function buildBookDocx(book, { mode = 'book', fetchImage = fetchBytes } = {}) {
  const manuscript = mode === 'manuscript'
  const design = resolveDesign(book.edition, book.design)
  const ed = getEdition(book.edition)
  const trim = manuscript ? { w: 595.28, h: 841.89 } : TRIMS[design.trim]
  const mg = manuscript ? { top: 71, bottom: 71, outside: 71, inside: 71 } : MARGINS[design.margins]
  const font = manuscript ? 'Courier New' : BODY_FONTS[design.bodyFont]
  const titleFont = manuscript ? 'Courier New' : BODY_FONTS[design.titleFont]
  const size = manuscript ? 12 : design.size
  const line = manuscript ? 480 : Math.round(240 * (LEADINGS[design.leading].value / 1.2))
  const indent = manuscript || design.indent ? twip(manuscript ? 36 : size * 1.4) : 0
  const justify = !manuscript && design.justify
  const out = []
  let started = false

  const run = (text, extra = {}) => new TextRun({ text, ...extra })
  const p = (children, opts = {}) => out.push(new Paragraph({ children: Array.isArray(children) ? children : [children], ...opts }))
  const newPage = () => {
    const first = !started
    started = true
    return !first
  }
  const centered = (text, extra = {}, opts = {}) => p(run(text, extra), { alignment: AlignmentType.CENTER, ...opts })
  const heading = (text, level, opts = {}) => p(run(text), { heading: level, alignment: AlignmentType.CENTER, ...opts })

  const prose = (src) => {
    let first = true
    for (const group of blocksOf(src)) {
      if (group.length === 1 && SCENE.test(group[0])) {
        centered(manuscript ? '#' : SEPARATORS[design.separator] || '* * *')
        first = true
        continue
      }
      const verse = group.length > 1 && group.every((l) => l.length < 90)
      if (verse) {
        group.forEach((l, i) => p(run(l), { spacing: { before: i ? 0 : twip(size * 0.6), after: i === group.length - 1 ? twip(size * 0.6) : 0 } }))
      } else {
        for (const l of group) {
          p(run(l.trim()), { alignment: justify ? AlignmentType.JUSTIFIED : AlignmentType.LEFT, indent: indent && !first ? { firstLine: indent } : undefined, spacing: indent ? undefined : { after: twip(size * 0.6) } })
          first = false
        }
      }
      first = false
    }
  }

  const piece = (m, level = HeadingLevel.HEADING_1) => {
    const label = m.title || TITLES[m.kind] || ''
    if (SHORT.includes(m.kind)) {
      let brk = newPage()
      for (const group of blocksOf(m.text)) {
        for (const l of group) {
          p(run(l, { italics: m.kind !== 'credits' }), { alignment: m.kind === 'dedication' ? AlignmentType.RIGHT : AlignmentType.LEFT, pageBreakBefore: brk })
          brk = false
        }
      }
      return
    }
    if (label) heading(label, level, { pageBreakBefore: newPage() })
    else p(run(''), { pageBreakBefore: newPage() })
    prose(m.text)
  }

  // title page
  newPage()
  if (manuscript) {
    p(run(book.author || ''))
    p(run(`${wordCount(book).toLocaleString('es-ES')} palabras`))
    centered((book.title || '').toUpperCase(), {}, { spacing: { before: twip(220) } })
    if (book.subtitle) centered(book.subtitle)
    if (book.author) centered(`de ${book.author}`)
  } else {
    centered(book.title || '', { font: titleFont, size: (size + 16) * 2 }, { spacing: { before: twip(trim.h * 0.22) } })
    if (book.subtitle) centered(book.subtitle, { italics: true })
    if (book.author) centered(book.author, {}, { spacing: { before: twip(trim.h * 0.2) } })
  }

  const front = book.front || {}
  const items = front.items || []
  const old = [
    front.dedication && { kind: 'dedication', text: front.dedication },
    front.epigraph && { kind: 'epigraph', text: front.epigraph },
  ].filter(Boolean)
  if (!manuscript) for (const m of items.filter((m) => m.kind === 'credits')) piece(m)
  for (const m of [...old, ...items.filter((m) => m.kind === 'dedication' || m.kind === 'epigraph')]) piece(m)
  if (front.preface) piece({ kind: 'preface', text: front.preface })
  for (const m of items.filter((m) => !SHORT.includes(m.kind))) piece(m)

  // The table of contents is a Word field built from the headings: Word (and LibreOffice) fill in the page
  // numbers when the file is opened (updateFields). A manuscript for a publisher goes without one.
  if (!manuscript && book.chapters.length > 1) {
    centered('Índice', { font: titleFont, size: (size + 8) * 2 }, { pageBreakBefore: newPage(), spacing: { after: twip(size * 2) } })
    out.push(new TableOfContents('Índice', { hyperlink: true, headingStyleRange: '1-2' }))
  }

  const hasParts = book.chapters.some((c) => (c.parts || []).some((x) => (x.depth || 1) === 1))
  const chapterLevel = hasParts ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_1
  const images = []
  for (const [i, c] of book.chapters.entries()) {
    let brk = true
    for (const part of c.parts || []) {
      if ((part.depth || 1) === 1) {
        heading(`${part.number ? `Parte ${part.number}. ` : ''}${part.title}`, HeadingLevel.HEADING_1, { pageBreakBefore: newPage(), spacing: { before: twip(trim.h * 0.2) } })
        brk = true
      } else centered(part.title, { italics: true }, { pageBreakBefore: brk && !(brk = false) ? true : false })
    }
    const n = manuscript ? '' : chapterNumber(ed, i + 1)
    heading(`${n ? `${n}. ` : ''}${c.title || ''}`, chapterLevel, { pageBreakBefore: brk && newPage(), spacing: { after: twip(size * 2) } })
    for (const b of c.blocks) {
      if (b.type === 'text') prose(b.text)
      else if (b.type === 'break') p(new PageBreak())
      else if (b.type === 'audio') centered(`[Audio${b.title ? `: ${b.title}` : ''}]`, { italics: true })
      else if (b.type === 'image') {
        const img = await fetchImage(b.src, b.token).catch(() => null)
        if (!img) {
          centered('[Imagen no disponible]', { italics: true })
          continue
        }
        const maxW = ((trim.w - mg.inside - mg.outside) / 72) * 96
        const maxH = ((trim.h * 0.55) / 72) * 96
        const scale = Math.min(1, maxW / img.width, maxH / img.height)
        images.push(img)
        p(new ImageRun({ type: img.type, data: img.data, transformation: { width: Math.round(img.width * scale), height: Math.round(img.height * scale) }, altText: { name: 'Imagen', title: b.caption || 'Imagen', description: b.caption || 'Imagen' } }), { alignment: AlignmentType.CENTER })
        if (b.caption) centered(b.caption, { italics: true })
      }
    }
  }
  for (const m of book.back?.items || []) piece(m)
  if (!manuscript && design.aboutText) piece({ kind: 'about', text: design.aboutText })

  const headingStyle = (id, name, sz) => ({ id, name, basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: titleFont, size: sz * 2, bold: false, color: '000000' }, paragraph: { spacing: { before: 240, after: 240 } } })
  const surname = String(book.author || '').trim().split(/\s+/).pop() || ''
  const doc = new Document({
    features: { updateFields: !manuscript },
    creator: book.author || 'BookTracker',
    title: book.title || 'Libro',
    description: book.meta?.description || '',
    keywords: (book.meta?.tags || []).join(', '),
    styles: {
      default: { document: { run: { font, size: size * 2 }, paragraph: { spacing: { line } } } },
      paragraphStyles: [headingStyle('Heading1', 'Heading 1', manuscript ? 12 : size + 8), headingStyle('Heading2', 'Heading 2', manuscript ? 12 : size + 5)],
    },
    sections: [
      {
        properties: { titlePage: manuscript, page: { size: { width: twip(trim.w), height: twip(trim.h) }, margin: { top: twip(mg.top), bottom: twip(mg.bottom), left: twip(mg.inside), right: twip(mg.outside) } } },
        headers: manuscript
          ? { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: [`${surname} / ${book.title || ''} / `, PageNumber.CURRENT] })] })] }) }
          : undefined,
        children: out,
      },
    ],
  })
  return Packer.toBlob(doc)
}

export async function downloadBookDocx(book, { mode = 'book' } = {}) {
  const blob = await buildBookDocx(book, { mode })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const name = (book.title || 'libro').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 80) || 'libro'
  a.download = `${name}${mode === 'manuscript' ? ' - manuscrito' : ''}.docx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
  return blob.size
}
