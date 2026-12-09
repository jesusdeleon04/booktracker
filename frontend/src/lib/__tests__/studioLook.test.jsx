// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BookLook from '../../components/studio/BookLook'
import { useStudio } from '../../store/useStudio'
import { studioApi } from '../studio'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const base = (extra = {}) => ({
  categories: [{ id: 1, name: 'Poesía', color: '#B07A9E', count: 4 }],
  shelf: [{ id: 1, edition: 'antigua', kind: 'poemario', cover: null, look: { text: 'auto', crop: { x: 0.5, y: 0.5 } }, ...extra }],
  images: [{ id: 7, url: '/api/studio/media/' + 'a'.repeat(32) }],
})

beforeEach(() => {
  useStudio.setState(base())
  vi.spyOn(studioApi, 'look').mockResolvedValue({ defaultColor: '#B07A9E' })
})

const open = () => render(<BookLook open onClose={() => {}} bookId={1} />)

describe('«Personalizar» the cover of a book', () => {
  it('is a dialog named after the book, with no «categoría» anywhere', async () => {
    open()
    expect(await screen.findByRole('dialog', { name: 'Personalizar la portada de «Poesía»' })).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/categor/i)
  })

  it('picks the ink by itself and says how readable it is', async () => {
    useStudio.setState(base({ edition: 'moderna' })) // a plain, light finish
    open()
    await screen.findByRole('dialog')
    expect(screen.getByText(/contraste \d+,\d a 1/)).toBeTruthy()
    // a pale colour switches the automatic ink to dark
    fireEvent.click(screen.getByLabelText('Color #F2C14E'))
    await waitFor(() => expect(screen.getByText(/Texto oscuro · contraste/)).toBeTruthy())
  })

  it('warns when a chosen ink does not read, and proposes the other one', async () => {
    useStudio.setState(base({ edition: 'moderna' }))
    open()
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByLabelText('Color #F2C14E'))
    fireEvent.click(screen.getByRole('button', { name: 'Claro' })) // light ink on a pale spine
    await waitFor(() => expect(screen.getByText(/se lee mal/)).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Usar texto oscuro' }))
    await waitFor(() => expect(screen.queryByText(/se lee mal/)).toBeNull())
  })

  it('saves only what changed', async () => {
    const set = vi.spyOn(studioApi, 'setLook').mockResolvedValue({ color: '#5E8C7A', cover: null, text: 'auto', crop: { x: 0.5, y: 0.5 } })
    open()
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByLabelText('Color #5E8C7A'))
    fireEvent.click(screen.getByText('Guardar'))
    await waitFor(() => expect(set).toHaveBeenCalledWith(1, { color: '#5E8C7A' }))
    expect(useStudio.getState().categories[0].color).toBe('#5E8C7A') // the same data the shelf and the manager read
  })

  it('renames the book from the same dialog', async () => {
    const upd = vi.spyOn(studioApi, 'updateCategory').mockResolvedValue({ id: 1, name: 'Versos' })
    const set = vi.spyOn(studioApi, 'setLook')
    open()
    await screen.findByRole('dialog')
    fireEvent.change(screen.getByLabelText('Nombre del libro'), { target: { value: '  Versos ' } })
    fireEvent.click(screen.getByText('Guardar'))
    await waitFor(() => expect(upd).toHaveBeenCalledWith(1, { name: 'Versos' }))
    expect(set).not.toHaveBeenCalled()
    expect(useStudio.getState().categories[0].name).toBe('Versos')
  })

  it('does not save a book without a name', async () => {
    const upd = vi.spyOn(studioApi, 'updateCategory')
    open()
    await screen.findByRole('dialog')
    fireEvent.change(screen.getByLabelText('Nombre del libro'), { target: { value: ' ' } })
    fireEvent.click(screen.getByText('Guardar'))
    expect(upd).not.toHaveBeenCalled()
  })

  it('does not call the server when nothing changed', async () => {
    const set = vi.spyOn(studioApi, 'setLook')
    const onClose = vi.fn()
    render(<BookLook open onClose={onClose} bookId={1} />)
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByText('Guardar'))
    expect(onClose).toHaveBeenCalled()
    expect(set).not.toHaveBeenCalled()
  })

  it('chooses an image from the library and saves its id', async () => {
    const set = vi.spyOn(studioApi, 'setLook').mockResolvedValue({ color: '#B07A9E', cover: { id: 7, url: 'x' }, text: 'auto', crop: { x: 0.5, y: 0.5 } })
    open()
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'Mis imágenes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Usar esta imagen' }))
    fireEvent.click(screen.getByText('Guardar'))
    await waitFor(() => expect(set).toHaveBeenCalledWith(1, { coverImageId: 7 }))
    expect(useStudio.getState().shelf[0].cover.id).toBe(7)
  })

  it('the library shows small thumbnails, never the original image', async () => {
    open()
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'Mis imágenes' }))
    const img = document.querySelector('.look-thumb img')
    expect(img.getAttribute('src')).toMatch(/\?w=96$/)
    expect(img.getAttribute('loading')).toBe('lazy')
  })

  it('«Restablecer» asks the server to go back to the default look', async () => {
    useStudio.setState(base({ cover: { id: 7, url: 'x' }, look: { text: 'dark', crop: { x: 0.2, y: 0.9 } } }))
    useStudio.setState((s) => ({ categories: [{ ...s.categories[0], color: '#112233' }] }))
    const set = vi.spyOn(studioApi, 'setLook').mockResolvedValue({ color: '#B07A9E', cover: null, text: 'auto', crop: { x: 0.5, y: 0.5 } })
    open()
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByText('Restablecer'))
    fireEvent.click(screen.getByText('Guardar'))
    await waitFor(() => expect(set).toHaveBeenCalledWith(1, { reset: true }))
    expect(useStudio.getState().categories[0].color).toBe('#B07A9E')
    expect(useStudio.getState().shelf[0].cover).toBeNull()
  })

  it('every colour is a button with a name and a pressed state; Escape closes', async () => {
    const onClose = vi.fn()
    render(<BookLook open onClose={onClose} bookId={1} />)
    await screen.findByRole('dialog')
    const current = screen.getByLabelText('Color #B07A9E')
    expect(current.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByLabelText('Color #E9A34F').getAttribute('aria-pressed')).toBe('false')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
})
