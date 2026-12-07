// @vitest-environment node
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { findBreaks, insertBreakAtCaret, parseBlocks, plainText, textForFile } from '../studioBlocks'
import { textStats } from '../studio'
import { findAll } from '../findReplace'
import { buildBookDocx } from '../bookDocx'

describe('page break [[salto]]', () => {
  it('is a block of its own, never at the start, end or twice in a row', () => {
    const t = '[[salto]]\nUno.\n[[salto]]\n\n[[salto]]\nDos.\n[[salto]]'
    expect(parseBlocks(t)).toEqual([{ type: 'text', text: 'Uno.' }, { type: 'break', text: '' }, { type: 'text', text: 'Dos.' }])
  })

  it('is not text: no words, not searchable, a blank line in the .txt', () => {
    const t = 'Uno salto.\n[[salto]]\nDos.'
    expect(textStats(t).words).toBe(3)
    expect(plainText(t)).not.toContain('[[')
    expect(findAll(t, 'salto').map((m) => m.start)).toEqual([4])
    expect(textForFile(t)).toBe('Uno salto.\n\nDos.')
    expect(findBreaks(t)).toEqual([{ start: 11, end: 20 }])
  })

  it('goes on a line of its own where the caret is', () => {
    expect(insertBreakAtCaret('AbcDef', 3)).toEqual({ content: 'Abc\n[[salto]]\nDef', caret: 14 })
    expect(insertBreakAtCaret('Abc\n', 4)).toEqual({ content: 'Abc\n[[salto]]\n', caret: 14 })
  })
})

describe('DOCX', () => {
  const book = {
    title: 'Libro', author: 'Ana', edition: 'clasica', design: {}, front: {}, back: {},
    chapters: [
      { id: 'w1', title: 'Uno', blocks: [{ type: 'text', text: 'Antes.' }, { type: 'break', text: '' }, { type: 'text', text: 'Después.' }] },
      { id: 'w2', title: 'Dos', blocks: [{ type: 'text', text: 'Fin.' }] },
    ],
  }
  const docOf = async (mode) => {
    const zip = await JSZip.loadAsync(await (await buildBookDocx(book, { mode })).arrayBuffer())
    return { doc: await zip.file('word/document.xml').async('string'), settings: (await zip.file('word/settings.xml')?.async('string')) || '' }
  }

  it('turns a page break into a Word page break', async () => {
    const { doc } = await docOf('book')
    const between = doc.slice(doc.indexOf('Antes.'), doc.indexOf('Después.'))
    expect(between).toMatch(/<w:br w:type="page"\/>/)
  })

  it('has an index field the word processor fills in, except in the manuscript', async () => {
    const book1 = await docOf('book')
    expect(book1.doc).toMatch(/>TOC /)
    expect(book1.settings).toMatch(/updateFields/)
    const ms = await docOf('manuscript')
    expect(ms.doc).not.toMatch(/>TOC /)
  })
})

describe('PDF layout', () => {
  it('starts a new page at a page break', async () => {
    const { layoutBook } = await import('../print/layout')
    const { resolveDesign } = await import('../print/design')
    const width = (_font, s, size) => s.length * size * 0.5
    const b = { title: 'L', author: 'A', edition: 'clasica', front: {}, chapters: [{ id: 'w1', title: 'Uno', blocks: [{ type: 'text', text: 'Antes.' }, { type: 'break', text: '' }, { type: 'text', text: 'Después.' }] }] }
    const out = layoutBook(b, resolveDesign('clasica', {}), { mode: 'screen', width })
    const pageOf = (word) => out.pages.findIndex((p) => p.items.some((i) => i.t === 'text' && i.words.join(' ').includes(word)))
    expect(pageOf('Después.')).toBe(pageOf('Antes.') + 1)
  })
})
