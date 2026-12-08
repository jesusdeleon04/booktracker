import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { syllabify, stressType } from '../syllables'
import { endecasilaboType, scanPoem, scanVerse, verseName } from '../verse'

const here = dirname(fileURLToPath(import.meta.url))
const CASES = JSON.parse(readFileSync(resolve(here, '../../../../../backend/tests/fixtures/metrics_cases.json'), 'utf8')).verses

describe('sílabas de una palabra', () => {
  it.each([
    ['casa', ['ca', 'sa']],
    ['perro', ['pe', 'rro']],
    ['ciudad', ['ciu', 'dad']],
    ['poeta', ['po', 'e', 'ta']],
    ['país', ['pa', 'ís']],
    ['construir', ['cons', 'truir']],
    ['hablar', ['ha', 'blar']],
    ['mayo', ['ma', 'yo']],
    ['rey', ['rey']],
    ['guerra', ['gue', 'rra']],
    ['pingüino', ['pin', 'güi', 'no']],
    ['süave', ['sü', 'a', 've']],
    ['instrumento', ['ins', 'tru', 'men', 'to']],
  ])('%s', (word, want) => {
    expect(syllabify(word).syllables).toEqual(want)
  })

  it('acento y tipo de palabra', () => {
    expect(stressType(syllabify('canción'))).toBe('aguda')
    expect(stressType(syllabify('verde'))).toBe('llana')
    expect(stressType(syllabify('pájaro'))).toBe('esdrújula')
    expect(stressType(syllabify('reloj'))).toBe('aguda')
  })

  it('sinéresis y diéresis posibles', () => {
    expect(syllabify('poeta').synaeresis).toBe(1)
    expect(syllabify('ciudad').diaeresis).toBe(1)
    expect(syllabify('süave').diaeresis).toBe(0) // the written diaeresis already split it
  })
})

describe('versos de prueba compartidos con pytest', () => {
  it.each(CASES.map((c) => [c.text, c]))('%s', (_text, c) => {
    const s = scanVerse(c.text)
    expect(s.count).toBe(c.count)
    expect(s.min).toBeLessThanOrEqual(c.count)
    expect(s.max).toBeGreaterThanOrEqual(c.count)
    if (c.alt) {
      expect(s.min).toBeLessThanOrEqual(c.alt)
      expect(s.readings.map((r) => r.count)).toContain(c.alt)
    }
    if (c.name) expect(s.name).toBe(c.name)
    if (c.hemistichs) expect(s.hemistichs).toEqual(c.hemistichs)
    if (c.ending) expect(s.ending).toBe(c.ending)
    expect(s.method).toBe('regla')
  })
})

describe('el verso', () => {
  it('sinalefa a la vista', () => {
    expect(scanVerse('Que por mayo era por mayo').display).toBe('Que por ma-yo‿e-ra por ma-yo')
  })

  it('arte menor y mayor', () => {
    expect(scanVerse('Verde que te quiero verde').arte).toBe('menor')
    expect(scanVerse('Volverán las oscuras golondrinas').arte).toBe('mayor')
    expect(verseName(14)).toBe('alejandrino')
  })

  it('tipos de endecasílabo por sus acentos', () => {
    expect(endecasilaboType([2, 6, 10])).toBe('heroico')
    expect(endecasilaboType([3, 6, 10])).toBe('melódico')
    expect(endecasilaboType([1, 6, 10])).toBe('enfático')
    expect(endecasilaboType([4, 8, 10])).toBe('sáfico')
    expect(scanVerse('En tanto que de rosa y azucena').stresses).toContain(10)
  })

  it('ajuste al metro dominante, declarado como heurística', () => {
    const poem = scanPoem('Verde que te quiero verde\nVerde viento verdes ramas\ncuando hace la calor\nEl barco sobre la mar')
    expect(poem.dominant).toBe(8)
    const calor = poem.verses[2]
    expect(calor.fitted).toBe(8)
    expect(poem.verses[0].fitMethod).toBe('regla')
  })

  it('nunca toca el texto', () => {
    const text = 'En tanto que de rosa y azucena'
    const copy = String(text)
    scanVerse(text)
    expect(text).toBe(copy)
  })
})
