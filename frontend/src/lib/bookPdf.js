// A Writer's Studio book (a category read as a book) as a PDF, dressed in the chosen edition.
// Same fonts, page size and image handling as the single-writing PDF (poemPdf.js).
import { PDFDocument } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { PDF_STYLES, PAGE, M, UnsupportedScriptError, fitImage, fontBytes, hex, loadStudioImage, sanitize, wrap } from './poemPdf'
import { chapterNumber, getEdition } from '../reading/editions'

// edition -> the typographic family of the PDF (fonts, sizes); the paper colours come from the edition itself
const BASE = { antigua: 'clasico', clasica: 'clasico', moderna: 'moderno', mecanografiada: 'mecanografiado', horaAzul: 'clasico' }

/** The PDF style of an edition: its paper and ink over the matching family of fonts. */
export function styleForEdition(editionId) {
  const ed = getEdition(editionId)
  const base = PDF_STYLES[BASE[ed.id] || 'clasico']
  return { ...base, bg: ed.paper.bg, ink: ed.paper.ink, soft: ed.paper.soft, accent: ed.paper.accent, edition: ed }
}

/** Split text into display paragraphs (blank-line separated), each a list of verse lines. */
export function paragraphsOf(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.split('\n').map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim()))
    .filter((p) => p.length)
}

/** Every text of the book, to check the fonts can print it. */
export function bookText(book) {
  const f = book.front || {}
  return [book.title, book.subtitle, book.author, f.dedication, f.epigraph, f.preface, ...book.chapters.flatMap((c) => [c.title, ...c.blocks.flatMap((b) => [b.text, b.caption, b.title])])].filter(Boolean).join(' ')
}

/**
 * book: {title, subtitle, author, edition, front:{cover:{url}, dedication, epigraph, preface}, chapters:[{id,title,blocks}]}
 * Resolves with the PDF bytes. `fetchImage(src)` can be replaced in tests.
 */
