// @vitest-environment node
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { buildBookDocx, wordCount } from '../bookDocx'

const book = {
  title: 'La casa', subtitle: 'Novela', author: 'Ana Autora', edition: 'clasica', design: { trim: '6x9' },
  meta: { description: 'Una casa.', tags: ['lluvia', 'río'] },
  front: { dedication: 'Para ti', items: [{ id: 'c', kind: 'credits', text: '© Ana' }] },
  back: { items: [{ id: 'g', kind: 'acknowledgements', text: 'Gracias & <adiós>.' }] },
  chapters: [{ id: 'w1', title: 'La vuelta', parts: [{ id: 's1', title: 'Invierno', number: 'I', depth: 1 }], blocks: [{ type: 'text', text: 'Primer párrafo.\n\n* * *\n\nVerso uno\nverso dos' }, { type: 'audio', title: 'Lluvia' }, { type: 'image', token: 'a'.repeat(32), caption: 'El río' }] }],
}
const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))
const open = async (mode) => {
  const blob = await buildBookDocx(book, { mode, fetchImage: async () => ({ data: png, type: 'png', width: 800, height: 600 }) })
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const read = async (name) => (await zip.file(name)?.async('string')) || ''
  const files = Object.keys(zip.files)
  return { doc: await read('word/document.xml'), core: await read('docProps/core.xml'), headers: (await Promise.all(files.filter((f) => /header\d*\.xml$/.test(f)).map(read))).join(''), files }
}

describe('DOCX (Word)', () => {
  it('carries the whole book in reading order, with parts and chapters as headings', async () => {
    const d = await open('book')
    const text = d.doc.replace(/<[^>]+>/g, '')
    const order = ['La casa', '© Ana', 'Para ti', 'Parte I. Invierno', '1. La vuelta', 'Primer párrafo.', 'Verso uno', '[Audio: Lluvia]', 'El río', 'Agradecimientos', 'Gracias &amp; &lt;adiós&gt;.']
    const at = order.map((t) => text.indexOf(t))
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(d.doc).toMatch(/Heading1/)
    expect(d.doc).toMatch(/Heading2/)
    expect(d.doc).toMatch(/w:pgSz w:w="8640" w:h="12960"/) // 6 × 9 in
    expect(d.core).toContain('Una casa.')
    expect(d.core).toContain('lluvia, río')
    expect(d.files.some((f) => f.startsWith('word/media/'))).toBe(true)
  })

  it('as a manuscript: A4, Courier 12, double spaced, header with surname, title and page', async () => {
    const d = await open('manuscript')
    expect(wordCount(book)).toBe(6) // the scene mark is not a word
    expect(d.doc).toMatch(/w:pgSz w:w="11906" w:h="16838"/)
    expect(d.doc).toContain('LA CASA')
    expect(d.doc).toContain('palabras')
    expect(d.headers).toContain('Autora / La casa /')
    expect(d.headers).toContain('PAGE')
    expect(d.doc).not.toContain('© Ana')
  })
})
