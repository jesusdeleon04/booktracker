// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PDFDocument } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { TRIMS, gutterFor, resolveDesign } from '../print/design'
import { breakPoints } from '../print/hyphenate'
import { breakLines } from '../print/linebreak'
import { layoutBook, roman } from '../print/layout'
import { buildBookPdf } from '../bookPdf'

const root = fileURLToPath(new URL('../../../', import.meta.url))
beforeAll(() => {
  vi.stubGlobal('fetch', async (url) => {
    const path = String(url).replace(/^\/@fs\//, '').replace(/^\//, '')
    const buf = readFileSync(path.startsWith('node_modules') ? root + path : path)
    return { ok: true, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }
  })
})
afterAll(() => vi.unstubAllGlobals())

// every character is half the size wide: enough to reason about pages without fonts
const width = (_font, s, size) => s.length * size * 0.5
const para = 'La lluvia caía sobre el tejado de la casa vieja mientras alguien, abajo, encendía la lámpara de la cocina y esperaba.'
const chapter = (i, paragraphs = 12, extra = {}) => ({ id: `w${i}`, title: `Capítulo ${i}`, blocks: [{ type: 'text', text: Array(paragraphs).fill(para).join('\n\n') }], ...extra })
const book = (n = 4, extra = {}) => ({ title: 'La casa', author: 'Ana', edition: 'clasica', front: {}, chapters: Array.from({ length: n }, (_, i) => chapter(i + 1)), ...extra })
const lay = (b, mode, chosen) => layoutBook(b, resolveDesign(b.edition, chosen), { mode, width })
const textsOf = (page) => page.items.filter((i) => i.t === 'text' && !i.head && !i.folio)

describe('design', () => {
  it('takes the edition defaults and only valid choices on top', () => {
    const d = resolveDesign('moderna', { trim: '6x9', size: 12, bodyFont: 'nada', margins: 'enormes', justify: true })
    expect(d).toMatchObject({ trim: '6x9', size: 12, bodyFont: 'sans', margins: 'normal', justify: true, indent: false })
    expect(resolveDesign('clasica', null).trim).toBe('a5')
  })
  it('asks for a wider gutter as the book grows (KDP)', () => {
    expect([100, 200, 400, 600, 800].map(gutterFor)).toEqual([27, 36, 45, 54, 63])
  })
})

describe('lines', () => {
  it('breaks Spanish words only between syllables', () => {
    const cuts = (w) => breakPoints(w).map((p) => `${w.slice(0, p)}-${w.slice(p)}`)
    expect(cuts('lámpara')).toEqual(['lám-para'])
    expect(cuts('carretera')).toEqual(['ca-rretera', 'carre-tera'])
    expect(cuts('cuchillo')).toEqual(['cu-chillo', 'cuchi-llo'])
    expect(cuts('hombre')).toEqual(['hom-bre'])
    expect(cuts('sol')).toEqual([])
  })
  it('never loses or reorders a letter', () => {
    const words = 'una carretera larguísima atravesaba la llanura interminablemente'.split(' ')
    const lines = breakLines(words, { width: (s) => s.length, space: 1, widthFor: () => 11, hyphenate: true })
    const joined = lines.map((l) => (l.hyphenated ? l.words.join(' ').slice(0, -1) : `${l.words.join(' ')} `)).join('').trim()
    expect(joined).toBe(words.join(' '))
    expect(lines.every((l) => l.words.join(' ').length <= 11)).toBe(true)
  })
})

describe('print layout (the interior of a paperback)', () => {
  const out = lay(book(4), 'print')

  it('has no cover, an even number of pages and every chapter on a right-hand page', () => {
    expect(out.pages.some((p) => p.kind === 'cover')).toBe(false)
    expect(out.pages.length % 2).toBe(0)
    const openings = out.pages.map((p, i) => (p.kind === 'opening' ? i : null)).filter((i) => i != null)
    expect(openings).toHaveLength(4)
    expect(openings.every((i) => i % 2 === 0)).toBe(true)
  })

  it('mirrors the margins: the inside one is by the spine', () => {
    const out = lay({ ...book(1), chapters: [chapter(1, 60)] }, 'print')
    const body = out.pages.map((p, i) => [p, i]).filter(([p]) => p.kind === 'body')
    const minX = ([p]) => Math.min(...textsOf(p).map((t) => t.x))
    const recto = body.find(([, i]) => i % 2 === 0)
    const verso = body.find(([, i]) => i % 2 === 1)
    expect(minX(recto)).toBeCloseTo(out.margins.inside, 1)
    expect(minX(verso)).toBeCloseTo(out.margins.outside, 1)
  })

  it('numbers the body from 1, the front matter in roman, and the index points to those pages', () => {
    expect(roman(4)).toBe('iv')
    const first = out.pages.find((p) => p.kind === 'opening')
    expect(first.folio).toBe('1')
    expect(out.pages.find((p) => p.kind === 'index').folio).toMatch(/^[ivx]+$/)
    const index = out.pages.find((p) => p.kind === 'index').items.filter((i) => i.right).map((i) => i.words[0])
    expect(index).toEqual([out.starts.w1, out.starts.w2, out.starts.w3, out.starts.w4])
    expect(blankOrPlain(out.pages).every((p) => p.folio === undefined)).toBe(true)
  })

  it('puts running heads on body pages: the book on the left, the chapter on the right', () => {
    const heads = out.pages.map((p, i) => [i % 2, p.items.find((x) => x.head)?.words.join(' '), p.kind]).filter(([, h]) => h)
    expect(heads.every(([, , kind]) => kind === 'body')).toBe(true)
    expect(heads.filter(([side]) => side === 1).every(([, h]) => h === 'La casa')).toBe(true)
    expect(heads.filter(([side]) => side === 0).every(([, h]) => h.startsWith('Capítulo'))).toBe(true)
  })

  it('never leaves a single line of a paragraph alone on a page (widows and orphans)', () => {
    const long = book(1)
    long.chapters = [chapter(1, 60)]
    for (const size of [10, 11, 12, 13]) {
      const o = lay(long, 'print', { size })
      const pages = o.pages.filter((p) => p.kind === 'body' || p.kind === 'opening')
      // a paragraph here starts with «La lluvia»; its last line ends with «esperaba.»
      for (const [k, p] of pages.entries()) {
        const lines = textsOf(p).filter((t) => t.font === 'body')
        if (!lines.length || k === 0) continue
        expect(lines[0].words.join(' ')).not.toMatch(/^(esperaba\.)$/)
        const lastLine = lines.at(-1).words.join(' ')
        if (k < pages.length - 1) expect(lastLine.startsWith('La lluvia')).toBe(false)
      }
    }
  })

  it('keeps every word of the text, whatever the page size', () => {
    const b = book(2)
    for (const trim of Object.keys(TRIMS)) {
      const o = lay(b, 'print', { trim, dropcap: false, justify: false })
      const words = o.pages.filter((p) => p.kind === 'body' || p.kind === 'opening').flatMap((p) => textsOf(p).filter((t) => t.font === 'body').flatMap((t) => t.words)).join(' ')
      expect(words.split('lámpara').length - 1).toBe(24)
    }
  })

  it('puts parts on their own right-hand page and lists them in the index', () => {
    const b = book(2)
    b.chapters[0].parts = [{ id: 's1', title: 'El invierno', number: 'I', depth: 1 }]
    const o = lay(b, 'print')
    const at = o.pages.findIndex((p) => textsOf(p).some((t) => t.words.join(' ') === 'Parte I'))
    expect(at % 2).toBe(0)
    expect(o.pages[at].folio).toBeUndefined()
    expect(textsOf(o.pages.find((p) => p.kind === 'index')).map((t) => t.words.join(' '))).toContain('El invierno')
  })
})

const blankOrPlain = (pages) => pages.filter((p) => p.kind === 'blank' || p.kind === 'plain')

describe('screen layout', () => {
  it('opens with the cover and closes with the back cover text, without blank pages', () => {
    const o = lay({ ...book(2), design: null }, 'screen', { backText: 'Diez años después.' })
    expect(o.pages[0].kind).toBe('cover')
    expect(o.pages.at(-1).kind).toBe('cover')
    expect(o.pages.some((p) => p.kind === 'blank')).toBe(false)
  })
})

describe('the PDF itself', () => {
  const read = async (bytes) => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false }).promise
    const pages = []
    for (let i = 1; i <= doc.numPages; i++) pages.push((await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ').replace(/\s+/g, ' '))
    return pages
  }

  it('in print has the trim size asked for, and its text can be copied with its accents and spaces', async () => {
    const bytes = await buildBookPdf({ ...book(2), design: { trim: '6x9' } }, { mode: 'print' })
    const pdf = await PDFDocument.load(bytes)
    expect(pdf.getPage(0).getSize()).toEqual({ width: 432, height: 648 })
    const text = (await read(bytes)).join(' ')
    expect(text).toContain('Índice')
    expect(text).toMatch(/lluvia caía sobre el/)
  }, 60000)

  it('sets a long book quickly (it used to take 3,6 s for every thousand words)', async () => {
    const b = { ...book(1), chapters: Array.from({ length: 20 }, (_, i) => chapter(i + 1, 100)) } // 42.000 palabras
    const t0 = performance.now()
    const bytes = await buildBookPdf(b, { mode: 'print' })
    const took = performance.now() - t0
    console.log(`PDF de 42.000 palabras: ${Math.round(took)} ms, ${(bytes.length / 1048576).toFixed(2)} MB`)
    expect(took).toBeLessThan(15000)
  }, 120000)
})

describe('before going to print', () => {
  it('names what to look at, errors first, and finds low resolution pictures', async () => {
    const { preflight } = await import('../print/preflight')
    const b = {
      title: 'T', front: {},
      chapters: [
        { id: 'w1', title: 'Uno', blocks: [{ type: 'text', text: 'Llegó tarde tarde.' }, { type: 'image', token: 'a', caption: '' }, { type: 'audio', title: 'x' }] },
        { id: 'w2', title: 'Sin título', blocks: [] },
      ],
    }
    const images = new Map([['a', { width: 300, height: 200 }]])
    const layout = layoutBook(b, resolveDesign('clasica'), { mode: 'print', width, images })
    const found = preflight(b, layout, images)
    expect(found[0].level).toBe('error')
    const text = found.map((f) => f.text).join(' | ')
    expect(text).toMatch(/no tiene texto/)
    expect(text).toMatch(/puntos por pulgada/)
    expect(text).toMatch(/al menos 24/)
    expect(text).toMatch(/1 posible error/)
    expect(text).toMatch(/no suenan/)
    expect(text).toMatch(/créditos/)
  })
})
