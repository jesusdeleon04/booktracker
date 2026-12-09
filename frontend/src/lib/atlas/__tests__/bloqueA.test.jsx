// @vitest-environment jsdom
// Bloque A: coding a selection from the writing machine, editing in place (card, relations), the history, the book's own
// menus and the cross table — and the machine itself untouched: nothing appears unless opened, no Atlas style reaches it.
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({
  atlasApi: {
    createEntity: vi.fn(async (_b, body) => ({ id: 50, ...body })),
    addEvidence: vi.fn(async () => ({ id: 70 })),
    addAlias: vi.fn(async () => ({})),
    updateEntity: vi.fn(async (_b, id, body) => ({ id, ...body })),
    removeAlias: vi.fn(async () => ({})),
    deleteEntity: vi.fn(async () => ({})),
    merge: vi.fn(async () => ({})),
    entity: vi.fn(async () => ({ id: 2, name: 'La mujer', aliases: [{ form: 'la caminante' }] })),
    evidence: vi.fn(async () => ({ evidence: [] })),
    relations: vi.fn(async () => ({ relations: [] })),
    quotes: vi.fn(async () => ({ quotes: [], total: 0 })),
    config: vi.fn(async () => ({ relationTypes: [{ key: 'mentor_de', label: 'Mentor de', base: 'afecto', directed: true, hidden: false }], stages: [], relationTags: { 9: 'mentor_de' } })),
    putConfig: vi.fn(async () => ({})),
    createRelation: vi.fn(async () => ({ id: 33 })),
    tagRelation: vi.fn(async () => ({})),
    updateRelation: vi.fn(async () => ({})),
    deleteRelation: vi.fn(async () => ({})),
    changes: vi.fn(async () => ({ changes: [
      { id: 5, target: 'evidence', targetId: 70, actor: 'autor', action: 'move', before: {}, after: {}, undone: false, createdAt: '2026-12-09T10:00:00Z' },
      { id: 4, target: 'entity', targetId: 1, actor: 'motor', action: 'update', before: {}, after: {}, undone: false, createdAt: '2026-12-09T09:00:00Z' },
    ] })),
    undo: vi.fn(async () => ({})),
    table: vi.fn(async () => ({
      chapters: [{ writingId: 11, title: 'Uno', number: 1 }, { writingId: 12, title: 'Dos', number: 2 }],
      rows: [{ id: 1, name: 'Fia', kind: 'personaje', cells: [3, 1], mentions: [3, 0], anchored: [0, 1], total: 4 },
        { id: 2, name: 'faro', kind: 'simbolo', cells: [0, 5], mentions: [0, 5], anchored: [0, 0], total: 5 }],
      columnTotals: [3, 6], total: 9, rule: 'Cada celda cuenta…',
    })),
    cell: vi.fn(async () => ({ anchored: [{ id: 70, quote: 'La mujer', start: 0, end: 8, origin: 'author_written' }], mentions: [{ quote: 'La mujer caminó.', start: 0, end: 16 }], mentionCount: 1 })),
  },
}))

import { atlasApi } from '../api'
import { CodeStrip } from '../../../components/atlas/AtlasDrawer'
import { EntityCard } from '../../../components/atlas/Cards'
import { RelationForm, RelationRow } from '../../../components/atlas/Editing'
import { CrossTable, History, Settings } from '../../../components/atlas/Manage'

afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())
const here = dirname(fileURLToPath(import.meta.url))
const CARDS = [{ id: 1, name: 'Fia', kind: 'personaje' }, { id: 2, name: 'Tomás', kind: 'personaje' }]

