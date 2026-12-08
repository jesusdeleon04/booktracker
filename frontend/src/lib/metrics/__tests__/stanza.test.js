import { describe, expect, it } from 'vitest'

import { estimateForm, rhymeScheme } from '../stanza'

// Góngora, 1582 (dominio público).
const SONETO = `Mientras por competir con tu cabello,
oro bruñido al sol relumbra en vano;
mientras con menosprecio en medio el llano
mira tu blanca frente el lilio bello;

mientras a cada labio, por cogello,
siguen más ojos que al clavel temprano;
y mientras triunfa con desdén lozano
del luciente cristal tu gentil cuello;

goza cuello, cabello, labio y frente,
antes que lo que fue en tu edad dorada
oro, lilio, clavel, cristal luciente

no sólo en plata o víola troncada
se vuelva, mas tú y ello juntamente
en tierra, en humo, en polvo, en sombra, en nada.`

// Versos escritos para la prueba.
const ROMANCE = `Por el camino del monte
bajaba la luna clara,
los perros del pueblo duermen,
nadie sabe lo que pasa;
el viento mueve los juncos
y canta una voz lejana,
la noche tiene su prisa
y el alba no tiene cara.`

const DECIMA = `La tarde cae sin ruido
sobre el patio de la casa
y la sombra lenta pasa
por el muro envejecido
como un perro adormecido
que no sabe qué esperar
mientras se pone a mirar
las hojas del limonero
y el silencio verdadero
que nadie supo nombrar.`

const LIBRE = `Escribo esto en una cocina
donde el agua hierve desde hace horas
y nadie viene
mientras afuera los autobuses pasan llenos de gente cansada de esperar
el lunes.`

describe('esquema de rima', () => {
  it('soneto: ABBA ABBA CDC DCD en mayúsculas (arte mayor)', () => {
    expect(rhymeScheme(SONETO).scheme).toBe('ABBA ABBA CDC DCD')
  })

  it('romance: asonancia en los pares, impares sueltos', () => {
    const r = rhymeScheme(ROMANCE)
    expect(r.scheme).toBe('-a-a-a-a')
    expect(r.stanzas[0].verses[1].kind).toBe('asonante')
  })

  it('décima espinela: abbaaccddc', () => {
    expect(rhymeScheme(DECIMA).scheme).toBe('abbaaccddc')
    expect(rhymeScheme(DECIMA).stanzas[0].verses[0].kind).toBe('consonante')
  })

  it('distinguir s y z cuando se pide', () => {
    const text = 'Miraba la casa\ny luego la caza'
    expect(rhymeScheme(text).stanzas[0].verses.map((v) => v.kind)).toEqual(['consonante', 'consonante'])
    // apart, they still share the vowels: an assonance
    expect(rhymeScheme(text, { distinguishSZ: true }).stanzas[0].verses.map((v) => v.kind)).toEqual(['asonante', 'asonante'])
  })
})

describe('forma estimada, nunca impuesta', () => {
  it('soneto', () => {
    const f = estimateForm(SONETO)
    expect(f.form).toBe('soneto')
    expect(f.confidence).toBeGreaterThanOrEqual(0.8)
    expect(f.method).toBe('heuristica')
    expect(f.reasons.join(' ')).toMatch(/14 versos/)
  })

  it('romance', () => {
    const f = estimateForm(ROMANCE)
    expect(f.form).toBe('romance')
    expect(f.confidence).toBeGreaterThanOrEqual(0.7)
  })

  it('décima espinela', () => {
    expect(estimateForm(DECIMA).form).toBe('décima espinela')
  })

  it('verso libre', () => {
    const f = estimateForm(LIBRE)
    expect(f.form).toBe('verso libre')
    expect(f.confidence).toBeGreaterThan(0.5)
  })

  it('nunca cambia el texto', () => {
    const copy = String(SONETO)
    estimateForm(SONETO)
    rhymeScheme(SONETO)
    expect(SONETO).toBe(copy)
  })
})
