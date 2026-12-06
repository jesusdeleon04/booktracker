import { describe, expect, it } from 'vitest'
import { EDITION_LIST, EDITIONS, editionVars, getEdition } from '../editions'
import { editionToCss, editionFamilies } from '../editions/toEpubCss'

describe('editions are data', () => {
  it('ships the five editions and falls back to Clásica', () => {
    expect(EDITION_LIST.map((e) => e.id).sort()).toEqual(['antigua', 'clasica', 'horaAzul', 'mecanografiada', 'moderna'].sort())
    expect(getEdition('no-existe').id).toBe('clasica')
  })

  it('every edition declares paper, type and CSS variables', () => {
    for (const ed of EDITION_LIST) {
      expect(ed.paper.ink).toBeTruthy()
      expect(ed.type.body).toBeTruthy()
      expect(Object.keys(editionVars(ed)).length).toBeGreaterThan(0)
    }
  })
})

describe('editionToCss', () => {
  it('emits plain CSS with no custom properties (it must work inside an EPUB)', () => {
    for (const id of Object.keys(EDITIONS)) {
      const css = editionToCss(id, { scale: 1.2 })
      expect(css).not.toMatch(/var\(--/)
      expect(css).toContain(EDITIONS[id].paper.ink)
    }
  })

  it('sets no color-scheme (the iframe must stay transparent)', () => {
    expect(editionToCss('clasica')).not.toMatch(/color-scheme/)
  })

  it('"respect the book\'s style" only repaints the paper', () => {
    const css = editionToCss('clasica', { bookStyles: true })
    expect(css).not.toMatch(/font-family/)
    expect(css).toMatch(/color:/)
  })

  it('applies the reader\'s scale and lists the fonts to copy into a frame', () => {
    expect(editionToCss('moderna', { scale: 1.5 })).toMatch(/font-size: 1\d\d\.\d%/)
    expect(editionFamilies('mecanografiada').length).toBeGreaterThan(0)
  })
})
