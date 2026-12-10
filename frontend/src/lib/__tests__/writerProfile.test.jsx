import { describe, expect, it } from 'vitest'
import { FUNCTIONS, orderedFunctions, startSuggestions, writerArchetype } from '../writerProfile'

describe('perfil de escritor', () => {
  it('quien no escribe es «lector que aún no escribe»', () => {
    expect(writerArchetype({ writes: 'no', forms: [] }).name).toBe('Lector que aún no escribe')
    expect(writerArchetype(null).name).toBe('Lector que aún no escribe')
  })

  it('el primer género marca el arquetipo y los demás se mencionan', () => {
    const a = writerArchetype({ writes: 'yes', forms: ['poesia', 'ensayo'] })
    expect(a.name).toBe('Escritor de versos')
    expect(a.description).toContain('ensayo y reflexión')
    expect(a.description).toContain('parte de tu vida')
  })

  it('las sugerencias respetan lo marcado, con tope, y si no hay nada dependen de si escribe', () => {
    expect(startSuggestions({ interests: ['atlas', 'retos'] }).map((f) => f.key)).toEqual(['atlas', 'retos'])
    expect(startSuggestions({ interests: FUNCTIONS.map((f) => f.key) })).toHaveLength(4)
    expect(startSuggestions({ writes: 'yes' })[0].key).toBe('estudio')
    expect(startSuggestions({ writes: 'no' })[0].key).toBe('planes')
  })

  it('el orden pone primero las funciones del lado de la persona', () => {
    expect(orderedFunctions({ writes: 'yes' })[0].side).not.toBe('read')
    expect(orderedFunctions({ writes: 'no' })[0].side).not.toBe('write')
    expect(orderedFunctions({ writes: 'no' })).toHaveLength(FUNCTIONS.length)
  })
})
