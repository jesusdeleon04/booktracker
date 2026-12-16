// @vitest-environment jsdom
// Portada interactiva: cada objeto de la carta celeste abre su sección y desde las subvistas se vuelve a la portada.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({
  atlasApi: {
    summary: vi.fn(async () => ({ title: 'Libro', analyzed: true, entities: 2, findings: 0, relations: 4, byKind: { personaje: 2 } })),
    entities: vi.fn(async () => ({ entities: [] })),
    poetry: vi.fn(async () => null),
    pulse: vi.fn(async () => ({})),
  },
}))
import Atlas from '../../../pages/studio/Atlas'

afterEach(cleanup)
const Where = () => {
  const l = useLocation()
  return <output data-testid="ruta">{l.pathname + l.search}</output>
}
const open = () => render(
  <MemoryRouter initialEntries={['/estudio/libro/3/atlas']}>
    <Routes><Route path="/estudio/libro/:bookId/atlas/:vista?" element={<><Atlas /><Where /></>} /></Routes>
  </MemoryRouter>,
)

describe('portada interactiva del Atlas', () => {
  it('cada objeto lleva a su sección; La obra baja al resumen; la revisión queda a la vista', { timeout: 15000 }, async () => {
    open()
    const doors = await screen.findByRole('navigation', { name: 'Carta celeste: secciones del Atlas' }, { timeout: 8000 })
    const base = '/estudio/libro/3/atlas'
    expect(within(doors).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual([
      `${base}/constelacion`, `${base}/cronologia`, `${base}/fichas?cat=simbolos`, `${base}/fichas?cat=notas`,
      `${base}/fichas?cat=lugares`, `${base}/fichas?cat=personajes`, `${base}/fichas?cat=temas`,
    ])
    expect(within(doors).getByRole('link', { name: 'Personajes: 2 fichas' })).toBeTruthy()
    fireEvent.click(within(doors).getByRole('button', { name: 'La obra: Resumen' }))
    expect(document.activeElement.textContent).toBe('Resumen de la obra')
    expect(screen.getByRole('link', { name: 'Abrir la revisión' }).getAttribute('href')).toBe(`${base}/hallazgos`)
    expect(screen.queryByRole('link', { name: '← Carta celeste' })).toBeNull()
  })
  it('desde una subvista se vuelve a la portada', { timeout: 15000 }, async () => {
    open()
    const doors = await screen.findByRole('navigation', { name: 'Carta celeste: secciones del Atlas' }, { timeout: 8000 })
    fireEvent.click(within(doors).getByRole('link', { name: /^Lugares/ }))
    expect(screen.getByTestId('ruta').textContent).toBe('/estudio/libro/3/atlas/fichas?cat=lugares')
    fireEvent.click(screen.getByRole('link', { name: '← Carta celeste' }))
    expect(screen.getByTestId('ruta').textContent).toBe('/estudio/libro/3/atlas')
  })
})
