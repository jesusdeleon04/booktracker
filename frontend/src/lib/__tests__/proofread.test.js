// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { applyFix, errorRules, readable, shiftFindings, styleRules } from '../proofread/rules'

// Clean prose, dialogue and verse: the rules must stay silent on all of it (no false positives).
const CLEAN = [
  'La lluvia caía sobre el tejado de la casa vieja mientras Marta, abajo, encendía la lámpara de la cocina. Hacía diez años que no volvía al pueblo, y sin embargo cada cosa estaba en su sitio: la mesa de pino, las tazas desportilladas, el reloj que nadie se atrevía a parar.',
  '—¿Por qué has vuelto? —preguntó su hermano desde la puerta.',
  '—Porque alguien tenía que hacerlo —respondió ella, sin darse la vuelta.',
  '—¡Qué frío hace! ¿Cerraste la ventana?',
  'Dijo «mañana» y no volvió. Eran las 10:30 y el café costaba 3,5 euros, etc. Al día siguiente, el Sr. López llegó tarde.',
  'No, no, no quiero. Ja, ja, qué gracioso. Esperó… y luego se fue.',
  'Agua que vuelve\nagua que se va,\nla tarde se quedó quieta\ncomo si esperara algo.',
  '[[imagen:0123456789abcdef0123456789abcdef|El  río , de noche]]',
  'Afuera, el río crecía. Lo oían golpear las piedras del puente, un rumor grave que llenaba la noche.',
].join('\n\n')

const errs = (t) => errorRules(t).map((f) => [f.category, f.text])

describe('proofreading rules (errors)', () => {
  it('say nothing about clean prose, dialogue, numbers, abbreviations, verse or media lines', () => {
    expect(errorRules(CLEAN)).toEqual([])
  })

  it('find each kind of mistake, with the rule that found it', () => {
    const t = 'El tren llegó tarde tarde. Dijo que vendría ,pero no vino .Luego,se fue.  Vale.'
    const found = errorRules(t)
    expect(found.every((f) => f.method === 'regla' && f.kind === 'error')).toBe(true)
    expect(errs(t)).toEqual([
      ['repetición', 'tarde tarde'],
      ['puntuación', ' ,'],
      ['puntuación', ' .'],
      ['puntuación', ','],
      ['espacios', '  '],
    ])
  })

  it('dialogue dashes: pegadas, and a dash, not a hyphen', () => {
    expect(errs('— Hola.\n-Adiós.')).toEqual([['diálogo', '— '], ['diálogo', '-']])
  })

  it('opening and closing signs come in pairs', () => {
    expect(errs('Vienes mañana?')).toEqual([['signos', '?']])
    const missing = errorRules('Vienes mañana?')[0]
    expect(applyFix('Vienes mañana?', missing)).toBe('¿Vienes mañana?')
    expect(errs('¡Qué frío. Ya está.')).toEqual([['signos', '¡']])
    expect(errs('Dijo «mañana y se fue.')).toEqual([['signos', '«']])
  })

  it('capital after a full stop, never after ellipsis or an abbreviation', () => {
    expect(errs('Se fue. luego volvió.')).toEqual([['mayúsculas', 'l']])
    expect(errorRules('Se fue... y luego volvió. Vino el Sr. y dijo que sí, etc. y nada más.')).toEqual([])
  })

  it('common confusions, with the right answers in the right case', () => {
    const t = 'Vamos aver si llueve. Haber si vienes. Te hecho de menos. Iba llendo. Osea, no.'
    const found = errorRules(t).filter((f) => f.category === 'ortografía')
    expect(found.map((f) => [f.text, f.suggestions])).toEqual([
      ['aver', ['a ver', 'haber']],
      ['Haber si', ['A ver si']],
      ['hecho de menos', ['echo de menos']],
      ['llendo', ['yendo']],
      ['Osea', ['O sea']],
    ])
  })
})

describe('style suggestions (never errors)', () => {
  it('a very long sentence, a word repeated close by and two adverbs in -mente', () => {
    const long = 'Era una tarde que parecía que no iba a terminar nunca y que todos esperaban que terminara pronto porque hacía frío y nadie quería quedarse en la estación esperando un tren que no llegaba ni iba a llegar aquella tarde tan larga de invierno en el pueblo.'
    const found = styleRules(`${long} La ventana estaba abierta y la ventana daba al patio. Lenta y cuidadosamente, suavemente, cerró.`)
    expect(found.every((f) => f.kind === 'style')).toBe(true)
    expect(found.map((f) => [f.category, f.method])).toEqual(expect.arrayContaining([
      ['frase larga', 'heurística'],
      ['repetición cercana', 'estadística'],
      ['adverbios en -mente', 'heurística'],
    ]))
    expect(styleRules(CLEAN).filter((f) => f.category === 'frase larga')).toEqual([])
  })
})

describe('applying is always the person’s choice, and never blind', () => {
  it('applies a suggestion only where the text is still what was found', () => {
    const t = 'Llegó tarde tarde.'
    const [f] = errorRules(t)
    expect(applyFix(t, f, 'tarde')).toBe('Llegó tarde.')
    expect(applyFix('Llegó pronto pronto.', f, 'tarde')).toBeNull() // the text moved: nothing is forced
    expect(applyFix(t, f, undefined)).toBeNull()
  })

  it('moves later findings after an edit and drops the ones it touched', () => {
    const t = 'a ,b ,c'
    const found = errorRules(t)
    const shifted = shiftFindings(found, 1, -1, 3)
    expect(shifted).toHaveLength(1)
    expect(shifted[0].start).toBe(found[1].start - 1)
  })

  it('reads around media lines without moving the offsets', () => {
    const t = 'Uno.\n[[imagen:0123456789abcdef0123456789abcdef|Pie]]\nDos  tres.'
    expect(readable(t)).toHaveLength(t.length)
    const [f] = errorRules(t)
    expect(t.slice(f.start, f.end)).toBe('  ')
  })
})

describe('the words of the review', () => {
  it('never claim the system understands the text, nor call it AI', async () => {
    const { proof } = await import('../copy')
    const all = Object.values(proof).map((v) => (typeof v === 'function' ? v('x', 'y') : typeof v === 'object' ? Object.values(v).join(' ') : v)).join(' ')
    expect(all).not.toMatch(/entiend|comprend|inteligencia|\bIA\b|\bAI\b|piensa/i)
    expect(all).toMatch(/no sale de la app/)
  })
})
