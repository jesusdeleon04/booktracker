// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import Album from '../../components/pareja/album/Album'
import PegarDialog from '../../components/pareja/album/PegarDialog'
import { parejaApi } from '../pareja/api'
import { A } from '../pareja/album'

const piece = (over) => ({
  id: 1, pageId: 7, refKind: 'plan', refId: 3, x: 40, y: 40, rot: -3, z: 1, size: 46, fixStyle: 'washi', caption: '', note: 'en mayo',
  locked: false, authorFields: [], mine: true, missing: false, source: { title: 'Ver el mar', status: 'planned', body: '', authorName: 'Ana' }, ...over,
})
const album = (items) => ({ available: true, chapters: [], pages: [{ id: 7, position: 0, paper: 'kraft', chapterId: null, items }] })
const draw = (data = { status: 'active' }) => render(<MemoryRouter><Album data={data} /></MemoryRouter>)

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('El álbum de Eros', () => {
  it('pinta la pieza con el estado vivo de la cita y lo que escribieron', async () => {
    vi.spyOn(parejaApi, 'sheets').mockResolvedValue(album([piece()]))
    draw()
    expect(await screen.findByText('Ver el mar')).toBeTruthy()
    expect(screen.getByText('Por vivir')).toBeTruthy()
    expect(screen.getByText('en mayo')).toBeTruthy()
  })

  it('las flechas mueven la pieza elegida y la barra la gira', async () => {
    vi.spyOn(parejaApi, 'sheets').mockResolvedValue(album([piece()]))
    const edit = vi.spyOn(parejaApi, 'editItem').mockResolvedValue({})
    draw()
    const scrap = (await screen.findByText('Ver el mar')).closest('button')
    fireEvent.keyDown(scrap, { key: 'ArrowRight' })
    expect(edit).toHaveBeenLastCalledWith(1, { x: 42, y: 40 })
    fireEvent.click(scrap)
    fireEvent.click(screen.getByRole('button', { name: A.right }))
    await waitFor(() => expect(edit).toHaveBeenLastCalledWith(1, { rot: 1 }))
  })

  it('una pieza fijada no se mueve ni se despega, y la retirada queda marcada', async () => {
    vi.spyOn(parejaApi, 'sheets').mockResolvedValue(album([piece({ locked: true, missing: true, source: null })]))
    const edit = vi.spyOn(parejaApi, 'editItem').mockResolvedValue({})
    draw()
    const scrap = (await screen.findByText(A.gone)).closest('button')
    fireEvent.keyDown(scrap, { key: 'ArrowRight' })
    fireEvent.click(scrap)
    expect(edit).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: A.remove })).toBeNull()
    expect(screen.getByRole('button', { name: A.unlock })).toBeTruthy()
  })

  it('tocar un papelito lo abre en la misma hoja, se guarda solo y «Hecho» lo cierra', async () => {
    vi.spyOn(parejaApi, 'sheets').mockResolvedValue(album([piece({ refKind: 'note', refId: null, source: null, note: 'antes' })]))
    const edit = vi.spyOn(parejaApi, 'editItem').mockResolvedValue({})
    draw()
    fireEvent.click((await screen.findByText('antes')).closest('button'))
    fireEvent.change(screen.getByLabelText(A.note), { target: { value: 'después' } })
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: A.done }))
    await waitFor(() => expect(edit).toHaveBeenCalledWith(1, { note: 'después' }))
    await waitFor(() => expect(screen.queryByLabelText(A.note)).toBeNull())
  })

  it('«Añadir una pieza» la escribe en la hoja: crea una sola vez y la pega', async () => {
    vi.spyOn(parejaApi, 'sheets').mockResolvedValue(album([]))
    const create = vi.spyOn(parejaApi, 'createObject').mockResolvedValue({ id: 30 })
    const paste = vi.spyOn(parejaApi, 'paste').mockResolvedValue({ id: 31 })
    draw()
    fireEvent.click(await screen.findByRole('button', { name: 'Añadir una pieza' }))
    fireEvent.change(await screen.findByLabelText('Título'), { target: { value: 'la feria' } })
    fireEvent.keyDown(screen.getByLabelText('Título'), { key: 'Escape' })
    await waitFor(() => expect(paste).toHaveBeenCalledWith({ refKind: 'object', refId: 30, pageId: 7 }))
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('una canción sin enlace avisa junto al campo, no guarda y no cierra; un recuerdo no pide enlace', async () => {
    vi.spyOn(parejaApi, 'sheets').mockResolvedValue(album([]))
    const create = vi.spyOn(parejaApi, 'createObject').mockResolvedValue({ id: 30 })
    draw()
    fireEvent.click(await screen.findByRole('button', { name: 'Añadir una pieza' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Canción' }))
    fireEvent.change(screen.getByLabelText('Tu dedicatoria'), { target: { value: 'para ti' } })
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: A.done }))
    expect(screen.getByRole('alert').textContent).toBe(A.needSong)
    expect(create).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Recuerdo' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('«Pegar al libro» envía la referencia, no una copia', async () => {
    vi.spyOn(parejaApi, 'sheets').mockResolvedValue(album([]))
    const paste = vi.spyOn(parejaApi, 'paste').mockResolvedValue({ id: 2 })
    render(<MemoryRouter><PegarDialog target={{ refKind: 'letter', refId: 9 }} onClose={() => {}} /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: A.paste }))
    await waitFor(() => expect(paste).toHaveBeenCalledWith({ refKind: 'letter', refId: 9, fixStyle: 'washi', note: '', pageId: 7 }))
    expect(await screen.findByText(A.pasted, { exact: false })).toBeTruthy()
  })

  it('sin las tablas lo dice en vez de fallar', async () => {
    vi.spyOn(parejaApi, 'sheets').mockResolvedValue({ available: false, pages: [], chapters: [] })
    draw()
    expect(await screen.findByText(A.off)).toBeTruthy()
  })
})