export async function buildBookPdf(book, { fetchImage } = {}) {
  const st = styleForEdition(book.edition)
  const ed = st.edition
  const probe = await PDFDocument.create()
  probe.registerFontkit(fontkit)
  const probeFont = await probe.embedFont(await fontBytes(st.fonts.body), { subset: false })
  const supported = new Set(probeFont.getCharacterSet())
  const missing = [...new Set([...sanitize(bookText(book))].filter((c) => c.trim() && !supported.has(c.codePointAt(0))))]
  if (missing.length) throw new UnsupportedScriptError(`Caracteres no disponibles en la tipografía: ${missing.slice(0, 6).join(' ')}`)

  // One pass lays the book out; the index needs the page every chapter starts on, so the book is laid
  // out twice (the index takes the same room both times).
  const compose = async (starts) => {
    const doc = await PDFDocument.create()
    doc.registerFontkit(fontkit)
    const images = new Map() // embedded images belong to one document, so each pass embeds its own
    const getImage = (d, src, token) => {
      const key = token || src
      if (!images.has(key)) images.set(key, (fetchImage ? fetchImage(d, src) : loadStudioImage(d, src?.startsWith('/api/book-') ? src : token || src.split('/').pop())).catch(() => null))
      return images.get(key)
    }
    const [titleF, , body, italic] = await Promise.all([st.fonts.title, st.fonts.titleItalic, st.fonts.body, st.fonts.italic].map(async (u) => doc.embedFont(await fontBytes(u), { subset: false })))
    const ink = hex(st.ink)
    const soft = hex(st.soft)
    const accent = hex(st.accent)
    const measure = PAGE.w - M.left - M.right
    const size = st.bodySize
    const lh = size * st.leading
    const bottom = M.bottom + 10
    const pages = []
    const found = {}
    let page
    let y
    const newPage = (plain = false) => {
      page = doc.addPage([PAGE.w, PAGE.h])
      page.drawRectangle({ x: 0, y: 0, width: PAGE.w, height: PAGE.h, color: hex(st.bg) })
      pages.push({ page, plain })
      y = PAGE.h - M.top
      return page
    }
    const draw = (s, { font = body, sz = size, color = ink, align = 'left', x = M.left, yy = y } = {}) => {
      const w = font.widthOfTextAtSize(s, sz)
      const px = align === 'center' ? (PAGE.w - w) / 2 : align === 'right' ? PAGE.w - M.right - w : x
      page.drawText(s, { x: px, y: yy, size: sz, font, color })
    }
    const centered = (text, font, sz, color = ink, gap = 1.25) => {
      for (const l of wrap(sanitize(text), font, sz, measure)) {
        draw(l, { font, sz, color, align: 'center' })
        y -= sz * gap
      }
    }
    const ornament = () => {
      if (ed.separator === 'none') return
      if (ed.separator === 'rule') page.drawLine({ start: { x: PAGE.w / 2 - 22, y: y + 4 }, end: { x: PAGE.w / 2 + 22, y: y + 4 }, thickness: 0.5, color: accent })
      else if (ed.ornament && [...ed.ornament].every((ch) => supportedChar(ch))) draw(ed.ornament, { font: italic, sz: size, color: accent, align: 'center' })
      y -= lh
    }
    const supportedChar = (ch) => new Set(body.getCharacterSet()).has(ch.codePointAt(0)) || ch === ' '
    const writeParagraphs = (text, opts = {}) => {
      for (const lines of paragraphsOf(sanitize(text))) {
        for (const raw of lines) {
          const m = /^( *)(.*)$/.exec(raw)
          wrap(m[2], opts.font || body, size, measure).forEach((p, i) => {
            if (y < bottom) newPage()
            draw(p, { x: M.left + (i ? size * 1.6 : 0), font: opts.font || body, color: opts.color || ink, align: opts.align || 'left' })
            y -= lh
          })
        }
        y -= lh * 0.55
      }
    }

    // 1 · cover
    newPage(true)
    const cover = book.front?.cover
    const coverImg = cover?.url ? await getImage(doc, cover.url, cover.token) : null
    if (coverImg) {
      const { width, height } = fitImage(coverImg.width, coverImg.height, PAGE.w - 48, PAGE.h - 48)
      page.drawImage(coverImg, { x: (PAGE.w - width) / 2, y: (PAGE.h - height) / 2, width, height })
    } else {
      page.drawRectangle({ x: 26, y: 26, width: PAGE.w - 52, height: PAGE.h - 52, borderColor: accent, borderWidth: 1.2, opacity: 0, borderOpacity: 1 })
      y = PAGE.h * 0.62
      centered(book.title || '', titleF, st.titleSize + 8, ink, 1.2)
      y -= 10
      ornament()
      y = 110
      if (book.author) centered(book.author, italic, size + 1, soft)
    }

    // 2 · title page
    newPage(true)
    y = PAGE.h * 0.62
    centered(st.upperTitle ? (book.title || '').toUpperCase() : book.title || '', titleF, st.titleSize + 4, ink, 1.2)
    if (book.subtitle) {
      y -= 6
      centered(book.subtitle, italic, size + 1, soft)
    }
    y -= 14
    ornament()
    if (book.author) {
      y = 120
      centered(book.author, body, size, ink)
    }

    // 3 · dedication, epigraph
    if (book.front?.dedication) {
      newPage(true)
      y = PAGE.h * 0.55
      for (const lines of paragraphsOf(sanitize(book.front.dedication))) for (const l of lines) for (const p of wrap(l, italic, size, measure * 0.6)) (draw(p, { font: italic, align: 'right' }), (y -= lh))
    }
    if (book.front?.epigraph) {
      newPage(true)
      y = PAGE.h * 0.55
      for (const lines of paragraphsOf(sanitize(book.front.epigraph))) for (const l of lines) for (const p of wrap(l, italic, size, measure * 0.7)) (draw(p, { font: italic, color: soft, x: M.left + measure * 0.28 }), (y -= lh))
    }

    // 4 · index
    newPage()
    centered('Índice', titleF, st.titleSize - 3, ink, 1.4)
    y -= 12
    const entries = []
    if (book.front?.preface) entries.push({ id: 'preface', label: 'Prólogo' })
    book.chapters.forEach((c, i) => {
      const n = chapterNumber(ed, i + 1)
      entries.push({ id: c.id, label: `${n ? `${n}. ` : ''}${c.title || ''}` })
    })
    for (const e of entries) {
      if (y < bottom) newPage()
      const label = wrap(sanitize(e.label), body, size, measure - 28)[0] || ''
      const num = String(starts?.[e.id] ?? '')
      draw(label, {})
      const lw = body.widthOfTextAtSize(label, size)
      const nw = body.widthOfTextAtSize(num, size)
      const dots = Math.max(0, Math.floor((measure - lw - nw - 8) / body.widthOfTextAtSize('.', size)))
      if (dots > 2) draw('.'.repeat(dots), { x: M.left + lw + 4, color: soft })
      draw(num, { align: 'right' })
      y -= lh * 1.15
    }

    // 5 · preface and chapters, each on a new page
    if (book.front?.preface) {
      newPage()
      found.preface = pages.length
      centered('Prólogo', titleF, st.titleSize - 3, ink, 1.4)
      y -= 14
      writeParagraphs(book.front.preface)
    }
    for (const [i, c] of book.chapters.entries()) {
      newPage()
      found[c.id] = pages.length
      y -= 24
      const n = chapterNumber(ed, i + 1)
      if (n) {
        draw(n, { font: italic, sz: size + 1, color: accent, align: 'center' })
        y -= size * 1.8
      }
      centered(st.upperTitle ? (c.title || '').toUpperCase() : c.title || '', titleF, st.titleSize - 3, ink, 1.2)
      y -= 6
      ornament()
      y -= 16
      for (const b of c.blocks) {
        if (b.type === 'text') writeParagraphs(b.text)
        else if (b.type === 'audio') {
          if (y < bottom + lh) newPage()
          centered(`[Audio${b.title ? `: ${b.title}` : ''}]`, italic, size - 1, soft, 1.5)
          y -= lh * 0.3
        } else if (b.type === 'image') {
          const img = await getImage(doc, b.src, b.token)
          if (!img) {
            centered('[Imagen no disponible]', italic, size - 1, soft, 1.5)
            continue
          }
          const { width, height } = fitImage(img.width * 0.75, img.height * 0.75, measure, Math.min(PAGE.h - M.top - bottom - lh * 3, 300))
          if (y - height < bottom) newPage()
          y -= height
          page.drawImage(img, { x: (PAGE.w - width) / 2, y, width, height })
          y -= lh * 0.6
          if (b.caption) centered(b.caption, italic, size - 1.2, soft, 1.4)
          y -= lh * 0.4
        }
      }
    }

    pages.forEach(({ page: p, plain }, i) => {
      if (plain) return
      const label = String(i + 1)
      const w = italic.widthOfTextAtSize(label, 8.5)
      p.drawText(label, { x: (PAGE.w - w) / 2, y: 30, size: 8.5, font: italic, color: soft })
    })
    doc.setTitle(book.title || 'Libro')
    if (book.author) doc.setAuthor(book.author)
    doc.setCreator("BookTracker · Writer's Studio")
    doc.setProducer('BookTracker (pdf-lib)')
    return { doc, starts: found }
  }

  const first = await compose(null)
  const second = await compose(first.starts)
  return second.doc.save()
}

export async function downloadBookPdf(book) {
  const bytes = await buildBookPdf(book)
  const blob = new Blob([bytes], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const name = (book.title || 'libro').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 80) || 'libro'
  a.download = `${name}.pdf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
  return blob.size
}
