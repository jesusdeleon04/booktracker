// @vitest-environment jsdom
// Bloque 3: the accept button says and does its consequence, a card added says what the text holds, dense graphs keep
// their labels apart, the footprint reads as a pulse, and a milestone can be placed by hand.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({
  atlasApi: {
    footprint: vi.fn(async () => ({
      chapters: [{ writingId: 1, title: 'Uno' }, { writingId: 2, title: 'Dos' }, { writingId: 3, title: 'Tres' }, { writingId: 4, title: 'Cuatro' }],
      entities: [{ id: 5, name: 'faro', kind: 'simbolo', origin: 'generated_unconfirmed', counts: [2, 0, 0, 1], total: 3 }],
    })),
    place: vi.fn(async () => ({})),
  },
}))

import { atlasApi } from '../api'
import { footprintSummary, visibleLabels } from '../geometry'
import { scanSummary } from '../scan'
import { FindingsTray } from '../../../components/atlas/Trays'
import Footprint from '../../../components/atlas/Footprint'
import TimelineEditor, { OrderControl } from '../../../components/atlas/TimelineEditor'

afterEach(cleanup)

describe('aceptar hace lo que dice', () => {
  it('el botón nombra la consecuencia y, en una relación, deja elegir el tipo', () => {
    const onAct = vi.fn()
    const f = { id: 1, code: 'posible_relacion', severity: 'sugerencia', method: 'estadistica', message: '¿Hay relación?', entityIds: [1, 2], evidence: [], status: 'nuevo', acceptLabel: 'Crear la relación', acceptEffect: 'Se crea la relación entre las dos fichas, confirmada por ti.' }
    const g = { ...f, id: 2, code: 'desaparece', acceptLabel: 'Dar por visto', acceptEffect: 'Sin consecuencia automática: el aviso sale de la bandeja.' }
    render(<FindingsTray findings={[f, g]} onAct={onAct} />)
    expect(screen.getByText(/Al pulsar «Crear la relación»: Se crea la relación/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Tipo de relación para posible relacion'), { target: { value: 'afecto' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear la relación' }))
    expect(onAct).toHaveBeenLastCalledWith(f, 'accept', { type: 'afecto' })
    fireEvent.click(screen.getByRole('button', { name: 'Dar por visto' }))
    expect(onAct).toHaveBeenLastCalledWith(g, 'accept', undefined)
  })
})

describe('una ficha nueva se busca en el texto', () => {
  it('dice cuántas veces, dónde, con quién y qué tipo parece, sin decidir por el autor', () => {
    const s = scanSummary('Brava', { mentions: 4, writings: 2, of: 3, links: [{ name: 'Tomás', sentences: 3 }], suggestion: { kind: 'lugar', confianza: 'alta' } })
    expect(s).toBe('«Brava» guardada. El texto ya la nombra 4 veces en 2 de 3 escritos (regla). Aparece en las mismas frases que «Tomás» (3): vínculo propuesto en Hallazgos, sin confirmar. Por su entorno parece lugar (confianza alta); muévela si lo es.')
    expect(scanSummary('idea', { mentions: 0, links: [] })).toBe('«idea» guardada. El texto aún no la nombra.')
  })
})

describe('grafo denso legible', () => {
  const nodes = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `Personaje ${i + 1}`, betweenness: i === 4 ? 0.9 : 0, degree: i % 5, mentions: 1 }))
  const pos = Object.fromEntries(nodes.map((n, i) => [n.id, { x: 300 + (i % 6) * 12, y: 200 + Math.floor(i / 6) * 6 }]))   // packed together
  it('no dibuja etiquetas que se pisan; el nodo elegido y el más central siempre la llevan', () => {
    const shown = visibleLabels(nodes, pos, { sel: 20 })
    expect(shown.size).toBeLessThan(nodes.length)
    expect(shown.has(20)).toBe(true)
    expect(visibleLabels(nodes, pos).has(5)).toBe(true)
  })
  it('al acercar caben más nombres', () => {
    expect(visibleLabels(nodes, pos, { zoom: 2.5 }).size).toBeGreaterThan(visibleLabels(nodes, pos, { zoom: 1 }).size)
  })
})

describe('huella por capítulo', () => {
  it('el pulso: nace, última, vueltas y mayor ausencia', () => {
    expect(footprintSummary([0, 2, 0, 0, 1, 1, 0, 3])).toEqual({ born: 2, last: 8, chapters: 4, returns: 2, longestGap: [3, 4] })
    expect(footprintSummary([0, 0]).born).toBeNull()
  })
  it('la vista dibuja una fila por ficha con su pulso', async () => {
    render(<Footprint bookId={3} />)
    expect(await screen.findByText(/nace en el 1 · última en el 4 · vuelve 1 vez · ausente del 2 al 3/)).toBeTruthy()
    expect(screen.getByTitle('faro · capítulo 4 «Cuatro»: 1 vez')).toBeTruthy()
  })
})

describe('colocar un hito', () => {
  const told = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }]
  it('en el relato o en la historia, respecto a otro hito o en una posición', () => {
    const onPlace = vi.fn()
    render(<OrderControl preset={3} told={told} name={(id) => told.find((x) => x.id === id).name} onPlace={onPlace} />)
    fireEvent.change(screen.getByLabelText('Dónde'), { target: { value: 'posicion' } })
    fireEvent.change(screen.getByLabelText('Posición'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Colocar' }))
    expect(onPlace).toHaveBeenLastCalledWith(3, { axis: 'relato', where: 'posicion', n: 2 })
    fireEvent.click(screen.getByRole('button', { name: 'Historia · orden del tiempo' }))
    fireEvent.change(screen.getByLabelText('Dónde'), { target: { value: 'antes' } })
    fireEvent.change(screen.getByLabelText('Respecto a qué hito'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Colocar' }))
    expect(onPlace).toHaveBeenLastCalledWith(3, { axis: 'historia', where: 'antes', ref: 2 })
  })
  it('el editor avisa de las marcas sin ancla y coloca con la API', () => {
    const tl = { narrative: told.map((m, i) => ({ ...m, position: i, origin: 'author_written' })), constraints: [],
      unanchored: [{ id: 3, name: 'C', match: 'Mientras tanto', reason: 'el hito anterior («B») está a 3 capítulos: la marca habla de otra escena' }] }
    render(<TimelineEditor bookId={3} timeline={tl} entities={[]} />)
    expect(screen.getByText(/«Mientras tanto» en «C»: el hito anterior/)).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Colocar' })[0])
    fireEvent.submit(screen.getByRole('form', { name: 'Colocar A' }))
    expect(atlasApi.place).toHaveBeenCalledWith(3, 1, { axis: 'relato', where: 'inicio' })
  })
  it('el número de la tarjeta se escribe y coloca el hito en esa posición del relato', () => {
    const tl = { narrative: told.map((m, i) => ({ ...m, position: i, origin: 'author_written' })), constraints: [] }
    render(<TimelineEditor bookId={3} timeline={tl} entities={[]} />)
    const box = screen.getByLabelText(/Número de hito de A/)
    fireEvent.change(box, { target: { value: '3' } })
    fireEvent.blur(box)
    expect(atlasApi.place).toHaveBeenCalledWith(3, 1, { axis: 'relato', where: 'posicion', n: 3 })
  })
})
