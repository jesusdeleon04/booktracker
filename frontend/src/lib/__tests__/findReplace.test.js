// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { caseLike, excerpt, findAll, nextIndex, replaceAll, replaceOne } from '../findReplace'

const TOKEN = 'a'.repeat(32)

describe('findAll', () => {
  it('ignores case and accents by default', () => {
    const t = 'Canción, cancion y CANCIÓN.'
    expect(findAll(t, 'cancion').map((m) => t.slice(m.start, m.end))).toEqual(['Canción', 'cancion', 'CANCIÓN'])
  })

  it('respects case and accents when asked', () => {
    const t = 'Canción, cancion y CANCIÓN.'
    expect(findAll(t, 'canción', { accents: true }).length).toBe(2)
    expect(findAll(t, 'cancion', { matchCase: true, accents: true }).map((m) => m.start)).toEqual([9])
  })

  it('finds whole words only when asked', () => {
    const t = 'El mar, amar y mares.'
    expect(findAll(t, 'mar').length).toBe(3)
    expect(findAll(t, 'mar', { wholeWord: true }).map((m) => m.start)).toEqual([3])
  })

  it('keeps offsets right with text written in decomposed form', () => {
    const t = 'café y cafe'
    const m = findAll(t, 'café')
    expect(m.map((x) => t.slice(x.start, x.end))).toEqual(['café', 'cafe'])
  })

  it('never matches inside a media marker line', () => {
    const t = `aaa\n[[imagen:${TOKEN}|aaa]]\n\naaa`
    const m = findAll(t, 'aaa')
    expect(m.length).toBe(2)
    expect(m.every((x) => !t.slice(x.start, x.end).includes('['))).toBe(true)
  })

  it('returns nothing for an empty query', () => {
    expect(findAll('texto', '')).toEqual([])
  })
})

describe('replace', () => {
  it('keeps the case of what it replaces', () => {
    expect(caseLike('MAR', 'océano')).toBe('OCÉANO')
    expect(caseLike('Mar', 'océano')).toBe('Océano')
    expect(caseLike('mar', 'océano')).toBe('océano')
    expect(caseLike('Mar', 'océano', { matchCase: true })).toBe('océano')
  })

  it('replaces one and all', () => {
    const t = 'Mar y mar.'
    const [first] = findAll(t, 'mar')
    expect(replaceOne(t, first, 'río')).toEqual({ text: 'Río y mar.', caret: 3 })
    expect(replaceAll(t, 'mar', 'río')).toEqual({ text: 'Río y río.', count: 2 })
    expect(replaceAll(t, 'sol', 'luna')).toEqual({ text: t, count: 0 })
  })

  it('leaves media markers whole', () => {
    const t = `aaa\n[[audio:${TOKEN}|aaa]]\n\naaa`
    expect(replaceAll(t, 'aaa', 'b').text).toBe(`b\n[[audio:${TOKEN}|aaa]]\n\nb`)
  })
})

describe('helpers', () => {
  it('picks the next match from the caret, wrapping', () => {
    const m = [{ start: 2 }, { start: 10 }]
    expect(nextIndex(m, 0)).toBe(0)
    expect(nextIndex(m, 5)).toBe(1)
    expect(nextIndex(m, 20)).toBe(0)
    expect(nextIndex([], 0)).toBe(-1)
  })

  it('cuts an excerpt around a match', () => {
    const t = 'Una frase larga donde aparece la palabra buscada y sigue.'
    const [m] = findAll(t, 'palabra')
    const e = excerpt(t, m, 10)
    expect(e.hit).toBe('palabra')
    expect(e.before.startsWith('…')).toBe(true)
    expect(e.after.endsWith('…')).toBe(true)
  })
})
