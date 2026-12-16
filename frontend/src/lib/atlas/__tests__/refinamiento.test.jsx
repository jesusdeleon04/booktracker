// @vitest-environment jsdom
// Refinamiento: (1) the one card selector shows first the kinds its place asks for, with «Mostrar todas» and a search;
// (2) each kind its own fields, a symbol created with its name alone and its suggested reading kept apart; (3) one
// control orders milestones in the telling and in the story.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({
  atlasApi: {
    createEntity: vi.fn(async (_b, body) => ({ id: 70, ...body })),
    addEvidence: vi.fn(async () => ({})),
    addAlias: vi.fn(async () => ({})),
    place: vi.fn(async () => ({})),
    createOrder: vi.fn(async () => ({})),
    updateOrder: vi.fn(async () => ({})),
    corpus: vi.fn(async () => null),
  },
}))

import { atlasApi } from '../api'
import { CodeStrip } from '../../../components/atlas/AtlasDrawer'
import CardSelect from '../../../components/atlas/CardSelect'
import KindFields from '../../../components/atlas/KindFields'
import TimelineEditor from '../../../components/atlas/TimelineEditor'
import { contextKinds, kindPayload } from '../kinds'

const here = dirname(fileURLToPath(import.meta.url))
afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())
const CARDS = [{ id: 1, name: 'Fia', kind: 'personaje' }, { id: 2, name: 'faro', kind: 'simbolo' }, { id: 3, name: 'anillo', kind: 'simbolo' },
  { id: 4, name: 'Lisboa', kind: 'lugar' }, { id: 5, name: 'la espera', kind: 'tema' }]
const options = (el) => [...el.querySelectorAll('option')].map((o) => o.textContent).slice(1)

describe('1 · filtro por tipo en los selectores de ficha', () => {
  it('con «Símbolo» activo en la tira, el selector muestra solo símbolos; «Mostrar todas» y el buscador abren el resto', () => {
    render(<CodeStrip book={3} writingId={9} selection={{ start: 0, end: 4, text: 'faro' }} cards={CARDS} code="simbolo" onCode={() => {}} />)
    const sel = screen.getByLabelText('Ficha')
    expect(options(sel)).toEqual(['faro', 'anillo'])
    expect(screen.getByText('solo símbolo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todas (3 más)' }))
    expect(options(sel)).toEqual(['Fia · Personaje', 'faro · Símbolo', 'anillo · Símbolo', 'Lisboa · Lugar', 'la espera · Tema'])
    fireEvent.click(screen.getByRole('button', { name: /Abrir la lista/ }))
    fireEvent.change(screen.getByLabelText('Buscar en Ficha'), { target: { value: 'lis' } })
    const found = () => screen.getAllByRole('option').filter((o) => o.tagName === 'BUTTON').map((o) => o.textContent)
    expect(found()).toEqual(['Lisboa'])
    fireEvent.click(screen.getByRole('option', { name: 'Lisboa' }))
    expect(sel.value).toBe('4')
    expect(screen.queryByRole('listbox')).toBeNull()
  })
  it('cada lugar del Atlas pide sus tipos: linaje solo personajes, fusionar el tipo de la ficha, relaciones todos', () => {
    expect(contextKinds('linaje')).toEqual(['personaje'])
    expect(contextKinds('fusionar', { kind: 'lugar' })).toEqual(['lugar'])
    expect(contextKinds('codigo:nota')).toEqual(['nota', 'idea', 'sin_asignar'])
    expect(contextKinds('codigo:cita')).toBeNull()
    expect(contextKinds('relaciones')).toBeNull()
    render(<CardSelect cards={CARDS} kinds={contextKinds('fusionar', { kind: 'simbolo' })} exclude={[2]} value="" label="Unir" />)
    expect(options(screen.getByLabelText('Unir'))).toEqual(['anillo'])
  })
  it('ningún selector de ficha del Atlas se queda fuera del componente único', () => {
    for (const f of ['AtlasDrawer', 'Editing', 'Cards', 'Lineage', 'Why', 'Continuity', 'Analysis']) {
      const src = readFileSync(resolve(here, `../../../components/atlas/${f}.jsx`), 'utf8')
      expect(src, f).toMatch(/<CardSelect /)
      expect(src, f).not.toMatch(/cards\.(filter\([^)]*\)\.)?map\(\(c\) => <option key=\{c\.id\}/)
    }
  })
})

