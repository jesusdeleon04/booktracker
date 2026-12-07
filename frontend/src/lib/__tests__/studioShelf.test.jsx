// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import BookShelf from '../../components/studio/BookShelf'

afterEach(cleanup)

const books = [
  { id: 1, name: 'Poesía', color: '#B07A9E', count: 12, edition: 'antigua', kind: 'poemario' },
  { id: 2, name: 'Relatos', color: '#E9A34F', count: 3, edition: 'mecanografiada', kind: '' },
  { id: 3, name: 'Ideas', color: '#6F9BB5', count: 0 },
]

function setup(props = {}) {
  const onSelect = vi.fn()
  const onCreate = vi.fn().mockResolvedValue({ id: 9 })
  const utils = render(<BookShelf books={books} looseCount={3} totalCount={15} selected={null} onSelect={onSelect} onCreate={onCreate} {...props} />)
  return { onSelect, onCreate, ...utils }
}

describe('«Mis libros» shelf', () => {
  it('every book is a toggle button with its name, kind and chapters, and no spine says «categoría»', () => {
    setup()
    const poesia = screen.getByRole('button', { name: 'Poesía, poemario, 12 capítulos' })
    expect(poesia.getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Ideas, libro, 0 capítulos' })).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/categor/i)
  })

  it('picking a book selects it; picking the selected one again clears the filter', () => {
    const { onSelect, rerender } = setup()
    fireEvent.click(screen.getByRole('button', { name: /^Relatos/ }))
    expect(onSelect).toHaveBeenLastCalledWith(2)
    rerender(<BookShelf books={books} looseCount={3} totalCount={15} selected={2} onSelect={onSelect} onCreate={() => {}} />)
    const relatos = screen.getByRole('button', { name: /^Relatos/ })
    expect(relatos.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(relatos)
    expect(onSelect).toHaveBeenLastCalledWith(null)
  })

  it('«Todos» and «Sueltos» are chips with their count; the pile of sheets does the same as «Sueltos»', () => {
    const { onSelect } = setup()
    expect(screen.getByRole('button', { name: /^Todos/ }).textContent).toContain('15')
    const chip = screen.getByRole('button', { name: /^Sueltos\s\d/ })
    expect(chip.textContent).toContain('3')
    fireEvent.click(chip)
    expect(onSelect).toHaveBeenLastCalledWith('loose')
    fireEvent.click(screen.getByRole('button', { name: 'Sueltos: 3' }))
    expect(onSelect).toHaveBeenLastCalledWith('loose')
  })

  it('hides «Sueltos» and the pile when there are none, unless they are selected', () => {
    const { rerender } = setup({ looseCount: 0 })
    expect(screen.queryByRole('button', { name: /^Sueltos\s\d/ })).toBeNull()
    rerender(<BookShelf books={books} looseCount={0} totalCount={15} selected="loose" onSelect={() => {}} onCreate={() => {}} />)
    expect(screen.getByRole('button', { name: /^Sueltos\s\d/ })).toBeTruthy()
  })

  it('arrow keys, Home and End move between the spines', () => {
    setup({ selected: 1 })
    const first = screen.getByRole('button', { name: /^Sueltos: / })
    const poesia = screen.getByRole('button', { name: /^Poesía/ })
    const relatos = screen.getByRole('button', { name: /^Relatos/ })
    expect(poesia.tabIndex).toBe(0) // roving tabindex: only the chosen one is a tab stop
    expect(relatos.tabIndex).toBe(-1)
    poesia.focus()
    fireEvent.keyDown(poesia, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(relatos)
    fireEvent.keyDown(relatos, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(poesia)
    fireEvent.keyDown(poesia, { key: 'Home' })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(first, { key: 'End' })
    expect(document.activeElement.getAttribute('data-shelf-item')).toBe('slot')
  })

  it('«Nuevo libro» creates a book from the header and from the gap on the shelf, then selects it', async () => {
    const { onSelect, onCreate } = setup()
    fireEvent.click(screen.getAllByRole('button', { name: 'Nuevo libro' })[0]) // header
    fireEvent.change(screen.getByLabelText('Nombre del libro'), { target: { value: 'Cartas' } })
    fireEvent.click(screen.getByText('Crear libro'))
    await waitFor(() => expect(onCreate).toHaveBeenCalledWith('Cartas'))
    await waitFor(() => expect(onSelect).toHaveBeenLastCalledWith(9))
  })

  it('names the chosen book fully under the shelf, with its edition', () => {
    setup({ selected: 1 })
    expect(screen.getByText('Poesía · poemario · 12 capítulos · edición Antigua')).toBeTruthy()
  })

  it('spreads the books over several shelves instead of one long row', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, name: `Libro ${i + 1}`, color: '#B07A9E', count: 5 }))
    const { container } = render(<BookShelf books={many} looseCount={0} totalCount={0} selected={null} onSelect={() => {}} onCreate={() => {}} />)
    expect(container.querySelectorAll('.shelf-row').length).toBeGreaterThan(2)
    expect(container.querySelectorAll('.spine').length).toBe(25)
  })
})

import { MemoryRouter } from 'react-router'
import ChapterList from '../../components/studio/ChapterList'
import { studioApi } from '../studio'

