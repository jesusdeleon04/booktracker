// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { WORK_TYPES, typeOf } from '../workTypes'
import { resolveDesign } from '../print/design'
import { layoutBook } from '../print/layout'

describe('kinds of work', () => {
  it('has the six, each with a design the book accepts', () => {
    expect(Object.keys(WORK_TYPES)).toEqual(['novela', 'ensayo', 'poemario', 'relatos', 'diario', 'memorias'])
    for (const t of Object.values(WORK_TYPES)) {
      const d = resolveDesign('clasica', t.design)
      for (const [k, v] of Object.entries(t.design)) expect(d[k]).toBe(v)
    }
    expect(typeOf(' Poemario ')).toBe('poemario')
    expect(typeOf('crónica')).toBe(null)
  })

  it('prints a diary entry with its date and no number', () => {
    const book = { title: 'D', author: 'A', edition: 'clasica', front: {}, chapters: [{ id: 'w1', title: 'Lunes', date: '7 de diciembre de 2026', blocks: [{ type: 'text', text: 'Hoy.' }] }] }
    const out = layoutBook(book, resolveDesign('clasica', WORK_TYPES.diario.design), { mode: 'screen', width: (_f, s, size) => s.length * size * 0.5, numberOf: () => '' })
    expect(out.pages.some((p) => p.items.some((i) => i.t === 'text' && i.words.join(' ') === '7 de diciembre de 2026'))).toBe(true)
  })
})
