// @vitest-environment jsdom
// Parte 2: the author's continuity rules (create, edit, switch off, delete) with what the text says, and the breakdown of
// signals of a «posible misma figura».
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
const RULE = { id: 'leer', kind: 'estado', subject: 1, other: null, words: ['leer', 'leyó'], from: null, to: 5, note: 'no sabe leer', active: true }
vi.mock('../api', () => ({
  atlasApi: {
    config: vi.fn(async () => ({ rules: [RULE], groups: [], relationTypes: [], relationTags: {} })),
    continuity: vi.fn(async () => ({ results: [{ rule: RULE, label: '«Aedo» no va con las palabras (leer, leyó) hasta el capítulo 5', coincidences: 1, tensionCount: 1,
      tensions: [{ writingId: 12, start: 0, end: 31, quote: 'Aedo leyó la carta en voz alta.', note: 'capítulo 2: con «leyó» en el párrafo' }], absences: [{ from: 3, to: 5 }], method: 'regla' }] })),
    putConfig: vi.fn(async () => ({})),
  },
}))

import { atlasApi } from '../api'
import Continuity from '../../../components/atlas/Continuity'
import { FindingsTray } from '../../../components/atlas/Trays'

afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())
const CARDS = [{ id: 1, name: 'Aedo', kind: 'personaje' }, { id: 2, name: 'Fia', kind: 'personaje' }, { id: 3, name: 'anillo', kind: 'simbolo' }]

describe('reglas de continuidad', () => {
  it('cada regla con lo que dice el texto: coincidencias, tensiones con su pasaje y ausencias', async () => {
    render(<MemoryRouter><Continuity bookId={3} cards={CARDS} /></MemoryRouter>)
    expect(await screen.findByText('«Aedo» no va con las palabras (leer, leyó) hasta el capítulo 5')).toBeTruthy()
    expect(screen.getByText(/1 coincidencia · 1 posible tensión · ausente del capítulo 3 al 5/)).toBeTruthy()
    expect(screen.getByText('«Aedo leyó la carta en voz alta.»')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'ir al pasaje' }).getAttribute('href')).toBe('/estudio/libro/3/escrito/12?cita=0-31')
    expect(screen.getByText('Tu nota: no sabe leer')).toBeTruthy()
  })
  it('crear una regla «siempre junto a» desde el capítulo 3; desactivar y borrar', async () => {
    render(<MemoryRouter><Continuity bookId={3} cards={CARDS} /></MemoryRouter>)
    await screen.findByText(/no va con las palabras/)
    fireEvent.click(screen.getByRole('button', { name: 'Nueva regla' }))
    fireEvent.change(screen.getByLabelText('Ficha'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('Condición'), { target: { value: 'junto_a' } })
    fireEvent.change(screen.getByLabelText('Otra ficha'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Desde el capítulo'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar regla' }))
    await waitFor(() => expect(atlasApi.putConfig).toHaveBeenCalledWith(3, { rules: [RULE, { kind: 'junto_a', subject: 3, active: true, other: 2, words: [], from: 3, to: null, note: '' }] }))
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }))
    await waitFor(() => expect(atlasApi.putConfig).toHaveBeenLastCalledWith(3, { rules: [{ ...RULE, active: false }] }))
    fireEvent.click(screen.getByRole('button', { name: 'Borrar' }))
    await waitFor(() => expect(atlasApi.putConfig).toHaveBeenLastCalledWith(3, { rules: [] }))
  })
})

describe('figuras sin nombre', () => {
  it('el hallazgo muestra el desglose de señales con sus puntos', () => {
    const f = { id: 1, code: 'posible_misma_entidad', severity: 'sugerencia', method: 'heuristica', message: '¿Son la misma figura? Señales (5 puntos): …', entityIds: [2], status: 'nuevo',
      acceptLabel: 'Vincular', acceptEffect: '…',
      evidence: [{ quote: 'La mujer caminó hacia el faro con Aedo.', rol: 'la mujer', senales: [{ signal: 'compañía', points: 2, detail: '«la mujer» aparece con «Aedo», a quien relacionaste con «Fia»' }, { signal: 'genero', points: 1, detail: '«la» concuerda con «Fia»' }] }] }
    render(<FindingsTray findings={[f]} />)
    const list = screen.getByRole('list', { name: 'Desglose de señales' })
    expect(list.textContent).toBe('+2 «la mujer» aparece con «Aedo», a quien relacionaste con «Fia»+1 «la» concuerda con «Fia»')
    expect(screen.getByText(/primero los avisos y sugerencias/)).toBeTruthy()
  })
})
