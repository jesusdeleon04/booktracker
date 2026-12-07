// @vitest-environment node
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { buildBookDocx } from '../bookDocx'

const par = (text, extra = {}, style = {}) => ({ k: 'p', r: text ? [[text, style]] : [], ...extra })
const rich = [
  { k: 'h2', r: [['Parte', {}]] },
  { k: 'p', a: 'center', r: [['El ', {}], ['mar', { b: true, i: true, u: true, c: '#8a2d22', f: 'courier', z: 38 }]] },
  par('uno', { li: 'ul', ln: 1, n: 1 }),
  par('dos', { li: 'ol', ln: 2, n: 3 }),
  par('aviso', { box: 4 }),
  par(''),
  par('cita', { q: true }),
]
const lines = ['Parte', 'El mar', '• uno', '3. dos', 'aviso', '', 'cita']
export const richBook = (design = {}) => ({
  title: 'Libro', author: 'Ana', edition: 'clasica', design, front: {}, back: {},
  chapters: [{ id: 'w1', title: 'Uno', blocks: [{ type: 'text', text: lines.join('\n'), rich }] }, { id: 'w2', title: 'Dos', blocks: [{ type: 'text', text: 'Fin.' }] }],
})

const open = async (design, mode = 'book') => {
  const zip = await JSZip.loadAsync(await (await buildBookDocx(richBook(design), { mode })).arrayBuffer())
  const read = async (re) => (await Promise.all(Object.keys(zip.files).filter((f) => re.test(f)).map((f) => zip.file(f).async('string')))).join('')
  return { doc: await read(/word\/document\.xml$/), numbering: await read(/numbering\.xml$/), headers: await read(/header\d*\.xml$/), footers: await read(/footer\d*\.xml$/) }
}

describe('DOCX of a formatted sheet', () => {
  it('carries bold, italic, underline, colour, font, size, lists, boxes and quotes', async () => {
    const d = await open({})
    for (const tag of ['<w:b/>', '<w:i/>', '<w:u w:val="single"/>', 'w:val="8a2d22"', 'Courier Prime', '<w:sz w:val="44"/>', '<w:numPr>', '<w:pBdr>', 'Heading3']) expect(d.doc, tag).toContain(tag)
    expect(d.doc.replace(/<[^>]+>/g, '')).not.toContain('• uno')
    expect(d.numbering).toContain('<w:start w:val="3"/>')
  })

  it('sets columns, header and footer from the design; the manuscript ignores them', async () => {
    const d = await open({ columns: 2, headerText: 'Mi cabecera', footerText: 'Mi pie' })
    expect(d.doc).toMatch(/<w:cols [^>]*w:num="2"/)
    expect(d.headers).toContain('Mi cabecera')
    expect(d.footers).toContain('Mi pie')
    const ms = await open({ columns: 2, headerText: 'Mi cabecera' }, 'manuscript')
    expect(ms.doc).not.toMatch(/w:num="2"/)
    expect(ms.headers).not.toContain('Mi cabecera')
    expect((await open({})).doc).not.toMatch(/w:num="2"/)
  })
})

describe('PDF of a formatted sheet', async () => {
  const { layoutBook } = await import('../print/layout')
  const { resolveDesign } = await import('../print/design')
  const { facesOf } = await import('../print/rich')
  const width = (_f, s, size) => s.length * size * 0.5
  const lay = (design, mode = 'screen', book = richBook(design)) => layoutBook(book, resolveDesign('clasica', design), { mode, width })
  const all = (out) => out.pages.flatMap((p) => p.items)
  const word = (out, w) => all(out).find((i) => i.t === 'text' && i.words[0] === w)

  it('sets faces, sizes, colour, underline, list marks and the box', () => {
    const out = lay({})
    expect(word(out, 'mar')).toMatchObject({ font: 'x-courier-bi', color: '#8a2d22' })
    expect(word(out, 'mar').size).toBeCloseTo(22, 5)
    expect(word(out, 'Parte').font).toBe('x-eb-b')
    expect(word(out, '•')).toBeTruthy()
    expect(word(out, '3.')).toBeTruthy()
    expect(all(out).some((i) => i.t === 'line')).toBe(true)
    expect(all(out).some((i) => i.t === 'frame' && i.thin)).toBe(true)
    expect(facesOf(richBook({}), resolveDesign('clasica', {}))).toEqual(expect.arrayContaining(['x-courier-bi', 'x-eb-b']))
    expect(word(lay({}, 'print'), 'mar').color).toBe('ink') // the print interior is black
  })

  it('runs the body in two columns without leaving the page', () => {
    const long = Array(120).fill('La lluvia caía sobre el tejado de la casa vieja mientras alguien esperaba abajo.').join('\n\n')
    const book = (design) => ({ title: 'L', author: 'A', edition: 'clasica', design, front: {}, chapters: [{ id: 'w1', title: 'Uno', blocks: [{ type: 'text', text: long }] }] })
    const one = lay({}, 'print', book({}))
    const two = lay({ columns: 2 }, 'print', book({ columns: 2 }))
    const page = two.pages.filter((p) => p.kind === 'body')[1]
    const lefts = page.items.filter((i) => i.t === 'text' && !i.head && !i.folio).map((i) => i.x)
    const spread = Math.max(...lefts) - Math.min(...lefts)
    expect(spread).toBeGreaterThan(100)
    expect(Math.max(...two.pages.flatMap((p) => p.items.filter((i) => i.t === 'text').map((i) => i.y)))).toBeLessThan(two.trim.h)
    expect(Math.min(...page.items.map((i) => i.y))).toBeGreaterThan(0)
    expect(two.pages.length).toBeLessThanOrEqual(one.pages.length + 2)
  })

  it('writes the header and footer of the design', () => {
    // a running head goes on the pages after a chapter's opening
    const long = Array(80).fill('La lluvia caía sobre el tejado de la casa vieja mientras alguien esperaba abajo.').join(String.fromCharCode(10, 10))
    const items = all(lay({ headerText: 'Cabecera', footerText: 'Pie' }, 'screen', { title: 'L', author: 'A', edition: 'clasica', front: {}, chapters: [{ id: 'w1', title: 'Uno', blocks: [{ type: 'text', text: long }] }] }))
    expect(items.some((i) => i.head && i.words.join(' ') === 'Cabecera')).toBe(true)
    expect(items.some((i) => i.folio && i.words[0].startsWith('Pie · '))).toBe(true)
  })
})
