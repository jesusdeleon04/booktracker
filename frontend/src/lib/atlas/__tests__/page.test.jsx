// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
const notFound = Object.assign(new Error('Libro no encontrado.'), { status: 404 })
const state = { mode: 'empty' }
vi.mock('../api', () => ({
  atlasApi: {
    summary: vi.fn(async () => {
      if (state.mode !== 'empty') throw notFound
      return { bookId: 3, title: 'La casa de las lluvias', analyzed: false, lastRun: null, entities: 0, relations: 0, order: 0, findings: 0, inbox: 0, byKind: {}, byOrigin: {}, byStage: {} }
    }),
    entities: vi.fn(async () => (state.mode === 'empty' ? { entities: [] } : Promise.reject(notFound))),
    vocab: vi.fn(async () => (state.mode === 'stale' ? Promise.reject(notFound) : {})),
    findings: vi.fn(async () => ({ findings: [] })),
    orphans: vi.fn(async () => ({ orphans: [] })),
  },
}))

import Atlas from '../../../pages/studio/Atlas'

afterEach(cleanup)
const open = () =>
  render(
    <MemoryRouter initialEntries={['/estudio/libro/3/atlas']}>
      <Routes>
        <Route path="/estudio/libro/:bookId/atlas/:vista?" element={<Atlas />} />
      </Routes>
    </MemoryRouter>,
  )

describe('la cabecera del Atlas', () => {
  it('no lleva al visor de lectura: lanza el análisis', async () => {
    state.mode = 'empty'
    const { container } = open()
    await screen.findByRole('heading', { name: 'La casa de las lluvias' })
    expect(screen.queryByText(/Leer el libro/)).toBeNull()
    expect(container.querySelector('a[href^="/leer"]')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Analizar el libro' }).length).toBeGreaterThan(0)
  })
})

describe('abrir el Atlas de un libro', () => {
  it('un libro tuyo que nunca se analizó se abre vacío e invita a analizar', async () => {
    state.mode = 'empty'
    open()
    expect(await screen.findByText(/aún no ha sido leído por el Atlas/)).toBeTruthy()
    expect(screen.queryByText(/no existe o no es tuyo/)).toBeNull()
    expect(screen.getAllByText('aún sin fichas · añadir').length).toBeGreaterThan(0)
  })
  it('servidor sin reiniciar: lo dice y ofrece reintentar, no «no es tuyo»', async () => {
    state.mode = 'stale'
    open()
    expect(await screen.findByText(/versión anterior, sin el Atlas/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy()
    expect(screen.queryByText(/no existe o no es tuyo/)).toBeNull()
  })
  it('libro ajeno: «no existe o no es tuyo», sin reintentar', async () => {
    state.mode = 'missing'
    open()
    expect(await screen.findByText('Este libro no existe o no es tuyo.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
  })
})
