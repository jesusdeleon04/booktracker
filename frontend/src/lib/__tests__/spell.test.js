// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import nspell from 'nspell'
import { beforeAll, describe, expect, it } from 'vitest'
import { spellFindings } from '../proofread/spellcore'
import { errorRules } from '../proofread/rules'

let spell
beforeAll(() => {
  const dir = fileURLToPath(new URL('../../../node_modules/dictionary-es/', import.meta.url))
  spell = nspell(readFileSync(dir + 'index.aff', 'utf8'), readFileSync(dir + 'index.dic', 'utf8'))
}, 60000)

const PROSE = 'La lluvia caía sobre el tejado de la casa vieja mientras Marta, abajo, encendía la lámpara de la cocina.\n—¿Por qué has vuelto? —preguntó su hermano desde la puerta.\nTenía las manos grandes, agrietadas por el frío, y miraba las llamas como quien busca una respuesta que ya conoce.'

describe('the Spanish dictionary (Hunspell rla-es, in this device)', () => {
  it('knows ordinary prose and dialogue', () => {
    expect(spellFindings(spell, PROSE)).toEqual([])
  })

  it('finds words that do not exist, says how, and suggests', () => {
    const found = spellFindings(spell, 'Tambien cantaba una cancion. Mientars tanto esperavan.')
    expect(found.map((f) => f.text)).toEqual(['Tambien', 'cancion', 'Mientars', 'esperavan'])
    expect(found.every((f) => f.method === 'diccionario' && f.kind === 'error')).toBe(true)
    expect(found.find((f) => f.text === 'cancion').suggestions).toContain('canción')
    expect(found.find((f) => f.text === 'esperavan').suggestions).toContain('esperaban')
  })

  it('leaves alone your own words, acronyms, numbers, media lines and what a rule already reported', () => {
    const t = 'Xiomara llegó a la ONU en 1990s.\n[[imagen:0123456789abcdef0123456789abcdef|Fotto]]\nVamos aver.'
    const skip = errorRules(t).filter((f) => f.confusion).map((f) => [f.start, f.end])
    expect(spellFindings(spell, t, { personal: ['xiomara'], skip })).toEqual([])
    expect(spellFindings(spell, t, { skip }).map((f) => f.text)).toEqual(['Xiomara'])
  })

  it('suggests for the first words only; the rest ask when opened', () => {
    const found = spellFindings(spell, 'cancion cancionn canccion', { maxSuggest: 1 })
    expect(found.map((f) => f.more)).toEqual([false, true, true])
  })
})
