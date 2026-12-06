// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CategoryList } from '../../components/studio/StudioBits'
import BookManager from '../../components/studio/BookManager'
import { useStudio } from '../../store/useStudio'
import { studioApi } from '../studio'
import { studio as copy } from '../copy'

afterEach(cleanup)

const books = [
  { id: 1, name: 'Poesía', color: '#B07A9E', count: 2 },
  { id: 2, name: 'Relatos', color: '#E9A34F', count: 0 },
]

describe('a book is what used to be a category: the screens say «libro»', () => {
  it('lists the books to put a writing in, with a "loose" option that sends null', () => {
    const onChange = vi.fn()
    render(<CategoryList categories={books} value={1} onChange={onChange} onCreate={() => {}} allowNone />)
    fireEvent.click(screen.getByText('Suelto (sin libro)'))
    expect(onChange).toHaveBeenCalledWith(null)
    fireEvent.click(screen.getByText('Relatos'))
    expect(onChange).toHaveBeenLastCalledWith(2)
    expect(screen.getByText('Nuevo libro')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/categor/i)
  })

  it('counts only the writings that have a book; loose ones are not a book', () => {
    useStudio.setState({
      categories: books,
      writings: [
        { id: 1, categoryId: 1 },
        { id: 2, categoryId: null },
      ],
    })
    // deleting book 1 sends its writings to "loose" (movedTo: null)
    vi.spyOn(studioApi, 'deleteCategory').mockResolvedValue({ id: 1, movedTo: null, moved: 1 })
    return useStudio
      .getState()
      .deleteCategory(1)
      .then(() => {
        const s = useStudio.getState()
        expect(s.categories.map((c) => c.id)).toEqual([2])
        expect(s.writings.find((w) => w.id === 1).categoryId).toBeNull()
        expect(s.categories[0].count).toBe(0)
      })
  })

  it('deleting a writing names the books it leaves and says published copies do not change', () => {
    const text = copy.deleteMessage('Nocturno', [
      { id: 1, name: 'Poesía' },
      { id: 2, name: 'Antología', guest: true },
    ])
    expect(text).toContain('«Poesía», «Antología» (invitado)')
    expect(text).toMatch(/copias ya publicadas o enviadas no cambian/)
    expect(copy.deleteMessage('Suelto', [])).toContain('No está en ningún libro')
  })
})

describe('deleting a book from the manager', () => {
  beforeEach(() => {
    useStudio.setState({ categories: books, writings: [] })
  })

  it('asks the server what it touches and tells the person before deleting anything', async () => {
    const impact = vi.spyOn(studioApi, 'bookImpact').mockResolvedValue({
      id: 1, name: 'Poesía', writings: 2, guests: 0, items: 0, hasSheet: true,
      publication: { id: 9, audience: 'friends', withdrawn: false },
    })
    const del = vi.spyOn(studioApi, 'deleteCategory').mockResolvedValue({ id: 1, movedTo: null, moved: 2, retired: true })
    render(<BookManager open onClose={() => {}} />)
    fireEvent.click(screen.getByLabelText('Eliminar Poesía'))
    await waitFor(() => expect(screen.getByText(/no se borran/)).toBeTruthy(), { timeout: 5000 })
    expect(impact).toHaveBeenCalledWith(1)
    const group = screen.getByRole('group', { name: 'Eliminar «Poesía»' })
    expect(group.textContent).toMatch(/pasan a «Sueltos»/)
    expect(group.textContent).toMatch(/Está publicado en la Tertulia/)
    expect(group.textContent).toMatch(/ya enviaste a tus amigos se quedan en su buzón/)
    expect(del).not.toHaveBeenCalled() // opening the confirmation changes nothing
    fireEvent.click(screen.getByLabelText('Retirar también la publicación de la Tertulia'))
    fireEvent.click(screen.getByText('Eliminar libro'))
    await waitFor(() => expect(del).toHaveBeenCalledWith(1, { moveTo: undefined, retire: true }), { timeout: 5000 })
  })
})
