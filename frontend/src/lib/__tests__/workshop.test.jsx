// @vitest-environment jsdom
import { useState } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OutlineTree from '../../components/studio/book/OutlineTree'
import OutlineBoard, { columnsOf } from '../../components/studio/book/OutlineBoard'
import MenuButton from '../../components/studio/book/MenuButton'
import { withKeys } from '../outline'
import { studioApi } from '../studio'

vi.mock('../supabase', () => ({ supabase: null }))
afterEach(cleanup)

const w = (id, extra = {}) => ({ id: 100 + id, kind: 'writing', writingId: id, included: true, title: `E${id}`, words: 10, status: 'draft', children: [], ...extra })
const start = () => withKeys([{ id: 1, kind: 'section', title: 'Parte I', included: true, children: [w(1), w(2)] }, w(3)])

function Harness({ inBook = false, board = false, unplaced = [], onTree = () => {}, announce = () => {} }) {
  const [tree, setTree] = useState(start)
  const [collapsed, setCollapsed] = useState(new Set())
  const [sel, setSel] = useState(null)
  const change = (fn) => setTree((t) => {
    const n = fn(t)
    onTree(n)
    return n
  })
  const props = { tree, change, selectedKey: sel, onSelect: setSel, unplaced, announce }
  if (inBook) return <MemoryRouter initialEntries={['/estudio/libro/5']}><Routes><Route path="/estudio/libro/:categoryId" element={<OutlineTree {...props} collapsed={collapsed} setCollapsed={setCollapsed} />} /></Routes></MemoryRouter>
  return <MemoryRouter>{board ? <OutlineBoard {...props} /> : <OutlineTree {...props} collapsed={collapsed} setCollapsed={setCollapsed} />}</MemoryRouter>
}

const titles = () => [...document.querySelectorAll('.wk-row .wk-title')].map((e) => e.textContent)

describe('the workshop index (list)', () => {
  it('names levels as the book does, and never says «categoría»', () => {
    render(<Harness unplaced={[{ writingId: 9, title: 'Suelto', words: 3 }]} />)
    expect(screen.getAllByText(/^Parte/)[0]).toBeTruthy()
    expect(document.body.textContent).toMatch(/Capítulo/)
    expect(screen.getByText('Sin colocar · 1')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/categor/i)
  })

  it('moves with the keyboard on the handle and says where it went', () => {
    const announce = vi.fn()
    render(<Harness announce={announce} />)
    const handle = screen.getByLabelText(/Mover «E2»/)
    fireEvent.keyDown(handle, { key: ' ' })
    fireEvent.keyDown(handle, { key: 'ArrowUp' })
    expect(announce).toHaveBeenLastCalledWith('Moviendo «E2»: posición 1 de 2, dentro de «Parte I».')
    fireEvent.keyDown(handle, { key: ' ' })
    expect(titles()).toEqual(['Parte I', 'E2', 'E1', 'E3'])
  })

  it('Escape puts it back where it was', () => {
    render(<Harness />)
    const handle = screen.getByLabelText(/Mover «E3»/)
    fireEvent.keyDown(handle, { key: 'Enter' })
    fireEvent.keyDown(handle, { key: 'ArrowUp' })
    fireEvent.keyDown(handle, { key: 'Escape' })
    expect(titles()).toEqual(['Parte I', 'E1', 'E2', 'E3'])
  })

  it('the chosen row shows its move buttons', () => {
    const onTree = vi.fn()
    render(<Harness onTree={onTree} />)
    fireEvent.click(screen.getByText('E3'))
    fireEvent.click(screen.getByLabelText('Subir «E3»'))
    const tree = onTree.mock.calls.at(-1)[0]
    expect(tree).toHaveLength(1) // it went into the part above, at its end
    expect(tree[0].children.map((n) => n.title)).toEqual(['E1', 'E2', 'E3'])
  })

  it('«Sin colocar» puts a writing back in the book', () => {
    const onTree = vi.fn()
    render(<Harness onTree={onTree} unplaced={[{ writingId: 9, title: 'Suelto', words: 3 }]} />)
    fireEvent.click(screen.getByLabelText('Añadir «Suelto» al libro'))
    expect(onTree.mock.calls.at(-1)[0].at(-1)).toMatchObject({ kind: 'writing', writingId: 9 })
  })
})

