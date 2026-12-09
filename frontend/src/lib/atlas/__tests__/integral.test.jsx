// @vitest-environment jsdom
// Bloque integral (Parte 1): several codes on one passage, the query builder, the weight map, groups as filters, and the
// card's enraizamiento and densidad.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
const ENTS = [
  { id: 1, name: 'Aedo', kind: 'personaje', origin: 'author_written', presence: { grounded: 8, mentions: 7, anchored: 1, density: 2, densityAll: 3 } },
  { id: 2, name: 'Lena', kind: 'personaje', origin: 'author_written', presence: { grounded: 4, mentions: 4, anchored: 0, density: 1, densityAll: 1 } },
  { id: 3, name: 'faro', kind: 'simbolo', origin: 'generated_unconfirmed', presence: { grounded: 2, mentions: 2, anchored: 0, density: 0, densityAll: 0 } },
]
vi.mock('../api', () => ({
  atlasApi: {
    config: vi.fn(async () => ({ groups: [{ key: 'pareja', label: 'Pareja', type: 'fichas', members: [1, 2] }, { key: 'final', label: 'Final', type: 'escritos', members: [12] }], relationTypes: [], stages: [], relationTags: {} })),
    entities: vi.fn(async () => ({ entities: ENTS })),
    query: vi.fn(async () => ({ op: 'co', method: 'regla', strength: 0.5, rule: '«Aedo» y «Lena» en el mismo parrafo: n∩ / (nA + nB − n∩) = 3 / (4 + 5 − 3)',
      counts: { hits: 1 }, passages: [{ writingId: 11, chapter: 1, title: 'Uno', start: 0, end: 28, quote: 'Aedo y Lena cruzaron el río.' }] })),
  },
}))

import { atlasApi } from '../api'
import { squarify } from '../geometry'
import { byPassage, CodeStrip } from '../../../components/atlas/AtlasDrawer'
import { inGroup, QueryBuilder, WeightMap } from '../../../components/atlas/Analysis'

afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())

describe('varios códigos en un pasaje', () => {
  const anchored = [
    { id: 1, start: 0, end: 28, quote: 'Aedo y Lena cruzaron el río.', entity: { name: 'Aedo' } },
    { id: 2, start: 0, end: 28, quote: 'Aedo y Lena cruzaron el río.', entity: { name: 'El cruce' } },
    { id: 3, start: 7, end: 11, quote: 'Lena', entity: { name: 'Fia' } },
  ]
  it('la lista de citas los agrupa por pasaje', () => {
    const p = byPassage(anchored)
    expect(p.map((x) => x.codes.map((c) => c.entity.name))).toEqual([['Aedo', 'El cruce'], ['Fia']])
  })
  it('al seleccionar un pasaje se ven los códigos que ya lleva, también los solapados', () => {
    render(<CodeStrip book={3} writingId={9} selection={{ start: 0, end: 28, text: 'Aedo y Lena cruzaron el río.' }} cards={[]} anchored={anchored} onCode={() => {}} />)
    expect(screen.getByLabelText('Códigos de este pasaje').textContent).toBe('Este pasaje ya lleva: Aedo, El cruce, Fia (solapado). Puedes añadir más.')
  })
})

describe('mapa de peso', () => {
  it('el área es proporcional al valor y todo cabe en la caja', () => {
    const r = squarify([{ key: 'a', value: 6 }, { key: 'b', value: 3 }, { key: 'c', value: 1 }, { key: 'd', value: 0 }], 100, 50)
    expect(r.map((x) => x.key)).toEqual(['a', 'b', 'c'])
    for (const x of r) {
      expect(x.x).toBeGreaterThanOrEqual(-1e-9)
      expect(x.x + x.w).toBeLessThanOrEqual(100 + 1e-9)
      expect(x.y + x.h).toBeLessThanOrEqual(50 + 1e-9)
    }
    expect(Math.round(r[0].w * r[0].h)).toBe(3000)
    expect(Math.round(r[2].w * r[2].h)).toBe(500)
  })
  it('cada rectángulo dice su nombre y su valor; el grupo filtra; en el móvil es una lista', async () => {
    render(<WeightMap bookId={3} cards={ENTS} />)
    expect(await screen.findByRole('button', { name: 'Aedo: 8 lugares en el texto' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Densidad' }))
    expect(await screen.findByRole('button', { name: 'Aedo: 2 fichas unidas' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^faro/ })).toBeNull()                 // density 0: no area
    cleanup()
    render(<WeightMap bookId={3} cards={ENTS} phone />)
    fireEvent.change(await screen.findByLabelText('Grupo'), { target: { value: 'pareja' } })
    await waitFor(() => expect(screen.getAllByRole('button').map((b) => b.textContent).filter((t) => /lugares/.test(t))).toEqual(['AedoPersonaje · 8 lugares en el texto', 'LenaPersonaje · 4 lugares en el texto']))
  })
  it('un grupo filtra por sus miembros', () => {
    const cfg = { groups: [{ key: 'pareja', members: [1, 2] }] }
    expect([1, 2, 3].filter((id) => inGroup(cfg, 'pareja', id))).toEqual([1, 2])
    expect(inGroup(cfg, '', 3)).toBe(true)
  })
})

describe('constructor de consultas', () => {
  it('envía la consulta y muestra fuerza, regla, método y pasajes con salto', async () => {
    render(<MemoryRouter><QueryBuilder bookId={3} cards={ENTS} /></MemoryRouter>)
    await screen.findAllByRole('option', { name: 'grupo · Pareja' })
    fireEvent.change(screen.getByLabelText('Ficha A'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Ficha B'), { target: { value: 'g:pareja' } })
    fireEvent.change(screen.getByLabelText('Solo en'), { target: { value: 'final' } })
    fireEvent.click(screen.getByRole('button', { name: 'Consultar' }))
    await waitFor(() => expect(atlasApi.query).toHaveBeenCalledWith(3, { op: 'co', scope: 'parrafo', a: 1, b: 'g:pareja', writings: 'g:final' }))
    expect(await screen.findByText('Fuerza 50 %')).toBeTruthy()
    expect(screen.getByText(/n∩ \/ \(nA \+ nB − n∩\)/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'ir al pasaje' }).getAttribute('href')).toBe('/estudio/libro/3/escrito/11?cita=0-28')
  })
  it('una expresión con Y / O / NO', async () => {
    render(<MemoryRouter><QueryBuilder bookId={3} cards={ENTS} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Y / O / NO' }))
    fireEvent.change(screen.getByLabelText('Término 1'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Unión del término 2'), { target: { value: 'NO' } })
    fireEvent.change(screen.getByLabelText('Término 2'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Consultar' }))
    await waitFor(() => expect(atlasApi.query).toHaveBeenCalledWith(3, { op: 'expr', scope: 'parrafo', terms: [{ id: 2 }, { id: 1, join: 'NO' }] }))
  })
})
