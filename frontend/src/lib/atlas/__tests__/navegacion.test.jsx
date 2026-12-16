// @vitest-environment jsdom
// Navegación y estilo unificados: menú lateral de carpetas del Atlas, barra del editor con menú «Más», variables compartidas.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
import Atlas from '../../../pages/studio/Atlas'
import { atlasApi } from '../api'
import { FOLDERS } from '../../../components/atlas/Rail'

const here = dirname(fileURLToPath(import.meta.url))
const read = (p) => readFileSync(resolve(here, p), 'utf8')
afterEach(cleanup)

describe('menú lateral de carpetas del Atlas', () => {
  const open = (path) => render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/estudio/libro/:bookId/atlas/:vista?" element={<Atlas />} /></Routes></MemoryRouter>)

  it('las 17 vistas cuelgan de las carpetas y ninguna ruta cambia', () => {
    const views = FOLDERS.flatMap((f) => f.items.map((i) => i[0]))
    expect([...new Set(views)].sort()).toEqual(['', 'ajustes', 'consultas', 'constelacion', 'continuidad', 'cronologia', 'familias', 'fichas', 'hallazgos', 'historial', 'huella', 'huerfanos', 'linaje', 'peso', 'porque', 'resonancias', 'tabla'].sort())
  })
  it('abre la carpeta de la vista activa, despliega otras y muestra el contador de hallazgos', { timeout: 15000 }, async () => {
    open('/estudio/libro/3/atlas/resonancias')
    const rail = await screen.findByRole('navigation', { name: 'Secciones del Atlas' }, { timeout: 8000 })
    expect(within(rail).getByRole('button', { name: 'Relaciones' }).getAttribute('aria-expanded')).toBe('true')
    const arcs = within(rail).getByRole('link', { name: 'Arcos de capítulos' })
    expect(arcs.getAttribute('aria-current')).toBe('page')
    expect(arcs.getAttribute('href')).toBe('/estudio/libro/3/atlas/resonancias')
    expect(within(rail).queryByRole('link', { name: 'Huella' })).toBeNull()
    fireEvent.click(within(rail).getByRole('button', { name: 'Lecturas' }))
    expect(within(rail).getByRole('link', { name: 'Huella' })).toBeTruthy()
    expect(await within(rail).findByRole('button', { name: /Revisión.*3/ })).toBeTruthy()
  })
  it('los filtros de los arcos viven en el cajón, funcionan desde él y el cajón se pliega', { timeout: 15000 }, async () => {
    open('/estudio/libro/3/atlas/resonancias')
    const drawer = await screen.findByRole('complementary', { name: 'Filtros y capas' }, { timeout: 8000 })
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Por distancia' }, { timeout: 8000 }))
    await waitFor(() => expect(atlasApi.resonances).toHaveBeenLastCalledWith('3', { color: 'distancia', kinds: '', origin: undefined }))
    for (const g of ['Color de los arcos', 'Qué fichas', 'Mostrar solo estas categorías']) {
      for (const el of screen.getAllByRole('group', { name: g })) expect(drawer.contains(el)).toBe(true)
    }
    expect(drawer.contains(screen.getByLabelText('Origen de cada dato'))).toBe(true)
    fireEvent.click(within(drawer).getByRole('button', { name: 'Filtros y capas' }))
    expect(within(drawer).queryByRole('button', { name: 'Por distancia' })).toBeNull()
  })
  it('las categorías de fichas están en el cajón y la carpeta sigue a la categoría', async () => {
    open('/estudio/libro/3/atlas/fichas?cat=lugares')
    const rail = await screen.findByRole('navigation', { name: 'Secciones del Atlas' })
    expect(within(rail).getByRole('link', { name: 'Lugares' }).getAttribute('aria-current')).toBe('page')
    const drawer = screen.getByRole('complementary', { name: 'Filtros y capas' })
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Símbolos' }))
    expect(within(rail).getByRole('link', { name: 'Símbolos' }).getAttribute('aria-current')).toBe('page')
  })
  it('la portada no lleva cajón de filtros ni menú lateral; las otras vistas se abren desde ella', async () => {
    open('/estudio/libro/3/atlas')
    const more = await screen.findByRole('navigation', { name: 'Más vistas del Atlas' })
    expect(within(more).getByRole('link', { name: 'Historial' }).getAttribute('href')).toBe('/estudio/libro/3/atlas/historial')
    expect(screen.queryByRole('navigation', { name: 'Secciones del Atlas' })).toBeNull()
    expect(screen.queryByRole('complementary', { name: 'Filtros y capas' })).toBeNull()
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
