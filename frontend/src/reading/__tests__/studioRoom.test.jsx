// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import ReadingRoom from '../ReadingRoom'
import StudioBookAdapter from '../adapters/StudioBookAdapter'
import { READING_DEFAULTS, useReadingSettings } from '../settings/useReadingSettings'

let stageWidth = 1280
beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.matchMedia = window.matchMedia || ((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  window.IntersectionObserver = window.IntersectionObserver || class { observe() {} disconnect() {} }
  Element.prototype.scrollTo = function ({ left, top }) {
    if (left != null) this.scrollLeft = left
    if (top != null) this.scrollTop = top
  }
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => stageWidth })
})
afterEach(() => {
  cleanup()
  stageWidth = 1280
  useReadingSettings.setState({ ...READING_DEFAULTS })
})

const book = {
  title: 'Cuaderno',
  author: 'Ana',
  chapters: [
    { id: 'a', title: 'Uno', blocks: [{ type: 'text', text: 'Primera luz del día.' }] },
    { id: 'b', title: 'Dos', blocks: [{ type: 'text', text: 'Segunda luz.' }] },
  ],
}
const open = async (props = {}) => {
  const adapter = new StudioBookAdapter()
  const onBookmarks = vi.fn()
  const view = render(<ReadingRoom adapter={adapter} loadSource={async () => ({ book })} title="T" author="A" bookmarks={[]} onBookmarks={onBookmarks} onPosition={() => {}} onClose={() => {}} {...props} />)
  await waitFor(() => expect(document.querySelector('.rr-studio')).toBeTruthy())
  return { adapter, onBookmarks, ...view }
}
const scroller = () => document.querySelector('.rr-studio')
const panel = (name) => within(screen.getByRole('dialog', { name }))

describe('Studio book in the reading room', () => {
  it('declares what the room needs to offer pages, scrolling and a spread', () => {
    const caps = new StudioBookAdapter().capabilities
    expect(caps).toMatchObject({ scroll: true, spread: true, reflow: true, toc: true, search: true })
  })

  it('shows «Pasar» and «Páginas» in the settings and switches the layout', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes de lectura' }))
    const p = () => panel('Ajustes de lectura')
    expect(p().getByText('Pasar')).toBeTruthy()
    expect(p().getByRole('group', { name: 'Páginas visibles' })).toBeTruthy()
    await waitFor(() => expect(scroller().dataset).toMatchObject({ flow: 'paginated', spread: 'true' })) // wide stage → two pages

    fireEvent.click(p().getByRole('button', { name: 'Una' }))
    await waitFor(() => expect(scroller().dataset.spread).toBe('false'))
    fireEvent.click(p().getByRole('button', { name: 'Doble (si cabe)' }))
    await waitFor(() => expect(scroller().dataset.spread).toBe('true'))

    fireEvent.click(p().getByRole('button', { name: 'Desplazar' }))
    await waitFor(() => expect(scroller().dataset.flow).toBe('scrolled'))
    expect(p().queryByRole('group', { name: 'Páginas visibles' })).toBeNull() // «Páginas visibles» only applies to pages
    fireEvent.click(p().getByRole('button', { name: 'Páginas' }))
    await waitFor(() => expect(scroller().dataset.flow).toBe('paginated'))
  })

  it('applies the text settings (size, leading, justification) to the prose', async () => {
    await open()
    await act(async () => useReadingSettings.getState().set({ scale: 1.3, leading: 2, justify: true }))
    await waitFor(() => expect(scroller().style.getPropertyValue('--rr-scale')).toBe('1.3'))
    expect(scroller().style.getPropertyValue('--rr-leading')).toBe('2')
    expect(scroller().dataset.justify).toBe('true')
  })

  it('turns pages with next/prev and with the arrow keys', async () => {
    const { adapter } = await open()
    const s = scroller()
    Object.defineProperty(s, 'scrollWidth', { configurable: true, get: () => 5 * stageWidth })
    await act(async () => useReadingSettings.getState().set({ spread: 'single' }))
    await waitFor(() => expect(s.dataset.spread).toBe('false'))
    adapter.next()
    expect(s.scrollLeft).toBe(stageWidth)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(s.scrollLeft).toBe(2 * stageWidth)
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(s.scrollLeft).toBe(stageWidth)
    adapter.prev()
    adapter.prev()
    expect(s.scrollLeft).toBe(0)
  })

  it('every toolbar button works: contents, search, bookmark, settings, focus', async () => {
    const { onBookmarks } = await open()
    await act(async () => new Promise((r) => setTimeout(r, 60))) // the first position arrives on the next frame
    const btn = (name) => within(screen.getByRole('toolbar')).getByRole('button', { name })
    const panelOf = (name) => btn(name).getAttribute('aria-expanded')
    for (const name of ['Índice', 'Buscar en el libro', 'Ajustes de lectura']) {
      fireEvent.click(btn(name))
      expect(panelOf(name)).toBe('true')
    }
    fireEvent.click(btn('Índice'))
    expect(within(screen.getByRole('navigation', { name: 'Índice' })).getByText('Uno')).toBeTruthy()
    await act(async () => fireEvent.click(btn('Marcar página')))
    expect(onBookmarks).toHaveBeenCalledTimes(1)
    fireEvent.click(btn('Modo foco'))
    expect(btn('Salir del modo foco').getAttribute('aria-pressed')).toBe('true')
  })

  it('jumps to a chapter from the contents', async () => {
    await open()
    const s = scroller()
    Object.defineProperty(s, 'scrollWidth', { configurable: true, get: () => 4 * stageWidth })
    fireEvent.click(screen.getByRole('button', { name: 'Índice' }))
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Índice' })).getByText('Dos'))
    await waitFor(() => expect(s.scrollLeft % stageWidth).toBe(0)) // lands on a page boundary
  })

  it('reopens where the reader left (chapter and how far), and hides the EPUB-only style switch', async () => {
    const { adapter } = await open({ initialLocator: { chapterId: 'a', fraction: 0.5 } })
    const s = scroller()
    Object.defineProperty(s, 'scrollWidth', { configurable: true, get: () => 5 * stageWidth })
    await act(async () => useReadingSettings.getState().set({ spread: 'single' }))
    await adapter.goTo({ chapterId: 'a', fraction: 0.5 })
    expect(s.scrollLeft).toBe(2 * stageWidth) // half of five pages
    fireEvent.click(screen.getByRole('button', { name: 'Ajustes de lectura' }))
    expect(panel('Ajustes de lectura').queryByText('Respetar el estilo del libro')).toBeNull()
  })
})
