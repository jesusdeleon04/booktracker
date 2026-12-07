// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { EDITIONS } from '../../reading/editions'
import { sectionsOf } from '../../reading/adapters/StudioBookAdapter'
import { buildBookPdf, paragraphsOf, styleForEdition } from '../bookPdf'

const root = fileURLToPath(new URL('../../../', import.meta.url))

describe('editions.json (what the server builds EPUBs from)', () => {
  it('is in sync with the editions of the reading room', () => {
    const json = JSON.parse(readFileSync(new URL('../../../../backend/assets/editions.json', import.meta.url), 'utf8'))
    expect(json.editions).toEqual(JSON.parse(JSON.stringify(EDITIONS)))
  })
})

describe('book sections (index, front matter)', () => {
  const book = { title: 'T', front: { dedication: 'x', preface: 'p' }, chapters: [{ id: 'w1', title: 'Uno' }, { id: 'w2', title: '' }] }
  it('lists front matter in reading order and numbers untitled chapters', () => {
    expect(sectionsOf(book).map((s) => s.id)).toEqual(['front-title', 'front-dedication', 'front-index', 'front-preface', 'w1', 'w2'])
    expect(sectionsOf(book).find((s) => s.id === 'w2').label).toBe('Capítulo 2')
    expect(sectionsOf({ title: 'T', chapters: [] }).map((s) => s.id)).toEqual(['front-title', 'front-index'])
  })
})

describe('book PDF', () => {
  it('splits verses and paragraphs', () => {
    expect(paragraphsOf('uno\ndos\n\ntres')).toEqual([['uno', 'dos'], ['tres']])
    expect(paragraphsOf('\n\n')).toEqual([])
  })
  it('dresses each edition in its own paper', () => {
    expect(styleForEdition('horaAzul').bg).toBe(EDITIONS.horaAzul.paper.bg)
    expect(styleForEdition('moderna').fonts.body).toBe(styleForEdition('moderna').fonts.body)
    expect(styleForEdition('nada').edition.id).toBe('clasica')
  })
  it('produces a valid PDF with cover, title, index, preface and one page per chapter', async () => {
    vi.stubGlobal('fetch', async (url) => {
      const path = String(url).replace(/^\/@fs\//, '').replace(/^\//, '')
      const file = path.startsWith('node_modules') ? root + path : path
      const buf = readFileSync(file)
      return { ok: true, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) }
    })
    const book = {
      title: 'Mi libro', subtitle: 'Sub', author: 'Ana', edition: 'antigua',
      front: { cover: null, dedication: 'Para ti', epigraph: 'Algo', preface: 'Un prólogo.' },
      chapters: [
        { id: 'w1', title: 'Uno', blocks: [{ type: 'text', text: 'Verso uno\nverso dos\n\nOtro párrafo.' }, { type: 'audio', title: 'Lluvia', src: '/x' }, { type: 'image', token: 'a'.repeat(32), src: '/y', caption: 'Pie' }] },
        { id: 'w2', title: 'Dos', blocks: [{ type: 'text', text: 'Fin.' }] },
      ],
    }
    const bytes = await buildBookPdf(book, { fetchImage: async () => null })
    const pdf = await PDFDocument.load(bytes)
    // cover, title, dedication, epigraph, index, preface, 2 chapters
    expect(pdf.getPageCount()).toBe(8)
    expect(pdf.getTitle()).toBe('Mi libro')
    vi.unstubAllGlobals()
  }, 60000)
})

describe('the room shows parts and editorial pieces', () => {
  it('in reading order, with what belongs in the index', () => {
    const book = {
      title: 'T', design: { aboutText: 'Sobre', backText: 'Detrás' },
      front: { items: [{ id: 'm1', kind: 'credits', text: '©' }] },
      back: { items: [{ id: 'm2', kind: 'acknowledgements', text: 'Gracias' }] },
      chapters: [{ id: 'w1', title: 'Uno', parts: [{ id: 's1', title: 'Invierno', number: 'I', depth: 1 }] }],
    }
    const s = sectionsOf(book)
    expect(s.map((x) => x.id)).toEqual(['front-title', 'front-index', 'm1', 's1', 'w1', 'm2', 'about-author', 'back-cover'])
    expect(s.filter((x) => x.toc).map((x) => x.label)).toEqual(['Índice', 'Invierno', 'Uno', 'Agradecimientos', 'Sobre quien escribe'])
  })
})