describe('marcar una selección desde la máquina', () => {
  it('sin selección no aparece nada más que una pista', () => {
    render(<CodeStrip book={3} writingId={9} selection={null} cards={CARDS} onCode={() => {}} />)
    expect(screen.queryByRole('group', { name: 'Marcar como' })).toBeNull()
  })
  it('crear un hito anclado: el nombre viene de la selección, se guarda antes y no se toca el texto', async () => {
    const beforeCode = vi.fn(async () => {})
    const onDone = vi.fn()
    let code = null
    const { rerender } = render(<CodeStrip book={3} writingId={9} selection={{ start: 4, end: 12, text: 'la boda' }} cards={CARDS} code={code} onCode={(c) => { code = c }} beforeCode={beforeCode} onDone={onDone} />)
    fireEvent.click(screen.getByRole('button', { name: 'Hito' }))
    rerender(<CodeStrip book={3} writingId={9} selection={{ start: 4, end: 12, text: 'la boda' }} cards={CARDS} code={code} onCode={(c) => { code = c }} beforeCode={beforeCode} onDone={onDone} />)
    expect(screen.getByLabelText('Nombre de la ficha nueva').value).toBe('la boda')
    fireEvent.click(screen.getByRole('button', { name: 'Crear y anclar' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(beforeCode).toHaveBeenCalled()
    expect(atlasApi.createEntity).toHaveBeenCalledWith(3, { name: 'la boda', kind: 'hito' })
    expect(atlasApi.addEvidence).toHaveBeenCalledWith(3, 'entities', 50, { writingId: 9, start: 4, end: 12, quote: 'la boda' })
  })
  it('asignar la selección a una ficha que existe: como cita o como otro nombre', async () => {
    const onDone = vi.fn()
    render(<CodeStrip book={3} writingId={9} selection={{ start: 0, end: 8, text: 'la mujer' }} cards={CARDS} code="cita" onCode={() => {}} onDone={onDone} />)
    fireEvent.change(screen.getByLabelText('Ficha'), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Como otro nombre' }))
    await waitFor(() => expect(atlasApi.addAlias).toHaveBeenCalledWith(3, '1', 'la mujer'))
    fireEvent.click(screen.getByRole('button', { name: 'Como cita' }))
    await waitFor(() => expect(atlasApi.addEvidence).toHaveBeenCalledWith(3, 'entities', '1', { writingId: 9, start: 0, end: 8, quote: 'la mujer' }))
  })
  it('en la hoja con formato lo dice en lugar de marcar mal', () => {
    render(<CodeStrip book={3} writingId={9} selection={{ start: 0, end: 4, text: 'hola', rich: true }} cards={CARDS} onCode={() => {}} />)
    expect(screen.getByText(/texto sin formato/)).toBeTruthy()
  })
})

describe('la máquina de escribir intacta', () => {
  it('el Atlas no se abre solo (tampoco en modo enfoque) ni escucha la selección si está cerrado', () => {
    const src = readFileSync(resolve(here, '../../../pages/studio/Editor.jsx'), 'utf8')
    expect(src).toMatch(/const \[atlasOpen, setAtlasOpen\] = useState\(false\)/)
    expect(src).toMatch(/const \[focusAtlas, setFocusAtlas\] = useState\(false\)/)
    expect(src).toMatch(/const atlasShown = focusMode \? focusAtlas : atlasOpen/)
    expect(src).toMatch(/const atlasVisible = atlasShown && doc && idRef\.current \?/)
    expect(src).toMatch(/if \(!atlasShown\) \{\s*setAtlasSel\(null\)/)
  })
  it('ninguna regla de estilo del Atlas sale de sus propias clases', () => {
    for (const f of ['atlas.css', 'drawer.css']) {
      const css = readFileSync(resolve(here, `../../../components/atlas/${f}`), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      const selectors = css.split('}').map((b) => b.split('{')[0].trim()).filter((x) => x && !x.startsWith('@'))
      for (const group of selectors) {
        for (const sel of group.split(',').map((x) => x.trim()).filter(Boolean)) {
          expect(sel, `${f}: «${sel}»`).toMatch(/atlas|wk-atlas/)
        }
      }
    }
  })
})

describe('edición directa', () => {
  it('la ficha: nombre, otro nombre, unir con vista previa y borrar con confirmación', async () => {
    const entity = { id: 1, name: 'Fia', kind: 'personaje', stage: 'activa', origin: 'author_written', attrs: {}, aliases: [{ id: 7, form: 'la del norte', origin: 'author_written' }], version: 1 }
    const onClose = vi.fn()
    atlasApi.updateEntity.mockImplementation(async (_b, id, body) => ({ ...entity, ...body }))
    render(<MemoryRouter><EntityCard bookId={3} entity={entity} cards={CARDS} names={{ 1: 'Fia', 2: 'Tomás' }} onClose={onClose} /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Nombre de la ficha'), { target: { value: 'Fia Ross' } })
    fireEvent.blur(screen.getByLabelText('Nombre de la ficha'))
    await waitFor(() => expect(atlasApi.updateEntity).toHaveBeenCalledWith(3, 1, { name: 'Fia Ross' }))
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el nombre la del norte' }))
    await waitFor(() => expect(atlasApi.removeAlias).toHaveBeenCalledWith(3, 7))
    fireEvent.change(screen.getByLabelText('Ficha que se une a esta'), { target: { value: '2' } })
    expect(await screen.findByText(/Se queda «Fia Ross»\. De «La mujer» pasan aquí:/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Unir' }))
    await waitFor(() => expect(atlasApi.merge).toHaveBeenCalledWith(3, 1, [2]))
    fireEvent.click(screen.getByRole('button', { name: 'Borrar la ficha' }))
    expect(atlasApi.deleteEntity).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Sí, borrar la ficha' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
  it('relaciones: crear con un tipo propio (guarda el base) y editar o borrar una', async () => {
    const cfg = { relationTypes: [{ key: 'mentor_de', label: 'Mentor de', base: 'afecto', directed: true }], relationTags: { 9: 'mentor_de' } }
    render(<RelationForm bookId={3} cards={CARDS} cfg={cfg} source={1} />)
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'own:mentor_de' } })
    fireEvent.change(screen.getByLabelText(/^Nota/), { target: { value: 'le enseñó el mar' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear relación' }))
    await waitFor(() => expect(atlasApi.tagRelation).toHaveBeenCalledWith(3, 33, 'mentor_de'))
    expect(atlasApi.createRelation).toHaveBeenCalledWith(3, { sourceId: 1, targetId: 2, type: 'afecto', directed: true, sign: 0, label: 'le enseñó el mar' })
    cleanup()
    render(<RelationRow bookId={3} r={{ id: 9, type: 'afecto', directed: true, sign: 1, label: '', origin: 'author_written' }} cfg={cfg} from="Fia" to="Tomás" />)
    expect(screen.getByText('Mentor de → (+)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Borrar la relación con Tomás' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, borrar' }))
    await waitFor(() => expect(atlasApi.deleteRelation).toHaveBeenCalledWith(3, 9))
  })
})

describe('historial, menús y tabla', () => {
  it('el historial deshace lo tuyo y no ofrece deshacer lo del Atlas', async () => {
    render(<History bookId={3} />)
    const buttons = await screen.findAllByRole('button', { name: 'Deshacer' })
    expect(buttons).toHaveLength(1)
    fireEvent.click(buttons[0])
    await waitFor(() => expect(atlasApi.undo).toHaveBeenCalledWith(3, 5))
    expect(screen.getByText(/Moviste una cita/)).toBeTruthy()
  })
  it('los menús propios se guardan con su tipo base', async () => {
    render(<Settings bookId={3} />)
    await screen.findByDisplayValue('Mentor de')
    fireEvent.click(screen.getAllByRole('button', { name: 'Añadir uno' })[0])
    fireEvent.change(screen.getByLabelText('Nombre del tipo 2'), { target: { value: 'Rival de' } })
    fireEvent.change(screen.getByLabelText('Tipo base de Rival de'), { target: { value: 'conflicto' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Guardar' })[0])
    await waitFor(() => expect(atlasApi.putConfig).toHaveBeenCalled())
    expect(atlasApi.putConfig.mock.calls[0][1].relationTypes[1]).toMatchObject({ label: 'Rival de', base: 'conflicto' })
  })
  it('la tabla: conteo y peso en cada cruce, totales, orden y citas del cruce', async () => {
    render(<MemoryRouter><CrossTable bookId={3} /></MemoryRouter>)
    const cell = await screen.findByRole('button', { name: 'Fia en el capítulo 1: 3, 75 % de la fila' })
    expect(screen.getAllByText('9').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Ordenar por el capítulo 2, Dos' }))
    expect(screen.getAllByRole('row')[1].textContent).toMatch(/^faro/)
    fireEvent.click(cell)
    await waitFor(() => expect(atlasApi.cell).toHaveBeenCalledWith(3, 1, 11))
    expect((await screen.findAllByRole('link', { name: 'ir al pasaje' }))[0].getAttribute('href')).toBe('/estudio/libro/3/escrito/11?cita=0-8')
  })
})
