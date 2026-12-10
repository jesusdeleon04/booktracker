// @vitest-environment jsdom
// Familias semánticas (motor local): the author's families, what the engine found with its type and exact quote, the same
// words in Huella, Resonancias and Consultas, saving only through the book's menus, and no Gemini anywhere.
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({
  // no gemini method on purpose: a family that reached for one would throw
  atlasApi: { config: vi.fn(), families: vi.fn(), putConfig: vi.fn(), suggestFamily: vi.fn(), updateEntity: vi.fn(), footprint: vi.fn() },
}))

import { atlasApi } from '../api'
import { parseTerms, familyBody, familyForm, keep, termsByType, wordLine, typeLabel } from '../families'
import Families from '../../../components/atlas/Families'
import { FamilyRows } from '../../../components/atlas/Footprint'
import { QueryBuilder } from '../../../components/atlas/Analysis'
import { ResonancePanel } from '../../../components/atlas/Drawings'
import { EvidenceList } from '../../../components/atlas/Basis'

afterEach(cleanup)
const here = dirname(fileURLToPath(import.meta.url))
const CARDS = [{ id: 1, name: 'El duelo', kind: 'tema' }, { id: 2, name: 'Mara', kind: 'personaje' }]
const FAM = { key: 'luto', label: 'Luto', canonical: 'luto', variants: [], field: ['duelo', 'lágrimas'], exclude: [], entities: [1], groups: [], note: '' }
const Q = (cita, chapter = 1) => ({ cita, chapter, writingId: 11, start: 4, end: 8, citaStart: 0, citaEnd: cita.length })
const RES = {
  ...FAM, origin: 'generated_unconfirmed', method: 'regla', places: 5, paragraphs: 3, writings: 2, counts: [3, 0, 2], proposes: true, lone: 1, cardIds: [1],
  terms: [
    { termino_texto: 'luto', tipo_coincidencia: 'exacta', declarada: true, count: 2, quotes: [Q('Mara llevaba el luto desde el invierno.')] },
    { termino_texto: 'lluviosa', tipo_coincidencia: 'variante_morfologica', declarada: false, count: 1, quotes: [Q('Una tarde lluviosa.', 3)] },
    { termino_texto: 'duelo', tipo_coincidencia: 'campo_semantico', declarada: true, count: 2, quotes: [Q('El duelo duraba y las lágrimas caían.')] },
  ],
  ignored: [{ term: 'de', reason: 'demasiado corto' }], discarded: [{ term: 'pan', reason: 'conector: aparece en el 40 % de los párrafos' }], hits: [],
}
const DATA = { families: [RES], rule: 'tus familias contra el texto por reglas…', thresholds: { minFieldTerms: 2 }, chapters: [] }

beforeEach(() => {
  vi.clearAllMocks()
  atlasApi.config.mockResolvedValue({ relationTypes: [], stages: [], relationTags: {}, groups: [{ key: 'pena', label: 'Pena', type: 'fichas', members: [1], hidden: false }], families: [FAM] })
  atlasApi.families.mockResolvedValue(DATA)
  atlasApi.putConfig.mockResolvedValue({})
  atlasApi.suggestFamily.mockResolvedValue({
    draft: { canonical: 'luto', label: 'luto', variants: [], field: ['velorio'], exclude: [], entities: [1], groups: [], note: '' },
    evidence: [{ termino_texto: 'velorio', tipo_coincidencia: 'campo_semantico', paragraphs: 4, lift: 5, cita: 'El velorio fue largo.', writingId: 11, chapter: 1, start: 0, end: 20 }],
    origin: 'generated_unconfirmed', method: 'estadistica', rule: 'campo: palabras que están en 2 o más de los párrafos…', saved: false,
  })
})

const open = () => render(<MemoryRouter><Families bookId={3} cards={CARDS} /></MemoryRouter>)

describe('ayudas de las familias', () => {
  it('las listas de términos se limpian y el cuerpo guardado es solo lo del autor', () => {
    expect(parseTerms('duelo, Lágrimas; duelo\n velorio ')).toEqual(['duelo', 'Lágrimas', 'velorio'])
    expect(parseTerms('Duelo, duelo, DUELO')).toEqual(['Duelo'])
    const body = familyBody({ ...familyForm(FAM), field: 'duelo, llanto', entities: ['1'] })
    expect(body).toEqual({ key: 'luto', label: 'Luto', canonical: 'luto', variants: [], field: ['duelo', 'llanto'], exclude: [], entities: [1], groups: [], note: '' })
    expect(Object.keys(keep(RES))).not.toContain('hits')                   // guardar una familia no manda lo que calculó el motor
    expect(keep(RES).places).toBeUndefined()
  })
  it('los tipos de coincidencia se agrupan en el orden de la regla y cada palabra dice su tipo', () => {
    expect(termsByType(RES.terms).map((g) => g.type)).toEqual(['exacta', 'variante_morfologica', 'campo_semantico'])
    expect(typeLabel('campo_semantico')).toBe('campo semántico')
    expect(wordLine({ termino_texto: 'duelo', tipo_coincidencia: 'campo_semantico', familia: 'Luto' })).toBe('«duelo» · campo semántico · familia «Luto»')
  })
})

