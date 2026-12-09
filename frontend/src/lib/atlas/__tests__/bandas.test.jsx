// @vitest-environment jsdom
// The Atlas in two bands beside the writing machine: the sheet makes room (never covered), two panels with their own
// tabs, what was open is remembered, nothing in focus mode unless the writer opens it, and the machine keeps its look.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({
  atlasApi: {
    drawer: vi.fn(async () => ({ bookId: 3, entities: [], seeds: [], mentions: [] })),
    entities: vi.fn(async () => ({ entities: [{ id: 1, name: 'Fia', kind: 'personaje', origin: 'author_written' }] })),
    writingQuotes: vi.fn(async () => ({ quotes: [] })),
  },
}))

import AtlasDrawer from '../../../components/atlas/AtlasDrawer'
import { GAP, PANEL_W, SHEET_MAX, loadSides, room, saveSides, setSide, sheetStyle, visibleSides } from '../sides'

const here = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(resolve(here, p), 'utf8')
afterEach(cleanup)
beforeEach(() => localStorage.clear())

describe('la hoja deja sitio', () => {
  it('con un panel o dos, la hoja se estrecha entre ellos y queda centrada en lo que sobra; nunca la cubren', () => {
    const band = PANEL_W + 2 * GAP
    expect(sheetStyle({ left: null, right: null }, true)).toBeUndefined()
    expect(sheetStyle({ left: null, right: 'fichas' }, true)).toEqual({
      width: `min(${SHEET_MAX}px, calc(100% - ${band}px))`,
      marginLeft: `calc(0px + max(0px, (100% - ${band}px - ${SHEET_MAX}px) / 2))`,
      marginRight: 'auto',
    })
    const both = sheetStyle({ left: 'citas', right: 'fichas' }, true)
    expect(both.width).toBe(`min(${SHEET_MAX}px, calc(100% - ${2 * band}px))`)
    expect(both.marginLeft.startsWith(`calc(${band}px + `)).toBe(true)
    // at 1280 px with both open: the sheet sits exactly between the panels
    const W = 1280
    const width = Math.min(SHEET_MAX, W - 2 * band)
    const left = band + Math.max(0, (W - 2 * band - SHEET_MAX) / 2)
    expect(left).toBeGreaterThanOrEqual(GAP + PANEL_W + GAP)
    expect(left + width).toBeLessThanOrEqual(W - PANEL_W - 2 * GAP)
  })
  it('en pantallas estrechas: un solo panel encima, la hoja intacta', () => {
    expect(visibleSides({ left: 'citas', right: 'fichas' }, false)).toEqual({ left: null, right: 'fichas' })
    expect(visibleSides({ left: 'citas', right: null }, false)).toEqual({ left: 'citas', right: null })
    expect(room({ left: 'citas', right: 'fichas' }, false)).toEqual({ left: 0, right: 0 })
    expect(sheetStyle({ left: 'citas', right: 'fichas' }, false)).toBeUndefined()
  })
})

