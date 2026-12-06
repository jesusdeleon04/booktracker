// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import ReadingRoom from '../ReadingRoom'
import { assertAdapter } from '../adapters/contract'
import { createFakeAdapter } from './fakeAdapter'

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.matchMedia = window.matchMedia || ((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  window.IntersectionObserver = window.IntersectionObserver || class { observe() {} disconnect() {} }
})
afterEach(cleanup)

const setup = async (props = {}, adapterOpts) => {
  const adapter = createFakeAdapter(adapterOpts)
  const onPosition = vi.fn()
  const onBookmarks = vi.fn()
  const view = render(
    <ReadingRoom adapter={adapter} loadSource={async () => 'fuente'} title="T" author="A" onPosition={onPosition} onBookmarks={onBookmarks} onClose={() => {}} {...props} />,
  )
  await waitFor(() => expect(adapter.calls.some((c) => c[0] === 'render')).toBe(true))
  return { adapter, onPosition, onBookmarks, ...view }
}

describe('adapter contract', () => {
  it('accepts a conforming adapter and rejects an incomplete one', () => {
    expect(() => assertAdapter(createFakeAdapter())).not.toThrow()
    expect(() => assertAdapter({ open() {} })).toThrow(/contrato/)
    expect(() => assertAdapter({ ...createFakeAdapter(), capabilities: { teleport: true } })).toThrow(/desconocidas/)
  })
})

describe('<ReadingRoom> with a fake adapter', () => {
  it('opens the source, renders into its container and forwards the position', async () => {
    const { adapter, onPosition } = await setup()
    expect(adapter.calls[0]).toEqual(['open', 'fuente'])
    expect(onPosition).toHaveBeenCalledWith(expect.objectContaining({ locator: { page: 0 } }))
    expect(screen.getByRole('toolbar')).toBeTruthy()
  })

  it('turns pages with the keyboard', async () => {
    const { adapter } = await setup()
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(adapter.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['next', 'prev']))
  })

  it('toggles a bookmark at the current position (M)', async () => {
    const { onBookmarks } = await setup()
    await act(async () => fireEvent.keyDown(window, { key: 'm' }))
    expect(onBookmarks).toHaveBeenCalledTimes(1)
    expect(onBookmarks.mock.calls[0][0][0].locator).toEqual({ page: 0 })
  })

  it('hides the controls the adapter cannot honour', async () => {
    await setup({}, { capabilities: { search: false, toc: false } })
    expect(screen.queryByRole('button', { name: /Buscar/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Índice/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Ajustes/ })).toBeTruthy()
  })

  it('destroys the adapter when it unmounts', async () => {
    const { adapter, unmount } = await setup()
    unmount()
    expect(adapter.calls.some((c) => c[0] === 'destroy')).toBe(true)
  })
})