describe('2 · cada tipo con sus campos', () => {
  it('un símbolo se crea con su nombre y su significado, y también sin cita', async () => {
    render(<CodeStrip book={3} writingId={9} selection={{ start: 0, end: 4, text: 'faro' }} cards={CARDS} code="simbolo" onCode={() => {}} onDone={() => {}} />)
    fireEvent.change(screen.getByLabelText('Qué significa'), { target: { value: 'la espera' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear sin cita' }))
    await waitFor(() => expect(atlasApi.createEntity).toHaveBeenCalledWith(3, { name: 'faro', kind: 'simbolo', attrs: { significado: 'la espera' } }))
    expect(atlasApi.addEvidence).not.toHaveBeenCalled()
  })
  it('un personaje pide su rol, un lugar su descripción y dónde está, un hito su fecha', () => {
    const { unmount } = render(<CodeStrip book={3} writingId={9} selection={{ start: 0, end: 4, text: 'Nilo' }} cards={CARDS} code="personaje" onCode={() => {}} />)
    expect(screen.getByLabelText('Rol en la historia')).toBeTruthy()
    expect(screen.queryByLabelText('Qué significa')).toBeNull()
    unmount()
    render(<KindFields entity={{ id: 9, name: 'El puerto', kind: 'lugar', attrs: {} }} cards={CARDS} />)
    expect(screen.getByLabelText('Descripción')).toBeTruthy()
    expect(options(screen.getByLabelText('Está dentro de'))).toEqual(['Lisboa'])
    expect(kindPayload('hito', { fecha: '1931', relato: '2' })).toEqual({ attrs: { fecha: '1931', relato: 2 } })
    expect(kindPayload('nota', { notes: 'Apunte' })).toEqual({ notes: 'Apunte' })
  })
  it('la lectura sugerida va aparte, marcada como regla, con sus citas; el significado tuyo se guarda como tuyo', () => {
    const onSave = vi.fn()
    const faro = { id: 2, name: 'faro', kind: 'simbolo', attrs: { significadoSugerido: { texto: 'Lectura por plantilla: su función podría estar ligada a «Lena».',
      origin: 'generated_unconfirmed', confidence: 0.6, citas: ['Lena miró el faro apagado.'] } } }
    render(<KindFields entity={faro} cards={CARDS} onSave={onSave} />)
    const sug = screen.getByLabelText('Lectura sugerida')
    expect(within(sug).getByText('Regla · inferencia')).toBeTruthy()
    expect(within(sug).getByText('Dato del texto')).toBeTruthy()
    expect(within(sug).getByText(/confianza 60 %/)).toBeTruthy()
    const mine = screen.getByLabelText('Qué significa')
    expect(mine.value).toBe('')
    fireEvent.change(mine, { target: { value: 'La espera de Lena.' } })
    fireEvent.blur(mine)
    expect(onSave).toHaveBeenCalledWith({ attrs: { ...faro.attrs, significado: 'La espera de Lena.' } })
  })
})

describe('3 · un solo control de orden', () => {
  const TL = { narrative: [{ id: 1, name: 'A', origin: 'author_written', position: 0 }, { id: 2, name: 'B', origin: 'author_written', position: 1 }],
    constraints: [{ id: 'o5', orderId: 5, a: 1, b: 2, rel: 'antes', min_gap: 3, max_gap: null, source: 'autor', origin: 'author_written', basis: 'tuya', state: 'activa' }] }
  it('Relato | Historia en el mismo control; sin el formulario aparte de órdenes', async () => {
    render(<MemoryRouter><TimelineEditor bookId={3} timeline={TL} entities={[]} /></MemoryRouter>)
    expect(screen.getAllByRole('form').map((f) => f.getAttribute('aria-label')).filter((x) => /orden|Colocar/.test(x))).toEqual(['Colocar A'])
    expect(screen.queryByRole('form', { name: 'Nuevo orden' })).toBeNull()
    expect(screen.queryByLabelText('Cambiar la relación')).toBeNull()
    const ctl = screen.getByRole('form', { name: 'Colocar A' })
    fireEvent.change(within(ctl).getByLabelText('Dónde'), { target: { value: 'final' } })
    fireEvent.click(within(ctl).getByRole('button', { name: 'Colocar' }))
    await waitFor(() => expect(atlasApi.place).toHaveBeenCalledWith(3, 1, { axis: 'relato', where: 'final' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Historia · orden del tiempo' }))
    expect(options(within(screen.getByRole('form', { name: 'Colocar A' })).getByLabelText('Dónde'))).toContain('a la vez que…')
    fireEvent.click(screen.getAllByRole('button', { name: 'Colocar' })[2])  // the «Colocar» of milestone B (after the control's own) presets the control
    expect(screen.getByRole('form', { name: 'Colocar B' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Editar el orden «A» – «B»' }))
    const edit = screen.getByRole('form', { name: 'Editar orden de A' })
    expect(within(edit).getByLabelText('Días, mínimo').value).toBe('3')
  })
  it('a 375 px el control cabe: sus campos se envuelven', () => {
    const css = readFileSync(resolve(here, '../../../components/atlas/atlas.css'), 'utf8')
    expect(css).toMatch(/\.atlas-order-control \{[^}]*flex-wrap: wrap/)
  })
})
