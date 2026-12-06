// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import ReadingRoom from '../ReadingRoom'
import EpubAdapter, { layoutAttributes } from '../adapters/EpubAdapter'
import { READING_DEFAULTS, useReadingSettings } from '../settings/useReadingSettings'
import { createFakeAdapter } from './fakeAdapter'

vi.mock('../../../vendor/foliate-js/view.js', () => ({}))

let stageWidth = 1280
beforeAll(() => {
  globalThis.ResizeObserver = class {
    constructor(cb) {
      globalThis.__ro = cb
    }
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.matchMedia = window.matchMedia || ((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  window.IntersectionObserver = window.IntersectionObserver || class { observe() {} disconnect() {} }
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => stageWidth })
})
afterEach(() => {
  cleanup()
  stageWidth = 1280
  useReadingSettings.setState({ ...READING_DEFAULTS })
})

describe('layoutAttributes', () => {
  it('two columns only for a spread; one column for a single page or scrolling', () => {
    expect(layoutAttributes({ flow: 'paginated', width: 'normal' }, true)['max-column-count']).toBe('2')
    expect(layoutAttributes({ flow: 'paginated', width: 'normal' }, false)['max-column-count']).toBe('1')
    expect(layoutAttributes({ flow: 'scrolled', width: 'normal' }, true)).toMatchObject({ flow: 'scrolled', 'max-column-count': '1' })
  })
})

describe('<ReadingRoom> spread', () => {
  it('tells the adapter whether the room shows two pages, every time that changes', async () => {
    const adapter = createFakeAdapter()
    render(<ReadingRoom adapter={adapter} loadSource={async () => 'x'} title="T" author="A" onPosition={() => {}} onBookmarks={() => {}} onClose={() => {}} />)
    const layouts = () => adapter.calls.filter((c) => c[0] === 'applySettings').map((c) => c[4])
    await waitFor(() => expect(layouts().at(-1)).toEqual({ spread: true }))

    await act(async () => useReadingSettings.getState().set({ spread: 'single' }))
    await waitFor(() => expect(layouts().at(-1)).toEqual({ spread: false }))

    await act(async () => useReadingSettings.getState().set({ spread: 'auto' }))
    await waitFor(() => expect(layouts().at(-1)).toEqual({ spread: true })) // Una → Doble

    await act(async () => useReadingSettings.getState().set({ flow: 'scrolled' }))
    await waitFor(() => expect(layouts().at(-1)).toEqual({ spread: false })) // Páginas → Desplazar
    await act(async () => useReadingSettings.getState().set({ flow: 'paginated' }))
    await waitFor(() => expect(layouts().at(-1)).toEqual({ spread: true }))

    stageWidth = 900 // the window narrows
    await act(async () => globalThis.__ro?.())
    await waitFor(() => expect(layouts().at(-1)).toEqual({ spread: false }))
    expect(screen.getByRole('toolbar')).toBeTruthy()
  })
})

describe('EpubAdapter.applySettings', () => {
  async function opened() {
    const attrs = {}
    const renderer = { setAttribute: vi.fn((k, v) => (attrs[k] = v)), removeAttribute: vi.fn(), setStyles: vi.fn(), render: vi.fn() }
    if (!customElements.get('foliate-view')) {
      customElements.define(
        'foliate-view',
        class extends HTMLElement {
          book = { toc: [], metadata: {}, transformTarget: new EventTarget(), sections: [] }
          renderer = globalThis.__renderer
          async open() {}
          async init() {}
          addAnnotation() {}
        },
      )
    }
    globalThis.__renderer = renderer
    const adapter = new EpubAdapter()
    await adapter.open({ blob: new Blob(['x']), name: 'a.epub' })
    const container = document.createElement('div')
    // the adapter's own container is narrow, as in single-page mode: it must not veto a spread
    Object.defineProperty(container, 'clientWidth', { value: 640 })
    await adapter.render(container, { settings: { ...READING_DEFAULTS, spread: 'single' }, edition: null, theme: 'night', layout: { spread: false } })
    return { adapter, attrs, renderer }
  }

  it('widens to two columns when the room says so, even from a narrow container, and re-paginates', async () => {
    const { adapter, attrs, renderer } = await opened()
    expect(attrs['max-column-count']).toBe('1')
    renderer.render.mockClear()
    adapter.applySettings({ ...READING_DEFAULTS, spread: 'auto' }, null, 'night', { spread: true })
    expect(attrs['max-column-count']).toBe('2')
    expect(renderer.render).toHaveBeenCalledTimes(1)
    const order = [...renderer.setAttribute.mock.invocationCallOrder, ...renderer.render.mock.invocationCallOrder]
    expect(Math.max(...renderer.setAttribute.mock.invocationCallOrder)).toBeLessThan(renderer.render.mock.invocationCallOrder[0])
    expect(order.length).toBeGreaterThan(1)
  })

  it('goes back to one column and to scrolling', async () => {
    const { adapter, attrs } = await opened()
    adapter.applySettings({ ...READING_DEFAULTS }, null, 'night', { spread: true })
    expect(attrs['max-column-count']).toBe('2')
    adapter.applySettings({ ...READING_DEFAULTS, spread: 'single' }, null, 'night', { spread: false })
    expect(attrs['max-column-count']).toBe('1')
    adapter.applySettings({ ...READING_DEFAULTS, flow: 'scrolled' }, null, 'night', { spread: false })
    expect(attrs.flow).toBe('scrolled')
  })
})
