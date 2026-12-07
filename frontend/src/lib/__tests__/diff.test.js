// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { diffText } from '../diff'

const flat = (d) => d.map((l) => l.parts.map((p) => (p.type === 'same' ? p.text : p.type === 'del' ? `[-${p.text}-]` : `{+${p.text}+}`)).join(''))

describe('comparing a version with the text of now', () => {
  it('marks the words that changed and keeps the lines that did not', () => {
    expect(flat(diffText('La tarde quieta.\nSegunda línea.\nFin.', 'La noche quieta.\nSegunda línea.\nUna más.\nFin.'))).toEqual([
      'La [-tarde-]{+noche+} quieta.', 'Segunda línea.', '{+Una más.+}', 'Fin.',
    ])
  })
  it('never loses text from either side', () => {
    const a = 'uno dos tres\ncuatro\n\ncinco seis'
    const b = 'uno tres\n\ncinco siete seis\nocho'
    const d = diffText(a, b)
    const side = (t) => d.map((l) => l.parts.filter((p) => p.type !== t).map((p) => p.text).join('')).filter((x) => x !== '').join('\n')
    expect(side('ins').replace(/\n+/g, '\n')).toBe(a.replace(/\n+/g, '\n'))
    expect(side('del').replace(/\n+/g, '\n')).toBe(b.replace(/\n+/g, '\n'))
  })
})
