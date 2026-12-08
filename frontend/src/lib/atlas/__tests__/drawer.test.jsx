// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
const drawerData = {
  bookId: 5, writingId: 9,
  entities: [{ id: 1, name: 'Rosa', kind: 'personaje', origin: 'author_written', count: 2, first: { start: 4, end: 8, quote: 'Ana y Rosa.' } }],
  seeds: [{ id: 3, name: 'el pozo', kind: 'simbolo', here: false }],
  mentions: [[4, 8, 1]],
}
vi.mock('../api', () => ({
  atlasApi: {
    drawer: vi.fn(async () => drawerData),
    entities: vi.fn(async () => ({ entities: [{ id: 1, name: 'Rosa', origin: 'author_written' }] })),
    evidence: vi.fn(async () => ({ evidence: [{ id: 7, writingId: 12, start: 30, end: 40, quote: 'Rosa en otro capítulo.' }, { id: 8, writingId: 9, start: 4, end: 8, quote: 'aquí' }] })),
    inbox: vi.fn(async () => ({})),
  },
}))

import AtlasDrawer from '../../../components/atlas/AtlasDrawer'
import { arrival, clearReturn, parseCita, readReturn, saveReturn } from '../jump'

afterEach(cleanup)
beforeEach(() => clearReturn())

const wrap = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('volver al sitio exacto', () => {
  it('una cita en la URL selecciona el pasaje', () => {
    expect(parseCita('?cita=12-30')).toEqual({ start: 12, end: 30 })
    expect(arrival('?cita=12-30', 4, 0)).toMatchObject({ caret: 12, end: 30, from: 'cita' })
  })
  it('volver devuelve caret y scroll guardados, una sola vez', () => {
    saveReturn({ writingId: 4, caret: 321, scroll: 1500, path: '/estudio/escrito/4' })
    expect(arrival('?volver=1', 4, 0)).toEqual({ caret: 321, end: 321, scroll: 1500, from: 'volver' })
    expect(readReturn()).toBeNull()
    expect(arrival('?volver=1', 4, 77)).toMatchObject({ caret: 77, from: 'propio' })
  })
  it('sin nada, el escrito queda donde estaba', () => {
    expect(arrival('', 4, 55)).toMatchObject({ caret: 55, from: 'propio' })
  })
})

describe('el cajón del Atlas', () => {
  it('no cambia el texto, selecciona aquí y salta a otro escrito', async () => {
    const onSelectRange = vi.fn()
    const onJump = vi.fn()
    wrap(<AtlasDrawer bookId={5} writingId={9} onClose={() => {}} onSelectRange={onSelectRange} onJump={onJump} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Rosa' }))
    expect(onSelectRange).toHaveBeenCalledWith(4, 8)
    fireEvent.click(screen.getByRole('tab', { name: 'Semillas' }))
    expect(screen.getByText('aún no aparece aquí')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Buscar' }))
    fireEvent.change(screen.getByLabelText('Buscar en el Atlas'), { target: { value: 'ros' } })
    fireEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Rosa' }))
    fireEvent.click(await screen.findByText('Rosa en otro capítulo.'))
    expect(onJump).toHaveBeenCalledWith(12, 30, 40)
    fireEvent.click(screen.getByText('aquí'))
    expect(onSelectRange).toHaveBeenLastCalledWith(4, 8)
  })

  it('resaltar menciones es opcional y apagado por defecto', async () => {
    const onHighlight = vi.fn()
    wrap(<AtlasDrawer bookId={5} writingId={9} onClose={() => {}} onHighlight={onHighlight} />)
    const box = await screen.findByLabelText(/Resaltar menciones/)
    expect(box.checked).toBe(false)
    fireEvent.click(box)
    expect(onHighlight).toHaveBeenCalledWith(true, [[4, 8, 1]])
  })
})
