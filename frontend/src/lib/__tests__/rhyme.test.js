// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import nspell from 'nspell'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildIndex, findRhymes, lastWordAt, rhymeOf, wordsFromDic } from '../proofread/rhyme'

const read = (f) => readFileSync(fileURLToPath(new URL(`../../../node_modules/dictionary-es/${f}`, import.meta.url)), 'utf8')

describe('where a Spanish word rhymes from', () => {
  it('finds the stressed vowel', () => {
    const c = (w) => rhymeOf(w).consonant
    expect([c('camino'), c('canción'), c('árbol'), c('ciudad'), c('rey'), c('día'), c('cuidado'), c('pingüino'), c('queso'), c('guitarra')])
      .toEqual(['ino', 'on', 'arbol', 'ad', 'ei', 'ia', 'ado', 'ino', 'eso', 'arra'])
  })

  it('hears b and v, ll and y, s and z as one', () => {
    expect(rhymeOf('ave').consonant).toBe(rhymeOf('sabe').consonant)
    expect(rhymeOf('calle').consonant).toBe(rhymeOf('desmaye').consonant)
    expect(rhymeOf('paz').consonant).toBe(rhymeOf('más').consonant)
  })

  it('separates assonance (vowels only)', () => {
    expect(rhymeOf('camino').assonant).toBe(rhymeOf('amigo').assonant)
    expect(rhymeOf('camino').consonant).not.toBe(rhymeOf('amigo').consonant)
  })

  it('takes the last word of the verse at the caret', () => {
    const t = 'Bajo la luna clara,\nvuelvo al camino.\n'
    expect(lastWordAt(t, 5)).toBe('clara')
    expect(lastWordAt(t, t.length)).toBe('camino')
  })
})

describe('rhymes from the dictionary', () => {
  let index
  let spell
  beforeAll(() => {
    index = buildIndex(wordsFromDic(read('index.dic')))
    spell = nspell(read('index.aff'), read('index.dic'))
  }, 60000)

  it('gives at least fifteen for everyday verse endings', () => {
    for (const w of ['camino', 'corazón', 'amor', 'noche', 'alma', 'cielo', 'mar', 'vida', 'cantaba', 'estrellas']) {
      const got = findRhymes(index, w, { isWord: (x) => spell.correct(x) })
      expect(got.consonant.length + got.assonant.length, w).toBeGreaterThanOrEqual(15)
      expect(got.consonant, w).not.toContain(w)
      for (const r of got.consonant.slice(0, 15)) expect(rhymeOf(r).consonant, `${w}/${r}`).toBe(rhymeOf(w).consonant)
    }
  }, 60000)
})
