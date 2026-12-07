// A Writer's Studio book as a PDF, set as the author designed it. The pages are laid out in
// print/layout.js and drawn in print/render.js; this is what the app calls.
//   mode 'screen': cover, back cover, the edition's paper colour.
//   mode 'print':  the interior for a print shop (trim size, mirrored margins, black ink, no cover).
import { PDF_STYLES, loadStudioImage } from './poemPdf'
import { chapterNumber, getEdition } from '../reading/editions'
import { resolveDesign } from './print/design'
import { blocksOf, layoutBook } from './print/layout'
import { drawPages, openDocument } from './print/render'
import { facesOf } from './print/rich'

const BASE = { antigua: 'clasico', clasica: 'clasico', moderna: 'moderno', mecanografiada: 'mecanografiado', horaAzul: 'clasico' }

/** The PDF style of an edition: its paper and ink over the matching family of fonts. */
export function styleForEdition(editionId) {
  const ed = getEdition(editionId)
  const base = PDF_STYLES[BASE[ed.id] || 'clasico']
  return { ...base, bg: ed.paper.bg, ink: ed.paper.ink, soft: ed.paper.soft, accent: ed.paper.accent, edition: ed }
}

/** Split text into display paragraphs (blank-line separated), each a list of verse lines. */
export const paragraphsOf = blocksOf

/** Every text of the book, to check the fonts can print it. */
export function bookText(book) {
  const f = book.front || {}
  const d = book.design || {}
  return [
    book.title, book.subtitle, book.author, f.dedication, f.epigraph, f.preface, d.backText, d.aboutText, d.headerText, d.footerText,
    ...(f.items || []).flatMap((m) => [m.title, m.text]),
    ...(book.back?.items || []).flatMap((m) => [m.title, m.text]),
    ...book.chapters.flatMap((c) => [c.title, c.date, ...(c.parts || []).map((p) => p.title), ...c.blocks.flatMap((b) => [b.text, b.caption, b.title])]),
  ].filter(Boolean).join(' ')
}

/** Every image the book shows: { key, src, token }. */
function imagesOf(book, mode) {
  const out = []
  const cover = book.front?.cover
  if (mode !== 'print' && cover?.url) out.push({ key: cover.token || cover.url, src: cover.url, token: cover.token })
  for (const c of book.chapters) for (const b of c.blocks) if (b.type === 'image') out.push({ key: b.token || b.src, src: b.src, token: b.token })
  return out
}

/**
 * book: { title, subtitle, author, edition, design, front, back, chapters: [{id, title, blocks, parts?}] }
 * Resolves with the PDF bytes. `fetchImage(doc, src)` can be replaced in tests.
 */
export async function buildBookPdf(book, { fetchImage, mode = 'screen', onLayout } = {}) {
  const design = resolveDesign(book.edition, book.design)
  const ed = getEdition(book.edition)
  const tools = await openDocument(design, bookText(book), facesOf(book, design))

  const images = new Map() // key → embedded image
  for (const { key, src, token } of imagesOf(book, mode)) {
    if (images.has(key)) continue
    const get = fetchImage ? fetchImage(tools.doc, src) : loadStudioImage(tools.doc, /^\/api\/(book-|studio\/editions\/)/.test(src || '') ? src : token || src.split('/').pop())
    const img = await Promise.resolve(get).catch(() => null)
    if (img) images.set(key, img)
  }

  const layout = layoutBook(book, design, { mode, width: tools.width, images, numberOf: (n) => chapterNumber({ ...ed, numbering: design.numbering }, n) })
  onLayout?.(layout, images)

  const colors = mode === 'print'
    ? { ink: '#000000', soft: '#444444', accent: '#333333' }
    : { ink: ed.paper.ink, soft: ed.paper.soft, accent: ed.paper.accent, bg: ed.paper.bg }
  drawPages(tools, layout, { colors, images })
  const { doc } = tools
  doc.setTitle(book.title || 'Libro')
  if (book.meta?.description) doc.setSubject(book.meta.description)
  if (book.meta?.tags?.length) doc.setKeywords(book.meta.tags)
  if (book.author) doc.setAuthor(book.author)
  doc.setCreator("BookTracker · Writer's Studio")
  doc.setProducer('BookTracker (pdf-lib)')
  return doc.save()
}

export async function downloadBookPdf(book, { mode = 'screen' } = {}) {
  const bytes = await buildBookPdf(book, { mode })
  const blob = new Blob([bytes], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const name = (book.title || 'libro').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 80) || 'libro'
  a.download = `${name}${mode === 'print' ? ' - imprenta' : ''}.pdf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
  return blob.size
}