describe('the chosen book read as chapters', () => {
  it('numbers the writings in the book order, shows words and status, and offers «Abrir libro»', async () => {
    vi.spyOn(studioApi, 'book').mockResolvedValue({
      categoryId: 1, kind: 'poemario', edition: 'antigua',
      chapters: [
        { writingId: 10, title: 'Nocturno', words: 210, included: true, guest: false, status: 'final' },
        { writingId: 11, title: 'Marea', words: 340, included: true, guest: true, status: 'draft' },
        { writingId: 12, title: 'Aparte', words: 5, included: false, guest: false, status: 'draft' },
      ],
    })
    render(
      <MemoryRouter>
        <ChapterList book={{ id: 1, name: 'Poesía', kind: 'poemario', edition: 'antigua' }} refreshKey="a" />
      </MemoryRouter>,
    )
    await waitFor(() => expect(screen.getByText('Nocturno')).toBeTruthy())
    expect(screen.getByText(/poemario · 2 capítulos · 550 palabras · edición Antigua/)).toBeTruthy()
    const rows = screen.getAllByRole('listitem')
    expect(rows[0].textContent).toContain('1')
    expect(rows[0].textContent).toContain('Terminado')
    expect(rows[1].textContent).toContain('invitado')
    expect(rows[2].textContent).toContain('fuera del libro')
    expect(screen.getByRole('link', { name: /Abrir libro/ }).getAttribute('href')).toBe('/estudio/libro/1')
    expect(document.body.textContent).not.toMatch(/categor|arrastra/i)
  })

  it('says so when the book has no chapters yet', async () => {
    vi.spyOn(studioApi, 'book').mockResolvedValue({ categoryId: 2, chapters: [] })
    render(
      <MemoryRouter>
        <ChapterList book={{ id: 2, name: 'Ideas' }} refreshKey="a" />
      </MemoryRouter>,
    )
    await waitFor(() => expect(screen.getByText(/aún no tiene capítulos/)).toBeTruthy())
  })
})

describe('«Tarjetas» or «Lista» for a chosen book', () => {
  it('defaults to cards, remembers the choice and shows the chapter list only in the list view', async () => {
    localStorage.removeItem('bt-studio-book-view')
    const { readBookView, saveBookView } = await import('../../components/studio/ChapterList')
    expect(readBookView()).toBe('cards')
    saveBookView('list')
    expect(readBookView()).toBe('list')
    localStorage.setItem('bt-studio-book-view', 'raro')
    expect(readBookView()).toBe('cards')

    vi.spyOn(studioApi, 'book').mockResolvedValue({
      categoryId: 1, chapters: [{ writingId: 10, title: 'Nocturno', words: 210, included: true, guest: false, status: 'final' }],
    })
    const onView = vi.fn()
    const { rerender } = render(
      <MemoryRouter>
        <ChapterList book={{ id: 1, name: 'Poesía' }} refreshKey="a" view="cards" onView={onView} />
      </MemoryRouter>,
    )
    await waitFor(() => expect(screen.getByText(/1 capítulo/)).toBeTruthy())
    expect(screen.queryByText('Nocturno')).toBeNull()
    const group = screen.getByRole('group', { name: 'Ver el libro como' })
    const cards = screen.getByRole('button', { name: 'Tarjetas' })
    const list = screen.getByRole('button', { name: 'Lista' })
    expect(group.contains(cards)).toBe(true)
    expect(cards.getAttribute('aria-pressed')).toBe('true')
    expect(list.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(list)
    expect(onView).toHaveBeenCalledWith('list')
    rerender(
      <MemoryRouter>
        <ChapterList book={{ id: 1, name: 'Poesía' }} refreshKey="a" view="list" onView={onView} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Nocturno')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Abrir libro/ })).toBeTruthy()
  })
})

describe('a spine with an image', () => {
  const url = '/api/studio/media/' + 'b'.repeat(32)
  const withCover = [{ id: 1, name: 'Poesía', color: '#B07A9E', count: 4, edition: 'clasica', cover: { id: 5, url }, look: { text: 'auto', crop: { x: 0.2, y: 0.8 } } }, { id: 2, name: 'Ideas', color: '#6F9BB5', count: 1 }]

  it('shows a lazy thumbnail strip, framed as chosen, behind the title; a book without image keeps its colour', () => {
    const { container } = render(<BookShelf books={withCover} looseCount={0} totalCount={5} selected={null} onSelect={() => {}} onCreate={() => {}} />)
    const img = container.querySelector('.spine[data-image="true"] .spine-art img')
    expect(img.getAttribute('src')).toBe(url + '?w=96') // never the original
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(img.style.objectPosition).toBe('20% 80%')
    expect(container.querySelector('.spine[data-image="true"] .spine-title').textContent).toBe('Poesía')
    expect(container.querySelectorAll('.spine[data-image="true"]').length).toBe(1)
  })

  it('the chosen book shows its whole cover face on, from a 240 px thumbnail', () => {
    const { container } = render(<BookShelf books={withCover} looseCount={0} totalCount={5} selected={1} onSelect={() => {}} onCreate={() => {}} />)
    const front = container.querySelector('.shelf-front')
    expect(front.getAttribute('src')).toBe(url + '?w=240')
    expect(front.getAttribute('alt')).toBe('Portada de «Poesía»')
  })
})
