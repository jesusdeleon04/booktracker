// @vitest-environment jsdom
// Bloque 5: an arc says what joins its two ends, the graph says what it left out, and the chronology reloads by itself
// when a reading finishes.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
const server = { milestones: ['Uno · Al día siguiente'] }
vi.mock('../../api', () => ({
  api: {
    get: vi.fn(async (url) => {
      if (url.endsWith('/timeline')) {
        return { narrative: server.milestones.map((n, i) => ({ id: i + 1, name: n, position: i, origin: 'generated_unconfirmed' })),
          story: { layers: [server.milestones.map((_n, i) => i + 1)], layer: {}, lane: {}, hasse: [], same: [] }, constraints: [], contradictions: [], loops: [], unanchored: [] }
      }
      return {}
    }),
    post: vi.fn(async () => ({})), patch: vi.fn(async () => ({})), del: vi.fn(async () => ({})),
  },
}))

import { bump } from '../revision'
import { Constellation, ResonancePanel } from '../../../components/atlas/Drawings'
import Views from '../../../components/atlas/Views'

afterEach(cleanup)

const RES = { chapters: [{ title: 'Uno' }, { title: 'Dos' }, { title: 'Tres' }], arcs: [] }
const ARC = { entity: 4, kind: 'personaje', from: 0, to: 2, chapters: 2, name: 'Aedo' }
const DETAIL = {
  entity: { id: 4, name: 'Aedo', kind: 'personaje', origin: 'author_written' }, method: 'regla',
  from: { index: 0, number: 1, title: 'Uno', count: 2, quotes: [] }, to: { index: 2, number: 3, title: 'Tres', count: 2, quotes: [] },
  chapters: 2, wordsBetween: 3, intensity: 2, minGap: 1, criterion: '…', alsoShared: [], logicMethod: 'regla',
  logic: [{ rule: 'co-presencia en escena en los dos tramos', detail: '«Aedo» y «Lena» en el mismo párrafo en el capítulo 1 y en el 3', quotes: ['Aedo y Lena cruzaron el río.', 'Aedo volvió a ver a Lena.'] },
    { rule: 'mismo estado en los dos tramos: sueño', detail: '«soñó» en el capítulo 1; «soñaba» en el 3', quotes: ['Aedo soñó.', 'Aedo soñaba.'] }],
  intervene: { both: [{ id: 5, name: 'Lena' }], from: [], to: [{ id: 6, name: 'Brava' }] },
  logicNote: 'Reglas: misma escena = mismo párrafo…',
}

describe('lo que une un arco', () => {
  it('cada condición con su regla y sus citas, y quién interviene', () => {
    render(<ResonancePanel data={RES} pick={{ arc: ARC }} detail={DETAIL} />)
    expect(screen.getByRole('list', { name: 'Condiciones lógicas del arco' })).toBeTruthy()
    expect(screen.getByText('mismo estado en los dos tramos: sueño')).toBeTruthy()
    expect(screen.getByText('«Aedo y Lena cruzaron el río.»')).toBeTruthy()
    expect(screen.getByText(/en los dos tramos, Lena\. Solo en el capítulo 3, Brava\./)).toBeTruthy()
    expect(screen.getByText(/misma escena = mismo párrafo/)).toBeTruthy()
  })
  it('sin condiciones, lo dice', () => {
    render(<ResonancePanel data={RES} pick={{ arc: ARC }} detail={{ ...DETAIL, logic: [], intervene: null }} />)
    expect(screen.getByText(/Ninguna condición lógica une estos dos tramos/)).toBeTruthy()
  })
})

describe('un grafo sin ruido', () => {
  it('dice cuántos candidatos dejó fuera y por qué, y deja verlos', () => {
    const graph = { nodes: [{ id: 1, name: 'Aedo', kind: 'personaje', degree: 1, mentions: 3 }, { id: 2, name: 'Lena', kind: 'personaje', degree: 1, mentions: 2 }],
      edges: [{ id: 9, source: 1, target: 2, type: 'afecto', origin: 'author_written' }],
      diagnostic: { omitted: [{ id: 3, name: 'tiempo', reason: 'sustantivo cotidiano' }, { id: 4, name: 'la casa estaba vacía y muy fría', reason: 'frase larga' }], noiseRule: 'Se omiten del dibujo…' } }
    render(<Constellation graph={graph} />)
    fireEvent.click(screen.getByRole('button', { name: /2 candidatos omitidos por genéricos o frases largas/ }))
    expect(screen.getByText('«tiempo» · sustantivo cotidiano')).toBeTruthy()
    expect(screen.getByText(/Se omiten del dibujo/)).toBeTruthy()
  })
})

describe('cronología viva', () => {
  it('al terminar una lectura (la revisión cambia) la cronología se recarga sola', async () => {
    render(<Views vista="cronologia" bookId={21} entities={[]} />)
    expect(await screen.findByText('Uno · Al día siguiente', { selector: 'b' })).toBeTruthy()
    server.milestones = ['Uno · Al día siguiente', 'Dos · Tres meses después']
    await act(async () => bump(21))
    expect(await screen.findByText('Dos · Tres meses después', { selector: 'b' })).toBeTruthy()
  })
})
