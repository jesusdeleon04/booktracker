// @vitest-environment jsdom
// Bloque C: Linaje (tree, list on a phone, inverse read from the other side, derived with its chain), «¿Por qué?»
// (explicit and inferred kept apart, each step with its quote), the chronology's origins, and the three kinds of basis
// (C10) in the findings tray.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
const TREE = {
  people: [{ id: 1, name: 'Aedo', generation: 0 }, { id: 2, name: 'Lena', generation: 1 }, { id: 3, name: 'Ruth', generation: 0 }],
  generations: [[1, 3], [2]],
  edges: [
    { id: 10, key: 'progenitor', label: 'progenitor/a de', inverseLabel: 'hijo/a de', role: 'progenitor', a: 1, b: 2, origin: 'generated_unconfirmed', originLabel: 'Generado · sin confirmar',
      quotes: [{ kind: 'texto', quote: 'Lena, hija de Aedo, cruzó el río.' }] },
    { id: 11, key: 'pareja_casados', label: 'casado/a con', inverseLabel: 'casado/a con', role: 'pareja', a: 1, b: 3, origin: 'author_written', originLabel: 'Escrito por ti', quotes: [] },
  ],
  types: [{ key: 'progenitor', label: 'progenitor/a de', base: 'parentesco' }, { key: 'hermano', label: 'hermano/a de', base: 'parentesco' },
    { key: 'pareja_casados', label: 'casado/a con', base: 'parentesco' }],
  note: 'Las generaciones salen del camino más largo.',
}
const WHY = {
  entity: { id: 9, name: 'Tomás', kind: 'personaje' },
  nodes: [{ id: 1, name: 'Aedo' }, { id: 2, name: 'Lena' }, { id: 9, name: 'Tomás' }],
  edges: [
    { id: 20, a: 1, b: 2, type: 'consecuencia', connector: 'Por eso (entre frases seguidas)', distance: 1, basis: 'texto', confidence: 0.55, quotes: [{ quote: 'Aedo perdió el tren. Por eso Lena llegó tarde.' }], rule: 'una frase que empieza con un conector' },
    { id: 21, a: 2, b: 9, type: 'causa', connector: 'porque', distance: 0, basis: 'tuya', confidence: 1, quotes: [] },
  ],
  causes: [{ level: 1, edge: 21 }, { level: 2, edge: 20 }], consequences: [], roots: [1], sinks: [], longest: [20, 21],
  inferred: [{ node: 1, name: 'Aedo', direction: 'causa', steps: 2, chain: [20, 21], confidence: 0.55, kind: 'inferida' }],
  rules: { inferida: 'una cadena de enlaces explícitos' },
}
vi.mock('../api', () => ({
  atlasApi: {
    config: vi.fn(async () => ({ groups: [], relationTypes: [], relationTags: {} })),
    kin: vi.fn(async () => TREE),
    kinDerived: vi.fn(async () => ({ derived: [{ relation: 'nieto/a de', of: 7, ofName: 'Elías', basis: 'decision', chain: [{ desc: '«Aedo» progenitor/a de «Lena»', origin: 'author_written' }, { desc: '«Elías» progenitor/a de «Aedo»', origin: 'author_written' }] }], stored: false })),
    kinCreate: vi.fn(async () => ({ id: 12 })),
    kinType: vi.fn(async () => ({})),
    act: vi.fn(async () => ({})),
    deleteRelation: vi.fn(async () => ({})),
    why: vi.fn(async () => WHY),
    whyLoop: vi.fn(async () => ({})),
    corpus: vi.fn(async () => ({ methods: { parentesco: { label: 'la lectura de parentescos', tp: 9, fp: 0, fn: 2, precision: 1, recall: 0.818 } } })),
  },
}))

import { atlasApi } from '../api'
import Lineage from '../../../components/atlas/Lineage'
import Why from '../../../components/atlas/Why'
import { FindingsTray } from '../../../components/atlas/Trays'
import TimelineEditor from '../../../components/atlas/TimelineEditor'

afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())
const CARDS = [{ id: 1, name: 'Aedo', kind: 'personaje' }, { id: 2, name: 'Lena', kind: 'personaje' }, { id: 3, name: 'Ruth', kind: 'personaje' }, { id: 9, name: 'Tomás', kind: 'personaje' }]

describe('Linaje', () => {
  it('árbol por generaciones, inversa leída desde el otro lado, base de cada vínculo y derivados con su cadena', async () => {
    render(<MemoryRouter><Lineage bookId={3} cards={CARDS} /></MemoryRouter>)
    const tree = await screen.findByRole('list', { name: 'Árbol por generaciones' })
    expect(within(tree).getByRole('listitem', { name: 'Generación 1' }).textContent).toMatch(/Aedo.*Ruth/)
    expect(within(tree).getByRole('listitem', { name: 'Generación 2' }).textContent).toContain('Lena')
    expect(screen.getByText('«Aedo» progenitor/a de «Lena»')).toBeTruthy()
    expect(screen.getByText('(y «Lena» hijo/a de «Aedo»)')).toBeTruthy()
    expect(await screen.findByText(/acertó 9 de 9 propuestas \(precisión 100 %\) y encontró 9 de 11 casos/)).toBeTruthy()
    fireEvent.click(within(tree).getByRole('button', { name: /^Lena/ }))
    const sheet = await screen.findByRole('article', { name: 'Parentescos de Lena' })
    expect(within(sheet).getByText('hijo/a de «Aedo»')).toBeTruthy()
    expect(within(sheet).getByText('Lena, hija de Aedo, cruzó el río.')).toBeTruthy()
    expect(await within(sheet).findByText('nieto/a de «Elías»')).toBeTruthy()
    expect(within(sheet).getByText(/porque «Aedo» progenitor\/a de «Lena» y «Elías» progenitor\/a de «Aedo»/)).toBeTruthy()
  })
  it('aceptar una propuesta, cambiar el tipo y crear un parentesco a mano', async () => {
    render(<MemoryRouter><Lineage bookId={3} cards={CARDS} /></MemoryRouter>)
    await screen.findByText('«Aedo» progenitor/a de «Lena»')
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }))
    await waitFor(() => expect(atlasApi.act).toHaveBeenCalledWith(3, 'relations', 10, 'accept'))
    fireEvent.change(screen.getByLabelText('Tipo de parentesco de Aedo y Lena'), { target: { value: 'hermano' } })
    await waitFor(() => expect(atlasApi.kinType).toHaveBeenCalledWith(3, 10, 'hermano'))
    const form = screen.getByRole('form', { name: 'Nuevo parentesco' })
    fireEvent.change(within(form).getByLabelText('De quién'), { target: { value: '9' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Añadir parentesco' }))
    await waitFor(() => expect(atlasApi.kinCreate).toHaveBeenCalledWith(3, { sourceId: 1, key: 'progenitor', targetId: 9, note: '' }))
  })
  it('en el móvil, la misma información en lista', async () => {
    render(<MemoryRouter><Lineage bookId={3} cards={CARDS} phone /></MemoryRouter>)
    const list = await screen.findByRole('list', { name: 'Linaje en lista' })
    expect(list.textContent).toContain('hijo/a de «Aedo»')
    expect(screen.queryByRole('list', { name: 'Árbol por generaciones' })).toBeNull()
  })
})