describe('the board', () => {
  it('one column per part, then outside parts and «Sin colocar»', () => {
    const cols = columnsOf(start(), [{ writingId: 9, title: 'Suelto' }])
    expect(cols.map((c) => c.title)).toEqual(['Parte I', 'Fuera de partes', 'Sin colocar'])
    expect(cols[0].cards.map((c) => c.node.title)).toEqual(['E1', 'E2'])
  })

  it('shows the summary, or the start of the text in grey', () => {
    const tree = withKeys([w(1, { extra: { summary: 'Mi resumen' } }), w(2, { excerpt: 'Érase una vez' })])
    function B() {
      const [t, setT] = useState(tree)
      return <MemoryRouter><OutlineBoard tree={t} change={(fn) => setT(fn)} unplaced={[]} selectedKey={null} onSelect={() => {}} announce={() => {}} /></MemoryRouter>
    }
    render(<B />)
    expect(screen.getByText('Mi resumen').className).not.toMatch(/is-excerpt/)
    expect(screen.getByText('Érase una vez').className).toMatch(/is-excerpt/)
  })
})

describe('menu button', () => {
  it('is an accessible menu: opens, moves with arrows, closes with Escape and gives the focus back', () => {
    const pick = vi.fn()
    render(<MenuButton label="Publicar y compartir" items={[{ label: 'Uno', onSelect: pick }, { label: 'Dos' }]}>Abrir</MenuButton>)
    const btn = screen.getByRole('button', { name: 'Publicar y compartir' })
    expect(btn.getAttribute('aria-haspopup')).toBe('menu')
    fireEvent.click(btn)
    const menu = screen.getByRole('menu')
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(2)
    fireEvent.keyDown(menu, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(btn)
    fireEvent.click(btn)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Uno' }))
    expect(pick).toHaveBeenCalled()
  })
})

describe('E5 · bringing writings from your library', () => {
  it('lists your writings, cannot bring one twice, and hands the chosen ones back as guests', async () => {
    const { default: LibraryDialog } = await import('../../components/studio/book/LibraryDialog')
    const { api } = await import('../api')
    const get = vi.spyOn(api, 'get').mockImplementation(async (path) => {
      if (path === '/studio/books') return { books: [{ id: 2, title: 'Versos' }, { id: 7, title: 'Este' }] }
      return {
        writings: [
          { writingId: 11, title: 'Lluvia de agosto', words: 212, status: 'revised', bookId: 2, bookName: 'Versos', inThisBook: false, own: false },
          { writingId: 12, title: 'Lluvia', words: 90, status: 'draft', bookId: 2, bookName: 'Versos', inThisBook: true, own: false },
        ],
      }
    })
    const onBring = vi.fn()
    render(<LibraryDialog open onClose={() => {}} bookId={7} parts={[{ key: 'i1', title: 'Parte I' }]} onBring={onBring} />)
    const first = await screen.findByText('Lluvia de agosto', {}, { timeout: 8000 })
    expect(screen.getByText(/ya está en este libro/)).toBeTruthy()
    const boxes = screen.getAllByRole('checkbox')
    expect(boxes[1].disabled).toBe(true)
    fireEvent.click(first)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'i1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Traer 1 escrito' }))
    expect(onBring).toHaveBeenCalledWith([{ writingId: 11, title: 'Lluvia de agosto', words: 212, status: 'revised', guest: true, home: 'Versos' }], 'i1')
    expect(screen.queryByText('Este')).toBeNull() // this very book is not a source
    expect(document.body.textContent).not.toMatch(/categor/i)
    get.mockRestore()
  })
})

describe('E6 · the chapters of a book in reading order', () => {
  it('structure first (with guests), then what is «sin colocar»; a legacy book keeps its list', async () => {
    const { readingOrder } = await import('../../components/studio/book/BookStrip')
    const sheet = {
      items: [{ id: 1, kind: 'section', title: 'Parte I', children: [{ id: 2, kind: 'writing', writingId: 10, title: 'Uno', children: [] }] }, { id: 3, kind: 'writing', writingId: 11, title: 'Invitado', guest: true, children: [] }],
      unplaced: [{ writingId: 12, title: 'Suelto' }],
    }
    expect(readingOrder(sheet).map((c) => [c.writingId, c.itemId, c.parent])).toEqual([[10, 2, 'Parte I'], [11, 3, ''], [12, null, '']])
    expect(readingOrder({ items: null, chapters: [{ writingId: 5, title: 'A' }] }).map((c) => c.writingId)).toEqual([5])
  })
})

describe('«Añadir parte»', () => {
  it('leaves the new part with a first writing inside, ready to open', async () => {
    const create = vi.spyOn(studioApi, 'create').mockResolvedValue({ id: 77, title: 'Capítulo nuevo', status: 'draft' })
    const announce = vi.fn()
    let last = null
    render(<Harness inBook announce={announce} onTree={(t) => (last = t)} />)
    fireEvent.click(screen.getByText('Añadir parte'))
    await waitFor(() => expect(titles()).toEqual(['Parte I', 'E1', 'E2', 'E3', 'Capítulo nuevo']))
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ bookId: 5, title: 'Capítulo nuevo' }))
    const part = last.find((n) => n.kind === 'section' && n.title === 'Parte 2')
    expect(part.children.map((n) => n.writingId)).toEqual([77]) // a real writing inside the new part
  })
})
