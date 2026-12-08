// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))

import { arcPath, dualTimelineLayout, forceLayout, resonanceLayout } from '../geometry'
import { Constellation, DualTimeline, Resonances } from '../../../components/atlas/Drawings'

afterEach(cleanup)

describe('geometría', () => {
  it('arco: sale y llega a la línea base, sube con la distancia', () => {
    expect(arcPath(10, 50, 100, 20)).toBe('M10.0,100.0 Q30.0,60.0 50.0,100.0')
  })

  it('2.000 arcos en menos de 100 ms', () => {
    const chapters = Array.from({ length: 120 }, (_, i) => ({ index: i, words: 1000 + (i % 7) * 300 }))
    const arcs = Array.from({ length: 2000 }, (_, i) => {
      const from = i % 100
      const to = from + 2 + (i % 18)
      return { entity: i % 50, kind: 'personaje', from, to, chapters: to - from, words: (to - from) * 1200, intensity: 1, color: 'personaje' }
    })
    const t0 = performance.now()
    const lay = resonanceLayout(chapters, arcs)
    const ms = performance.now() - t0
    expect(lay.arcs).toHaveLength(2000)
    expect(ms).toBeLessThan(100)
    const far = lay.arcs.find((a) => a.chapters === 19)
    const near = lay.arcs.find((a) => a.chapters === 2)
    expect(far.h).toBeGreaterThan(near.h)
  })

  it('cronología dual: capas de Hasse en x, carriles en y', () => {
    const t = { narrative: [{ id: 1 }, { id: 2 }, { id: 3 }], story: { layers: [[3], [1, 2]], lane: { 1: 0, 2: 1, 3: 0 } } }
    const lay = dualTimelineLayout(t, { width: 400 })
    expect(lay.story[3].x).toBeLessThan(lay.story[1].x)
    expect(lay.story[1].x).toBe(lay.story[2].x)
    expect(lay.story[2].y).toBeGreaterThan(lay.story[1].y)
    expect(lay.told[1].x).toBeLessThan(lay.told[3].x)
  })

  it('la constelación es determinista y queda dentro del lienzo', () => {
    const nodes = Array.from({ length: 30 }, (_, i) => ({ id: i }))
    const edges = nodes.slice(1).map((n) => ({ source: 0, target: n.id }))
    const a = forceLayout(nodes, edges, { width: 800, height: 560 })
    const b = forceLayout(nodes, edges, { width: 800, height: 560 })
    expect(a).toEqual(b)
    for (const p of Object.values(a)) {
      expect(p.x).toBeGreaterThanOrEqual(30)
      expect(p.x).toBeLessThanOrEqual(770)
    }
  })
})

const GRAPH = {
  nodes: [
    { id: 1, name: 'Rosa', degree: 2, mentions: 5, betweenness: 0.5, core: 2, origin: 'author_written' },
    { id: 2, name: 'Tomás', degree: 1, mentions: 3, betweenness: 0, core: 1, origin: 'generated_unconfirmed' },
    { id: 3, name: 'Lima', degree: 1, mentions: 2, betweenness: 0, core: 1, origin: 'author_written' },
  ],
  edges: [
    { id: 10, source: 1, target: 2, type: 'causa', directed: true, origin: 'generated_unconfirmed', bridge: true },
    { id: 11, source: 1, target: 3, type: 'ocurre_en', directed: false, origin: 'author_written', bridge: false },
  ],
}

describe('vistas', () => {
  it('constelación: estilos por origen y puentes, crear relación arrastrando', () => {
    const onCreate = vi.fn()
    const { container } = render(<Constellation graph={GRAPH} onCreate={onCreate} />)
    expect(container.querySelector('.atlas-edge.is-pending.is-bridge')).toBeTruthy()
    expect(container.querySelector('.atlas-edge.is-confirmed')).toBeTruthy()
    expect(container.querySelectorAll('.atlas-core-halo').length).toBe(1)
    const [rosa, , lima] = container.querySelectorAll('.atlas-node')
    container.querySelector('svg').getBoundingClientRect = () => ({ left: 0, top: 0, width: 960, height: 560 })
    fireEvent.pointerDown(rosa)
    fireEvent.pointerMove(container.querySelector('svg'), { clientX: 100, clientY: 100 })
    fireEvent.pointerUp(lima)
    fireEvent.change(screen.getByLabelText('Tipo de relación'), { target: { value: 'afecto' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear relación' }))
    expect(onCreate).toHaveBeenCalledWith({ sourceId: 1, targetId: 3, type: 'afecto' })
  })

  it('cronología: contradicción explicada y bucle como anillo', () => {
    const tl = {
      narrative: [{ id: 1 }, { id: 2 }],
      story: { layers: [[1], [2]], lane: { 1: 0, 2: 0 }, hasse: [[1, 2]] },
      constraints: [{ id: 'o1', a: 1, b: 2 }, { id: 'o2', a: 2, b: 1 }],
      contradictions: [{ authorOnly: true, constraints: [{ id: 'o1', desc: 'A antes de B', quote: '«antes»' }], setAside: ['o1'] }],
      loops: [],
      note: 'Las disyunciones no se calculan.',
    }
    const { container } = render(<DualTimeline timeline={tl} names={{ 1: 'Boda', 2: 'Viaje' }} />)
    expect(screen.getByText('Tus datos no pueden ser ciertos a la vez:')).toBeTruthy()
    expect(container.querySelectorAll('.atlas-star.is-conflict').length).toBe(2)
    expect(screen.getByText(/Las disyunciones no se calculan\./)).toBeTruthy()
  })

  it('resonancias: barras por capítulo y un arco por par sucesivo', () => {
    const data = {
      chapters: [{ title: 'Uno', words: 100 }, { title: 'Dos', words: 300 }, { title: 'Tres', words: 200 }],
      arcs: [{ entity: 1, name: 'pozo', kind: 'simbolo', from: 0, to: 2, chapters: 2, words: 300, intensity: 1, color: 'simbolo' }],
    }
    const { container } = render(<Resonances data={data} color="categoria" kinds={[]} origin="" />)
    expect(container.querySelectorAll('.atlas-bar-ch').length).toBe(3)
    expect(container.querySelectorAll('.atlas-arc').length).toBe(1)
  })
})

import { GraphDiagnostic } from '../../../components/atlas/Drawings'

describe('sin datos, un diagnóstico honesto', () => {
  it('relaciones vacías dicen qué se midió', () => {
    const { container } = render(<Constellation graph={{ nodes: [], edges: [], diagnostic: { entities: 0, mentioned: 0, withRelations: 0, edges: 0, chapters: 5 } }} />)
    expect(container.querySelector('svg')).toBeNull()
    expect(screen.getByText(/todavía no tiene fichas/)).toBeTruthy()
    expect(screen.getByText(/0 fichas · 0 con menciones/)).toBeTruthy()
  })
  it('resonancias sin arcos explican la regla', () => {
    render(<Resonances data={{ chapters: [{ title: 'Uno', words: 10 }], arcs: [], diagnostic: { chapters: 1, entities: 2, mentioned: 1, inSeveralChapters: 0, pairs: 0, minGap: 1, arcs: 0 } }} color="categoria" kinds={[]} origin="" />)
    expect(screen.getByText(/No hay arcos que dibujar/)).toBeTruthy()
    expect(screen.getByText(/separadas por 1 capítulo o más \(libro breve\)/)).toBeTruthy()
  })
  it('GraphDiagnostic sin datos no pinta nada', () => {
    const { container } = render(<GraphDiagnostic d={null} />)
    expect(container.innerHTML).toBe('')
  })
})