describe('¿Por qué?', () => {
  it('causas hacia atrás con su cita, explícito frente a inferido, y marcar un bucle', async () => {
    render(<MemoryRouter><Why bookId={3} cards={CARDS} /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Ficha o hecho'), { target: { value: '9' } })
    expect(await screen.findByText('Aedo perdió el tren. Por eso Lena llegó tarde.')).toBeTruthy()
    expect(screen.getAllByText(/explícita · confianza/).map((x) => x.textContent)).toEqual(['explícita · confianza 100 %', 'explícita · confianza 55 %'])
    expect(screen.getByText('inferida · 2 pasos · confianza 55 %')).toBeTruthy()
    expect(screen.getByText(/Camino más largo por aquí: «Aedo» → «Lena» → «Tomás»/)).toBeTruthy()
    expect(screen.getByText(/Raíces \(nada las causa\): «Aedo»/)).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Elegir Aedo → Lena para un bucle'))
    fireEvent.change(screen.getByLabelText(/Bucle a propósito/), { target: { value: 'la espiral' } })
    fireEvent.click(screen.getByRole('button', { name: 'Marcar los elegidos' }))
    await waitFor(() => expect(atlasApi.whyLoop).toHaveBeenCalledWith(3, [20], 'la espiral'))
  })
})

describe('C10 · tres bases distintas', () => {
  it('la bandeja separa la cita, las premisas (tuyas o propuestas) y la regla con su confianza', () => {
    const f = { id: 1, code: 'ciclo_genealogico', severity: 'error', method: 'regla', message: 'Alguien acaba siendo su propio antepasado.', entityIds: [1], status: 'nuevo',
      evidence: [{ kind: 'texto', quote: 'Lena, hija de Aedo.' }, { kind: 'premisa', desc: '«Aedo» progenitor/a de «Lena»', origin: 'author_written' },
        { kind: 'premisa', desc: '«Lena» progenitor/a de «Aedo»', origin: 'generated_unconfirmed' }, { kind: 'regla', rule: 'un ciclo en el grafo progenitor → hijo', confidence: 0.6 }] }
    render(<FindingsTray findings={[f]} />)
    const list = screen.getByRole('list', { name: 'En qué se basa' })
    const rows = within(list).getAllByRole('listitem').map((li) => li.textContent)
    expect(rows).toEqual(['Dato del texto Lena, hija de Aedo.', 'Decisión tuya «Aedo» progenitor/a de «Lena»',
      'Regla · inferencia «Lena» progenitor/a de «Aedo» · propuesta sin confirmar', 'Regla · inferencia un ciclo en el grafo progenitor → hijo · confianza 60 %'])
    expect(screen.getByRole('button', { name: 'Posponer' })).toBeTruthy()
    expect(screen.getByText(/se puede deshacer allí/)).toBeTruthy()
  })
  it('la cronología dice el origen de cada restricción, avisa de las disyunciones y por qué un hito no tiene ancla', () => {
    const t = {
      narrative: [{ id: 1, name: 'Nacimiento de Aedo', origin: 'author_written', marks: {} }, { id: 2, name: 'Uno · Tenía doce años', origin: 'generated_unconfirmed', marks: { age: 12, season: 'invierno' }, duration: [985, 1205] }],
      constraints: [
        { id: 'dk5', a: 1, b: 2, rel: 'antes', source: 'derivada', origen: 'por parentesco', basis: 'regla', desc: 'por parentesco: «Aedo» es progenitor/a de «Lena», así que nace antes', quote: 'Lena, hija de Aedo.' },
        { id: 'o3', orderId: 3, a: 1, b: 2, rel: 'antes', source: 'motor', origin: 'generated_unconfirmed', method: 'regla', origen: 'por marca del texto', basis: 'regla', quote: 'Al día siguiente.' },
      ],
      disjunctions: [{ id: 2, name: 'Cuatro · Antes o después', quote: 'Nadie sabía si antes o después llegó el barco.' }],
      unanchored: [{ id: 2, name: 'Dos · Al día siguiente', match: 'Al día siguiente', reason: 'no hay ningún hito antes en el relato', fix: 'Lo colocaría un hito anterior.' }],
    }
    render(<TimelineEditor bookId={3} timeline={t} entities={[]} />)
    expect(screen.getByText('por parentesco')).toBeTruthy()
    expect(screen.getByText('por marca del texto')).toBeTruthy()
    expect(screen.getByText('derivada: no se guarda ni se fija sola')).toBeTruthy()
    expect(screen.getByText('edad 12 años')).toBeTruthy()
    expect(screen.getByText('dura 985–1205 días')).toBeTruthy()
    expect(screen.getByRole('status', { name: 'Disyunciones' }).textContent).toContain('Nadie sabía si antes o después llegó el barco.')
    expect(screen.getByText(/no hay ningún hito antes en el relato\. Lo colocaría un hito anterior\./)).toBeTruthy()
  })
})
