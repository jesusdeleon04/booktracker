// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseThesaurus, synonymsOf } from '../proofread/synonyms'

const file = fileURLToPath(new URL('../proofread/thesaurus/th_es_v2.dat', import.meta.url))
const th = parseThesaurus(new TextDecoder('iso-8859-1').decode(readFileSync(file)))

describe('synonyms from the Spanish thesaurus', () => {
  it('reads thousands of entries with their accents', () => {
    expect(th.size).toBeGreaterThan(15000)
    expect(synonymsOf(th, 'a distancia').senses.flat()).toContain('lejos')
  })

  it('finds everyday verse words, ignoring case and plurals, without repeats', () => {
    for (const w of ['Amor', 'triste', 'camino']) {
      const all = synonymsOf(th, w).senses.flat()
      expect(all.length, w).toBeGreaterThan(2)
      expect(new Set(all.map((s) => s.toLowerCase())).size).toBe(all.length)
      expect(all.map((s) => s.toLowerCase())).not.toContain(w.toLowerCase())
    }
    expect(synonymsOf(th, 'caminos')).toMatchObject({ entry: 'camino', plural: true })
    expect(synonymsOf(th, 'xyzzy').senses).toEqual([])
  })
})