describe('pestaña Familias', () => {
  it('muestra cada palabra con su tipo, su cita literal y que es generado sin confirmar', async () => {
    open()
    expect(await screen.findByText(/Generado · sin confirmar/)).toBeTruthy()
    for (const t of ['exacta', 'variante morfológica', 'campo semántico']) expect(screen.getByText(t)).toBeTruthy()
    expect(screen.getByText(/«lluviosa» · 1 vez · por la raíz/)).toBeTruthy()  // found by the stem, not declared
    expect(screen.getByText(/5 lugares en 2 capítulos \(3 párrafos\)/)).toBeTruthy()
    expect(screen.getByText(/de las fichas «El duelo»/)).toBeTruthy()
    expect(screen.getByText(/1 término de campo suelto no cuenta/)).toBeTruthy()
    expect(screen.getByText(/«de» \(demasiado corto\)/)).toBeTruthy()
    expect(screen.getByText(/«pan» \(conector: aparece en el 40 % de los párrafos\)/)).toBeTruthy()
    expect(screen.getByText(/«Mara llevaba el luto desde el invierno\.»/)).toBeTruthy()
    const link = screen.getAllByRole('link', { name: 'ir al pasaje' })[0]
    expect(link.getAttribute('href')).toBe('/estudio/libro/3/escrito/11?cita=4-8')
  })
  it('guardar una familia nueva conserva las demás y solo toca los menús del libro', async () => {
    open()
    await screen.findByText('Luto')
    fireEvent.click(screen.getByRole('button', { name: 'Nueva familia' }))
    const form = screen.getByRole('form', { name: 'Familia semántica' })
    fireEvent.change(within(form).getByLabelText('Término canónico'), { target: { value: 'lluvia' } })
    fireEvent.change(within(form).getByLabelText('Campo semántico'), { target: { value: 'charco, barro' } })
    fireEvent.click(within(form).getByLabelText('Mara'))
    fireEvent.click(within(form).getByRole('button', { name: 'Guardar familia' }))
    await waitFor(() => expect(atlasApi.putConfig).toHaveBeenCalled())
    const [book, body] = atlasApi.putConfig.mock.calls[0]
    expect(book).toBe(3)
    expect(body.families).toHaveLength(2)
    expect(body.families[0]).toEqual(keep(FAM))
    expect(body.families[1]).toMatchObject({ canonical: 'lluvia', field: ['charco', 'barro'], entities: [2] })
    expect(atlasApi.updateEntity).not.toHaveBeenCalled()                   // la ficha asociada no se toca
  })
  it('el borrador desde una ficha se ve como borrador sin confirmar y no se guarda hasta que la autora lo guarda', async () => {
    open()
    await screen.findByText('Luto')
    fireEvent.change(screen.getByLabelText('Ficha para el borrador'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sugerir borrador' }))
    const form = await screen.findByRole('form', { name: 'Familia semántica' })
    expect(atlasApi.suggestFamily).toHaveBeenCalledWith(3, 1)
    expect(within(form).getByText(/Borrador · sin confirmar/)).toBeTruthy()
    expect(within(form).getByText('El velorio fue largo.')).toBeTruthy()
    expect(within(form).getByLabelText('Campo semántico').value).toBe('velorio')
    expect(atlasApi.putConfig).not.toHaveBeenCalled()
    fireEvent.click(within(form).getByRole('button', { name: 'Cancelar' }))
    expect(atlasApi.putConfig).not.toHaveBeenCalled()
  })
  it('borrar una familia manda las demás y avisa que se puede deshacer', async () => {
    open()
    await screen.findByText('Luto')
    fireEvent.click(screen.getByRole('button', { name: 'Borrar' }))
    await waitFor(() => expect(atlasApi.putConfig).toHaveBeenCalledWith(3, { families: [] }))
    expect(await screen.findByText(/Puedes deshacerlo en Historial/)).toBeTruthy()
  })
})

describe('las familias en las otras vistas', () => {
  it('Huella: una fila por familia con sus capítulos, sus palabras con tipo y una cita', () => {
    const data = { families: [{ key: 'luto', label: 'Luto', counts: [3, 0, 2], total: 5, cards: [{ id: 1, name: 'El duelo' }],
      terms: [{ termino_texto: 'luto', tipo_coincidencia: 'exacta', count: 2 }, { termino_texto: 'duelo', tipo_coincidencia: 'campo_semantico', count: 2 }],
      quotes: [Q('Mara llevaba el luto desde el invierno.')] }] }
    render(<FamilyRows data={data} chapters={[{ writingId: 1, title: 'Uno' }, { writingId: 2, title: 'Dos' }, { writingId: 3, title: 'Tres' }]} />)
    const t = screen.getByRole('table').textContent
    expect(t).toContain('Luto') && expect(t).toContain('«duelo» (campo semántico, 2)') && expect(t).toContain('Mara llevaba el luto desde el invierno.')
    expect(screen.getByTitle(/Luto · capítulo 3 «Tres»: 2 lugares/)).toBeTruthy()
    expect(screen.getByText(/generado · sin confirmar/)).toBeTruthy()
  })
  it('Huella sin familias no pinta nada', () => {
    const { container } = render(<FamilyRows data={{ families: [] }} chapters={[]} />)
    expect(container.innerHTML).toBe('')
  })
  it('Resonancias: el arco de una familia dice sus palabras y cita los dos extremos', () => {
    const arc = { kind: 'familia', entity: null, familyKey: 'luto', name: 'Luto', from: 0, to: 2, chapters: 2, words: 120, intensity: 2, method: 'regla',
      terms: [{ termino_texto: 'luto', tipo_coincidencia: 'exacta', count: 2 }],
      fromQuote: { cita: 'Mara llevaba el luto desde el invierno.', termino_texto: 'luto', tipo_coincidencia: 'exacta' },
      toQuote: { cita: 'Los lutos se acumulaban en la mesa.', termino_texto: 'lutos', tipo_coincidencia: 'exacta' } }
    render(<ResonancePanel data={{ chapters: [{ title: 'Uno' }, { title: 'Dos' }, { title: 'Tres' }], arcs: [arc] }} pick={{ arc }} detail={null} onClose={() => {}} />)
    const panel = screen.getByLabelText('Arco de la familia Luto')
    expect(panel.textContent).toContain('Generado · sin confirmar')
    expect(panel.textContent).toContain('«luto» (exacta, 2)')
    expect(panel.textContent).toContain('«Los lutos se acumulaban en la mesa.»')
    expect(panel.textContent).toContain('«lutos» · exacta')
  })
  it('Hallazgos: la evidencia de una familia nombra la palabra, su tipo y la familia', () => {
    render(<EvidenceList evidence={[{ kind: 'texto', quote: 'El duelo duraba.', termino_texto: 'duelo', tipo_coincidencia: 'campo_semantico', familia: 'Luto' }]} />)
    expect(screen.getByText(/«duelo» · campo semántico · familia «Luto»/)).toBeTruthy()
  })
  it('Consultas: la familia es un operando más, junto a los grupos y las fichas', async () => {
    render(<MemoryRouter><QueryBuilder bookId={3} cards={CARDS} /></MemoryRouter>)
    await waitFor(() => expect(atlasApi.config).toHaveBeenCalled())
    const a = await screen.findByLabelText('Ficha A')
    await waitFor(() => expect(within(a).queryByRole('option', { name: 'familia · Luto' })).toBeTruthy())
    expect(within(a).getByRole('option', { name: 'grupo · Pena' })).toBeTruthy()
  })
})

describe('sin Gemini y sin red', () => {
  it('ni la pestaña ni los ayudantes de familias mencionan Gemini ni piden nada fuera', () => {
    for (const f of ['../families.js', '../../../components/atlas/Families.jsx']) {
      const src = readFileSync(resolve(here, f), 'utf8')
      expect(src).not.toMatch(/gemini|fetch\(|XMLHttpRequest|https?:\/\//i)
    }
  })
  it('abrir la pestaña, editar y sugerir solo usan el API del propio Atlas', async () => {
    open()
    await screen.findByText('Luto')
    expect(Object.keys(atlasApi).sort()).toEqual(['config', 'families', 'footprint', 'putConfig', 'suggestFamily', 'updateEntity'])
    expect(atlasApi.families).toHaveBeenCalledTimes(1)
  })
})
