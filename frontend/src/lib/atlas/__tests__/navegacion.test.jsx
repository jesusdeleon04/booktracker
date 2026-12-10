// @vitest-environment jsdom
// Navegación y estilo unificados: 4 secciones del Atlas con segunda fila, barra del editor con menú «Más», variables compartidas.
import { cleanup, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({
  atlasApi: {
    summary: vi.fn(async () => ({ title: 'Libro', analyzed: true, entities: 1, findings: 3 })),
    entities: vi.fn(async () => ({ entities: [] })),
    poetry: vi.fn(async () => null),
    pulse: vi.fn(async () => ({})),
    resonances: vi.fn(async () => ({ resonances: [] })),
    graph: vi.fn(async () => ({ nodes: [], edges: [] })),
  },
}))
import Atlas, { SECTIONS, TABS } from '../../../pages/studio/Atlas'

const here = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(resolve(here, p), 'utf8')
afterEach(cleanup)

describe('pestañas del Atlas en cuatro secciones', () => {
  it('cada una de las 17 vistas está en una sola sección y las rutas no cambian', () => {
    const all = SECTIONS.flatMap((s) => s[2])
    expect(SECTIONS.map((s) => s[1])).toEqual(['Fichas', 'Relaciones y tiempo', 'Lecturas', 'Revisión'])
    expect([...all].sort()).toEqual(TABS.map((t) => t[0]).sort())
    expect(new Set(all).size).toBe(17)
  })
  it('una fila de secciones y debajo solo las vistas de la sección activa, con el contador de hallazgos', { timeout: 15000 }, async () => {
    render(<MemoryRouter initialEntries={['/estudio/libro/3/atlas/resonancias']}><Routes><Route path="/estudio/libro/:bookId/atlas/:vista?" element={<Atlas />} /></Routes></MemoryRouter>)
    const secs = await screen.findByRole('navigation', { name: 'Secciones del Atlas' }, { timeout: 8000 })
    expect(within(secs).getAllByRole('link').map((a) => a.textContent)).toEqual(['Fichas', 'Relaciones y tiempo', 'Lecturas', 'Revisión · 3'])
    expect(within(secs).getByRole('link', { name: 'Lecturas' }).getAttribute('aria-current')).toBe('true')
    const views = screen.getByRole('navigation', { name: 'Vistas del Atlas' })
    expect(within(views).getAllByRole('link').map((a) => a.textContent)).toEqual(['Resonancias', 'Huella', 'Tabla', 'Peso', 'Consultas', 'Continuidad', 'Familias'])
    expect(within(views).getByRole('link', { name: 'Resonancias' }).getAttribute('href')).toBe('/estudio/libro/3/atlas/resonancias')
  })
})

describe('barra superior del editor', () => {
  const src = read('../../../pages/studio/Editor.jsx')
  const header = src.slice(src.indexOf('{/* Top bar */}'), src.indexOf('</header>'))
  it('a la vista: volver, buscar, Atlas, corrector, enfoque y Detalles; el resto cuelga de «Más»', () => {
    const before = header.slice(0, header.indexOf('aria-label="Más opciones del escrito"'))
    for (const k of ['findCopy.open', 'Atlas de este libro', 'proofCopy.openLabel', 'toggleFocus', 'Detalles']) expect(before, k).toContain(k)
    for (const k of ['setAnthologyOpen', 'setVersionsOpen', 'setRefOpen', 'setPublishOpen', 'setLetterOpen']) expect(before, k).not.toContain(k)
    const more = header.slice(header.indexOf('aria-label="Más opciones del escrito"'))
    for (const k of ['setAnthologyOpen', 'setVersionsOpen', 'setRefOpen', 'setPublishOpen', 'setLetterOpen', 'prefs.sound']) expect(more, k).toContain(k)
    expect(header).toMatch(/aria-expanded=\{moreOpen\}/)
    expect(header).toMatch(/aria-haspopup="menu"/)
  })
  it('el panel «Detalles» ya no repite historial y referencia', () => {
    const panel = src.slice(src.indexOf('{/* Details panel */}'))
    expect(panel.slice(0, 2500)).not.toContain('setVersionsOpen(true)')
    expect(panel.slice(0, 2500)).not.toContain('setRefOpen(true)')
  })
})

describe('variables compartidas', () => {
  it('Atlas y cajón importan tokens.css, que define color y la escala 4·8·12·16·24', () => {
    const t = read('../../../components/atlas/tokens.css')
    for (const [k, v] of [['--sp-1', '4px'], ['--sp-2', '8px'], ['--sp-3', '12px'], ['--sp-4', '16px'], ['--sp-5', '24px']]) expect(t).toContain(`${k}: ${v}`)
    for (const f of ['atlas.css', 'drawer.css']) {
      const css = read(`../../../components/atlas/${f}`)
      expect(css).toContain("@import './tokens.css'")
      expect(css).not.toMatch(/^\s+--amber-soft:/m)
    }
  })
})