describe('dos paneles a la vez', () => {
  it('cada lado con su pestaña; solo uno lleva la tira para marcar (y los atajos)', async () => {
    const tabs = { left: 'citas', right: 'fichas' }
    const onTab = vi.fn()
    render(
      <MemoryRouter>
        {['left', 'right'].map((side) => (
          <AtlasDrawer key={side} side={side} docked bookId={3} writingId={12} tab={tabs[side]} onTab={(t) => onTab(side, t)}
            primary={side === 'right'} selection={{ start: 0, end: 3, text: 'Fia' }} onClose={() => {}} />
        ))}
      </MemoryRouter>,
    )
    const left = screen.getByRole('complementary', { name: 'Atlas · panel izquierdo' })
    const right = screen.getByRole('complementary', { name: 'Atlas · panel derecho' })
    expect(left.className).toBe('atlas-drawer is-docked is-left')
    expect(right.className).toBe('atlas-drawer is-docked is-right')
    const selected = (el) => [...el.querySelectorAll('[role=tab]')].find((t) => t.getAttribute('aria-selected') === 'true').textContent
    expect(selected(left)).toBe('Citas')
    expect(selected(right)).toBe('Fichas')
    fireEvent.click([...left.querySelectorAll('[role=tab]')].find((t) => t.textContent === 'Notas'))
    expect(onTab).toHaveBeenCalledWith('left', 'notas')
    expect(right.querySelector('.atlas-code')).toBeTruthy()
    expect(left.querySelector('.atlas-code')).toBeNull()
  })
  it('pulsar en un panel no quita el foco ni la selección de la hoja', () => {
    render(<MemoryRouter><AtlasDrawer side="left" docked bookId={3} writingId={12} tab="fichas" onClose={() => {}} /></MemoryRouter>)
    const tab = screen.getByRole('tab', { name: 'Notas' })
    const ev = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    tab.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    const field = screen.getByLabelText('Buscar una ficha')
    const ev2 = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    field.dispatchEvent(ev2)
    expect(ev2.defaultPrevented).toBe(false)
  })
  it('abrir el otro lado con un control claro', () => {
    const other = vi.fn()
    render(<MemoryRouter><AtlasDrawer side="right" docked bookId={3} writingId={12} tab="fichas" onOpenOther={other} onClose={() => {}} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Abrir a la izquierda' }))
    expect(other).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Cerrar el panel derecho' })).toBeTruthy()
  })
})

describe('lo que estaba abierto se recuerda', () => {
  it('lados y pestañas en este navegador; la primera vez, un panel a la derecha', () => {
    expect(loadSides()).toEqual({ left: null, right: 'capitulo' })
    saveSides(setSide(setSide(loadSides(), 'left', 'citas'), 'right', 'notas'))
    expect(loadSides()).toEqual({ left: 'citas', right: 'notas' })
    saveSides({ left: null, right: null }) // closing everything keeps the last layout for the next time
    expect(loadSides()).toEqual({ left: 'citas', right: 'notas' })
    localStorage.setItem('bt.atlas.sides', JSON.stringify({ left: 'nada', right: 7 }))
    expect(loadSides()).toEqual({ left: null, right: 'capitulo' })
  })
})

describe('la máquina de escribir y el modo enfoque', () => {
  const src = read('../../../pages/studio/Editor.jsx')
  it('en modo enfoque no aparece nada salvo que el autor lo abra, y al salir vuelve a como estaba', () => {
    expect(src).toMatch(/const atlasShown = focusMode \? focusAtlas : atlasOpen/)
    expect(src).toMatch(/if \(document\.documentElement\.classList\.contains\('studio-focusing'\)\) setFocusAtlas\(\(on\) => !on\)/)
    expect(src.match(/setFocusAtlas\(false\)/g).length).toBeGreaterThanOrEqual(2) // entering and leaving focus
    expect(src).toMatch(/\{\['left', 'right'\]\.filter\(\(side\) => atlasVisible\[side\]\)\.map/)
  })
  it('la hoja conserva su aspecto: solo cambian sus márgenes y su ancho', () => {
    expect(src).toMatch(/className=\{`atlas-room relative z-10 max-w-\[880px\] px-2 pt-20 pb-40 sm:px-6 /)
    expect(src).toMatch(/style=\{sheetRoom\}/)
    expect(Object.keys(sheetStyle({ left: 'citas', right: null }, true)).sort()).toEqual(['marginLeft', 'marginRight', 'width'])
    const css = read('../../../components/atlas/drawer.css')
    expect(css).toMatch(/\.atlas-room \{ transition: margin 280ms ease, width 280ms ease, transform 500ms ease; \}/)
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.atlas-room \{ transition: none; \}/)
    expect(css).toMatch(/@media \(min-width: 1100px\) \{\s*\.atlas-drawer\.is-docked/)
  })
})
