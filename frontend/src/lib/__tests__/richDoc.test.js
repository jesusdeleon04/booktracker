// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { fromPlain, hasFormat, openRich, plainOf, reconcile } from '../richDoc'

const T = 'a'.repeat(32)
const bold = { type: 'paragraph', content: [{ type: 'text', text: 'El ' }, { type: 'text', text: 'mar', marks: [{ type: 'bold' }] }, { type: 'text', text: ' quieto.' }] }
const doc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Parte' }] },
    bold,
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'uno' }] }] }, { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'dos' }] }] }] },
    { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'cita' }] }] },
  ],
}

describe('plain text ↔ formatted document', () => {
  it('opens any text and gives it back exactly', () => {
    for (const t of ['', 'una', 'a\n\nb\n', `uno\n[[imagen:${T}|Pie]]\n\n\n\n\n\ndos`, 'a\n* * *\n[[salto]]\n---\nb', `[[audio:${T}]]\n`, '  sangrado\n\ty tabulado']) {
      expect(plainOf(fromPlain(t))).toBe(t)
    }
  })

  it('writes lists, headings and quotes as readable lines', () => {
    expect(plainOf(doc)).toBe('Parte\nEl mar quieto.\n• uno\n• dos\ncita')
  })

  it('keeps the shape when the text changes elsewhere', () => {
    const out = reconcile(doc, 'Parte\nEl mar muy quieto.\n• uno\n• dos\ncita\nnuevo')
    expect(plainOf(out)).toBe('Parte\nEl mar muy quieto.\n• uno\n• dos\ncita\nnuevo')
    expect(out.content[0].type).toBe('heading')
    expect(out.content[1].content[1]).toEqual({ type: 'text', text: 'mar', marks: [{ type: 'bold' }] })
    expect(out.content[2].type).toBe('bulletList')
    expect(out.content[2].content).toHaveLength(2)
    expect(out.content[3].type).toBe('blockquote')
  })

  it('keeps the marks of a replaced word', () => {
    const out = reconcile(doc, 'Parte\nEl océano quieto.\n• uno\n• dos\ncita')
    expect(out.content[1].content[1]).toEqual({ type: 'text', text: 'océano', marks: [{ type: 'bold' }] })
  })

  it('takes a picture or a page break written into the text', () => {
    const out = openRich(JSON.stringify(doc), `Parte\n[[imagen:${T}|x]]\n\n\nEl mar quieto.\n[[salto]]\n• uno\n• dos\ncita`)
    expect(out.content.map((n) => n.type)).toEqual(['heading', 'media', 'paragraph', 'pageBreak', 'bulletList', 'blockquote'])
    expect(out.content[1].attrs.pad).toBe(2)
  })

  it('starts from the text when the document is missing or broken', () => {
    expect(plainOf(openRich(null, 'a\nb'))).toBe('a\nb')
    expect(plainOf(openRich('{mal', 'a'))).toBe('a')
  })

  it('knows when there is format to lose', () => {
    expect(hasFormat(JSON.stringify(fromPlain('a\nb')))).toBe(false)
    expect(hasFormat(JSON.stringify(doc))).toBe(true)
  })
})
