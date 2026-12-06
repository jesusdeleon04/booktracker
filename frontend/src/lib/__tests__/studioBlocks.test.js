import { describe, expect, it } from 'vitest'
import {
  backspaceWouldBreak,
  buildMarker,
  caretEscape,
  cleanLabel,
  findBlocks,
  insertMarkerAtCaret,
  parseBlocks,
  plainText,
  relabelBlock,
  removeBlock,
  textForFile,
} from '../studioBlocks'
import { textStats } from '../studio'

const T1 = 'a'.repeat(32)
const T2 = 'b'.repeat(32)
const NL = '\n'

describe('studioBlocks: old writings are untouched', () => {
  it('a text without markers reads exactly as before', () => {
    const text = 'Primera línea.\n\nSegunda [[no es un marcador]] línea.'
    expect(plainText(text)).toBe(text)
    expect(parseBlocks(text)).toEqual([{ type: 'text', text }])
    expect(findBlocks(text)).toEqual([])
    expect(textForFile(text)).toBe(text)
  })
})

describe('studioBlocks: markers', () => {
  const text = `Hola mundo.\n[[imagen:${T1}|Mi abuela]]${NL.repeat(5)}Adiós.\n[[audio:${T2}|Canto]]\n\nfin`

  it('parses them into the blocks StudioBookAdapter reads', () => {
    expect(parseBlocks(text)).toEqual([
      { type: 'text', text: 'Hola mundo.' },
      { type: 'image', token: T1, caption: 'Mi abuela' },
      { type: 'text', text: 'Adiós.' },
      { type: 'audio', token: T2, title: 'Canto' },
      { type: 'text', text: 'fin' },
    ])
  })

  it('only the text counts: words, characters and reading time', () => {
    expect(plainText(text)).toBe('Hola mundo.\n\nAdiós.\n\nfin')
    const stats = textStats(text)
    expect(stats.words).toBe(4)
    expect(stats.chars).toBe(plainText(text).length)
    expect(textStats(`[[imagen:${T1}]]`).words).toBe(0)
    expect(textStats(`[[imagen:${T1}]]`).minutes).toBe(0)
  })

  it('a marker in the middle of a sentence or with a bad token is plain text', () => {
    const odd = `mira [[imagen:${T1}]] esto\n[[imagen:xyz]]`
    expect(plainText(odd)).toBe(odd)
    expect(findBlocks(odd)).toEqual([])
  })

  it('knows where each block sits and how much room it reserved', () => {
    const [img, aud] = findBlocks(text)
    expect(img).toMatchObject({ kind: 'imagen', token: T1, label: 'Mi abuela', reserved: 4 })
    expect(text.slice(img.start, img.markerEnd)).toBe(`[[imagen:${T1}|Mi abuela]]`)
    expect(text.slice(img.end)).toMatch(/^Adiós\./)
    expect(aud).toMatchObject({ kind: 'audio', reserved: 1 })
  })

  it('the .txt export turns them into notes', () => {
    expect(textForFile(text)).toBe('Hola mundo.\n[Imagen: Mi abuela]\n\nAdiós.\n[Audio: Canto]\n\nfin')
  })

  it('labels never break their own marker', () => {
    expect(cleanLabel('uno]] dos\ntres')).toBe('uno dos tres')
    expect(buildMarker('audio', T2, 'a]b')).toBe(`[[audio:${T2}|a b]]`)
    expect(buildMarker('imagen', T1)).toBe(`[[imagen:${T1}]]`)
    expect(findBlocks(buildMarker('imagen', T1, 'x]]y'))[0].label).toBe('x y')
  })
})

describe('studioBlocks: inserting at the caret', () => {
  const marker = buildMarker('imagen', T1, 'foto')

  it('in the middle of a line, the marker gets a line of its own and the rest follows below', () => {
    const { content, caret } = insertMarkerAtCaret('Hola mundo', 4, marker, 'imagen')
    expect(content.startsWith('Hola\n[[imagen:')).toBe(true)
    expect(plainText(content).replace(/\s+/g, ' ')).toBe('Hola mundo')
    expect(content.slice(caret)).toBe(' mundo')
    const [b] = findBlocks(content)
    expect(b.start).toBe(5)
    expect(b.reserved).toBe(5)
  })

  it('at the start of an empty text', () => {
    const { content, caret } = insertMarkerAtCaret('', 0, marker, 'imagen')
    expect(content.startsWith('[[imagen:')).toBe(true)
    expect(caret).toBe(content.length)
    expect(findBlocks(content)[0]).toMatchObject({ start: 0, reserved: 5 })
  })

  it('at the end of a line it does not add a blank line before', () => {
    const { content } = insertMarkerAtCaret('Una línea.\n', 11, buildMarker('audio', T2, 'voz'), 'audio')
    expect(content.startsWith('Una línea.\n[[audio:')).toBe(true)
    expect(findBlocks(content)[0].reserved).toBe(2)
  })

  it('removing a block takes its reserved room with it and keeps the text', () => {
    const base = 'Antes.\n'
    const { content } = insertMarkerAtCaret(base + 'Después.', base.length, marker, 'imagen')
    const [b] = findBlocks(content)
    expect(removeBlock(content, b)).toBe('Antes.\nDespués.')
  })

  it('relabelling rewrites only the marker line', () => {
    const { content } = insertMarkerAtCaret('x', 1, marker, 'imagen')
    const [b] = findBlocks(content)
    const next = relabelBlock(content, b, 'otro pie')
    expect(findBlocks(next)[0].label).toBe('otro pie')
    expect(next.length - content.length).toBe('otro pie'.length - 'foto'.length)
  })
})

describe('studioBlocks: keeping the caret off the marker', () => {
  const content = `arriba\n[[audio:${T2}|voz]]\n\nabajo`
  const [b] = findBlocks(content)

  it('moves it out of the marker line, up or down depending on where it came from', () => {
    expect(caretEscape(content, b.start + 3, b.start - 1)).toBe(b.markerEnd + 1) // came from above: goes below
    expect(caretEscape(content, b.start + 3, b.end + 2)).toBe(b.start - 1) // came from below: goes above
    expect(caretEscape(content, b.start, 0)).toBe(b.markerEnd + 1) // even at the very start of the line
  })

  it('leaves it alone anywhere else', () => {
    expect(caretEscape(content, 2, 0)).toBeNull()
    expect(caretEscape(content, content.length, 3)).toBeNull()
  })

  it('does not let Backspace glue text to a marker that has no room under it', () => {
    const tight = `[[audio:${T2}]]\ntexto`
    expect(backspaceWouldBreak(tight, findBlocks(tight)[0].markerEnd + 1)).toBe(true)
    expect(backspaceWouldBreak(content, b.markerEnd + 1)).toBe(false)
  })
})
