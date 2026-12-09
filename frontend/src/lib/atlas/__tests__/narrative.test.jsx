// @vitest-environment jsdom
// Bloque 2: proposals that say why, a chronology that can be edited (and says what it measured), Resonancias that name
// their chapters and explain an arc.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({
  atlasApi: {
    act: vi.fn(async () => ({})),
    updateOrder: vi.fn(async () => ({})),
    deleteOrder: vi.fn(async () => ({})),
    createEntity: vi.fn(async () => ({})),
    createOrder: vi.fn(async () => ({})),
    updateEntity: vi.fn(async () => ({})),
    deleteEntity: vi.fn(async () => ({})),
  },
}))

import { atlasApi } from '../api'
import { personLanesLayout } from '../geometry'
import { EntityList } from '../../../components/atlas/Cards'
import { DualTimeline, ResonancePanel, Resonances } from '../../../components/atlas/Drawings'
import { proposalFacts } from '../../../components/atlas/Proposal'
import TimelineEditor from '../../../components/atlas/TimelineEditor'

afterEach(cleanup)

const SIENNE = {
  id: 7, name: 'Sienne Vael', kind: 'personaje', stage: 'buzon', origin: 'generated_unconfirmed', method: 'heuristica',
  presence: { mentions: 10, writings: 5, of: 5 },
  attrs: {
    apariciones: 10, regla: 'nombre con mayúscula que no abre frase, 3 o más veces',
    primera: { writingId: 1, start: 0, end: 11, quote: 'Sienne Vael llegó tarde y dijo que la Red había caído.' },
    tipo: { kind: 'personaje', confianza: 'alta', method: 'heuristica', señales: { habla: 2, accion: 8 },
      motivo: 'Se propone como personaje: 2 veces junto a un verbo de habla o de pensamiento.', cita: 'Sienne Vael pensó en la Casa.' },
  },
}

describe('una propuesta dice por qué', () => {
  it('los datos de la descripción salen de lo medido, no de una redacción', () => {
    const f = proposalFacts(SIENNE)
    expect(f.suggested).toBe('personaje')
    expect(f.count).toBe('10 veces en 5 de 5 escritos')
    expect(f.why).toMatch(/verbo de habla/)
    expect(f.first).toMatch(/^Sienne Vael llegó/)
    expect(proposalFacts({ ...SIENNE, origin: 'author_written' }).unconfirmed).toBe(false)
  })

  it('en la lista: tipo sugerido, motivo, método, cita y acciones rápidas', () => {
    const onAct = vi.fn()
    render(<EntityList entities={[SIENNE]} onAct={onAct} />)
    expect(screen.getByText(/Personaje \(sugerido\)/)).toBeTruthy()
    expect(screen.getByText(/en 5 de 5 escritos/, { selector: '.atlas-row-meta' })).toBeTruthy()
    expect(screen.getByText('Personaje sugerido · confianza alta')).toBeTruthy()
    expect(screen.getByText(/Por qué: Se propone como personaje/)).toBeTruthy()
    expect(screen.getByText(/Cómo se encontró: nombre con mayúscula/)).toBeTruthy()
    expect(screen.getByText(/«Sienne Vael llegó tarde/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar como personaje' }))
    expect(onAct).toHaveBeenLastCalledWith(SIENNE, 'accept')
    fireEvent.change(screen.getByLabelText('Editar tipo de Sienne Vael'), { target: { value: 'lugar' } })
    expect(onAct).toHaveBeenLastCalledWith(SIENNE, 'move', 'lugar')
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(onAct).toHaveBeenLastCalledWith(SIENNE, 'dismiss')
  })

  it('una señal débil lo dice y no sugiere tipo', () => {
    const weak = { ...SIENNE, kind: 'sin_asignar', attrs: { ...SIENNE.attrs, tipo: { kind: null, confianza: 'baja', method: 'heuristica', motivo: 'Señal débil para decidir el tipo. Queda sin asignar: elige tú.' } } }
    render(<EntityList entities={[weak]} onAct={() => {}} />)
    expect(screen.getByText('Sin tipo · señal débil')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeTruthy()
  })
})

const TL = {
  narrative: [
    { id: 1, name: 'La Red · Al día siguiente', position: 0.1, origin: 'generated_unconfirmed', method: 'regla', evidence: { quote: 'Al día siguiente, Orvane Ceth bajó a los archivos.', chapter: 'La Red', chapterIndex: 1 } },
    { id: 2, name: 'Anathár · Tres meses después', position: 1.1, origin: 'generated_unconfirmed', method: 'regla', evidence: { quote: 'Tres meses después, Sienne Vael cruzó el puerto.', chapter: 'Anathár', chapterIndex: 2 } },
  ],
  story: { layers: [[1], [2]], layer: { 1: 0, 2: 1 }, lane: { 1: 0, 2: 0 }, hasse: [[1, 2]], same: [] },
  constraints: [{ id: 'o5', orderId: 5, a: 1, b: 2, rel: 'antes', min_gap: 81, max_gap: 100, source: 'motor', origin: 'generated_unconfirmed', method: 'regla', state: 'activa', quote: 'Tres meses después, Sienne Vael cruzó el puerto.' }],
  contradictions: [], loops: [], note: '',
  lanes: { people: [{ id: 9, name: 'Sienne Vael' }, { id: 8, name: 'Orvane Ceth' }], who: { 1: [8], 2: [9] } },
  diagnostic: { chapters: 5, marks: 2, milestones: 2, proposed: 2, placed: 2, stored: 1, rule: 'frase con una marca de tiempo', maxPerChapter: 3 },
}

describe('cronología viva', () => {
  it('carriles por personaje: una fila por personaje, cada hito en la suya', () => {
    const lay = personLanesLayout(TL, { 1: { x: 100, y: 0 }, 2: { x: 300, y: 0 } })
    expect(lay.rows.map((r) => r.name)).toEqual(['Sienne Vael', 'Orvane Ceth'])
    expect(lay.nodes.find((n) => n.id === 2).y).toBe(lay.rows[0].y)
    expect(lay.nodes.find((n) => n.id === 1).y).toBe(lay.rows[1].y)
  })

  it('vacía, dice qué se midió', () => {
    render(<DualTimeline timeline={{ ...TL, narrative: [], story: { layers: [], hasse: [] }, diagnostic: { ...TL.diagnostic, marks: 0, milestones: 0, stored: 0 } }} names={{}} />)
    expect(screen.getByText('Aún no hay hitos que ordenar.')).toBeTruthy()
    expect(screen.getByText(/0 marcas de tiempo encontradas/)).toBeTruthy()
    expect(document.querySelector('svg')).toBeNull()
  })

  it('con hitos, ofrece carriles por personaje', () => {
    render(<DualTimeline timeline={TL} names={{ 1: 'La Red · Al día siguiente', 2: 'Anathár · Tres meses después' }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Por personaje' }))
    expect(screen.getByText('SIENNE VAEL')).toBeTruthy()
    expect(screen.getByRole('img').getAttribute('aria-label')).toMatch(/un carril por personaje/)
  })

  it('el editor muestra cada hito con su cita y cada orden con su método, y se puede confirmar, cambiar y crear', async () => {
    const onChanged = vi.fn()
    render(<TimelineEditor bookId={3} timeline={TL} entities={[]} onChanged={onChanged} />)
    expect(screen.getByText('cap. 2 · La Red')).toBeTruthy()
    expect(screen.getAllByText(/«Tres meses después, Sienne Vael cruzó el puerto\.»/).length).toBe(2)
    expect(screen.getByText(/entre 81 y 100 días/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Editar el orden/ }))  // Ajuste 3: the stored order goes to the one control
    const edit = screen.getByRole('form', { name: /^Editar orden de/ })
    fireEvent.change(within(edit).getByLabelText('Relación temporal'), { target: { value: 'simultaneo' } })
    fireEvent.click(within(edit).getByRole('button', { name: 'Guardar orden' }))
    expect(atlasApi.updateOrder).toHaveBeenCalledWith(3, 5, { aId: 1, bId: 2, rel: 'simultaneo', minGap: 81, maxGap: 100, cycleGroup: null })
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirmar' })[0])
    expect(atlasApi.act).toHaveBeenCalledWith(3, 'entities', 1, 'accept')
    fireEvent.change(screen.getByPlaceholderText('Lo que ocurre'), { target: { value: 'La fundación' } })
    fireEvent.click(screen.getByRole('button', { name: 'Añadir hito' }))
    expect(atlasApi.createEntity).toHaveBeenCalledWith(3, { name: 'La fundación', kind: 'hito', attrs: {} })
    fireEvent.click(await screen.findByRole('button', { name: 'Historia · orden del tiempo' }))
    fireEvent.change(screen.getByLabelText('Dónde'), { target: { value: 'relacion' } })
    fireEvent.click(screen.getByRole('button', { name: 'Fijar orden' }))
    expect(atlasApi.createOrder).toHaveBeenCalledWith(3, { aId: 1, bId: 2, rel: 'antes', minGap: null, maxGap: null, cycleGroup: null })
  })
})

const RES = {
  chapters: [
    { writingId: 1, title: 'El Consejo', index: 0, number: 1, words: 56, cards: 7, arcs: 1 },
    { writingId: 2, title: 'La Red', index: 1, number: 2, words: 45, cards: 5, arcs: 0 },
    { writingId: 3, title: 'Anathár', index: 2, number: 3, words: 44, cards: 4, arcs: 1 },
  ],
  arcs: [{ entity: 4, kind: 'lugar', origin: 'generated_unconfirmed', from: 0, to: 2, chapters: 2, words: 45, intensity: 1, name: 'Casa', color: 'lugar' }],
  legend: { bar: 'palabras del capítulo', maxWords: 56, minGap: 1 },
  diagnostic: { chapters: 3, minGap: 1 },
}

describe('resonancias que se explican', () => {
  it('cada barra dice su capítulo y lo que mide; tocar un arco o una barra lo elige', () => {
    const onPick = vi.fn()
    render(<Resonances data={RES} color="categoria" kinds={[]} origin="" onPick={onPick} />)
    expect(screen.getByRole('button', { name: 'Capítulo 2: La Red, 45 palabras' })).toBeTruthy()
    expect(screen.getByText(/BARRAS: PALABRAS ↓ · máx\. 56/)).toBeTruthy()
    expect(screen.getByText(/Barra: un capítulo/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Casa: capítulo 1 a 3' }))
    expect(onPick).toHaveBeenLastCalledWith({ arc: expect.objectContaining({ entity: 4, from: 0, to: 2 }) })
    fireEvent.click(screen.getByRole('button', { name: 'Capítulo 1: El Consejo, 56 palabras' }))
    expect(onPick).toHaveBeenLastCalledWith({ chapter: 0 })
  })

  it('el panel del arco: qué une, qué mide, el criterio y las citas de cada extremo', () => {
    const detail = {
      entity: { id: 4, name: 'Casa', kind: 'lugar', origin: 'generated_unconfirmed', method: 'heuristica' }, method: 'regla',
      from: { index: 0, number: 1, title: 'El Consejo', count: 1, quotes: [{ quote: 'Sienne Vael recordó la Casa de su madre.' }] },
      to: { index: 2, number: 3, title: 'Anathár', count: 2, quotes: [{ quote: 'Sienne Vael pensó en la Casa.' }] },
      chapters: 2, wordsBetween: 45, intensity: 1, minGap: 1, criterion: '«Casa» aparece en el capítulo 1 (1 vez) y vuelve en el capítulo 3.', alsoShared: [{ id: 7, name: 'Sienne Vael' }],
    }
    render(<ResonancePanel data={RES} pick={{ arc: RES.arcs[0] }} detail={detail} />)
    expect(screen.getByText('cap. 1 «El Consejo» y cap. 3 «Anathár»')).toBeTruthy()
    expect(screen.getByText(/1 \(la menor de 1 y 2 apariciones\)/)).toBeTruthy()
    expect(screen.getByText(/Criterio: «Casa» aparece/)).toBeTruthy()
    expect(screen.getByText('«Sienne Vael recordó la Casa de su madre.»')).toBeTruthy()
    expect(screen.getByText('«Sienne Vael pensó en la Casa.»')).toBeTruthy()
    expect(screen.getByText(/También están en los dos capítulos: Sienne Vael/)).toBeTruthy()
  })

  it('el panel de un capítulo: palabras, fichas y arcos', () => {
    render(<ResonancePanel data={RES} pick={{ chapter: 2 }} />)
    expect(screen.getByRole('heading', { name: 'Capítulo 3 · Anathár' })).toBeTruthy()
    expect(screen.getByText(/Casa: venía del capítulo 1/)).toBeTruthy()
  })
})
