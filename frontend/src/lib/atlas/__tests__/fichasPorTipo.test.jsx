// @vitest-environment jsdom
// Un formulario propio y completo por tipo de ficha, único y compartido: KIND_FIELDS, KindForm, «+ Nueva ficha», la ficha
// reordenada y la tira de códigos del cajón con el mismo payload.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({
  atlasApi: {
    createEntity: vi.fn(async (_b, body) => ({ id: 70, ...body })),
    updateEntity: vi.fn(async (_b, _id, body) => ({ id: 2, name: 'faro', kind: 'simbolo', stage: 'activa', version: 1, aliases: [], ...body })),
    addEvidence: vi.fn(async () => ({})),
    evidence: vi.fn(async () => ({ evidence: [{ id: 5, quote: 'la luz del faro', origin: 'author_written' }] })),
    quotes: vi.fn(async () => ({ quotes: [{ quote: 'el faro apagado', chapter: 1, title: 'Uno', method: 'regla', writingId: 1, start: 0, end: 5 }], total: 1 })),
    relations: vi.fn(async () => ({ relations: [] })),
    config: vi.fn(async () => ({})),
    viewConfig: vi.fn(async () => ({})),
  },
}))

import { atlasApi } from '../api'
import { CodeStrip } from '../../../components/atlas/AtlasDrawer'
import { EntityCard } from '../../../components/atlas/Cards'
import NewCard, { NO_QUOTES_YET } from '../../../components/atlas/NewCard'
import { KIND_FIELDS, KIND_ORDER, kindPayload } from '../kinds'

afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())
const CARDS = [{ id: 1, name: 'Fia', kind: 'personaje' }, { id: 4, name: 'Lisboa', kind: 'lugar' }, { id: 5, name: 'la espera', kind: 'tema' }]
const keys = (k) => KIND_FIELDS[k].map((f) => f.key)

describe('KIND_FIELDS: todos los tipos, con grupo y ayuda', () => {
  it('cada tipo trae sus campos', () => {
    expect(keys('personaje')).toEqual(['rol', 'descripcion', 'quiere', 'impide', 'cambia'])
    expect(keys('lugar')).toEqual(['descripcion', 'dentroDe', 'atmosfera'])
    expect(keys('hito')).toEqual(['fecha', 'relato', 'ocurre', 'lugarId'])
    expect(keys('tema')).toEqual(['formulacion', 'pregunta'])
    expect(keys('idea')).toEqual(['formulacion', 'importa'])
    expect(keys('concepto')).toEqual(['formulacion', 'ejemplo'])
    expect(keys('simbolo')).toEqual(['significado', 'representa'])
    expect(keys('nota')).toEqual(['notes', 'sobre'])
    expect(KIND_FIELDS.sin_asignar).toEqual([])
    for (const k of KIND_ORDER) for (const f of KIND_FIELDS[k]) {
      expect(['esencial', 'mas']).toContain(f.group)
      if (!f.card) expect(f.hint, `${k}.${f.key}`).toBeTruthy()
    }
  })
})

describe('kindPayload', () => {
  it('produce el attrs correcto por tipo; los campos ficha y número se guardan como número', () => {
    expect(kindPayload('personaje', { rol: 'testigo', descripcion: 'Alta', quiere: 'irse', impide: 'el miedo', cambia: 'se queda' }))
      .toEqual({ attrs: { rol: 'testigo', descripcion: 'Alta', quiere: 'irse', impide: 'el miedo', cambia: 'se queda' } })
    expect(kindPayload('lugar', { descripcion: 'Un puerto', dentroDe: '4', atmosfera: 'salitre' })).toEqual({ attrs: { descripcion: 'Un puerto', dentroDe: 4, atmosfera: 'salitre' } })
    expect(kindPayload('hito', { fecha: '1931', relato: '2', ocurre: 'Zarpa', lugarId: '4' })).toEqual({ attrs: { fecha: '1931', relato: 2, ocurre: 'Zarpa', lugarId: 4 } })
    expect(kindPayload('tema', { formulacion: 'x', pregunta: 'y' })).toEqual({ attrs: { formulacion: 'x', pregunta: 'y' } })
    expect(kindPayload('idea', { formulacion: 'x', importa: 'y' })).toEqual({ attrs: { formulacion: 'x', importa: 'y' } })
    expect(kindPayload('concepto', { formulacion: 'x', ejemplo: 'y' })).toEqual({ attrs: { formulacion: 'x', ejemplo: 'y' } })
    expect(kindPayload('simbolo', { significado: 'la espera', representa: 'Lena' })).toEqual({ attrs: { significado: 'la espera', representa: 'Lena' } })
    expect(kindPayload('nota', { notes: 'Apunte', sobre: '1' })).toEqual({ notes: 'Apunte', attrs: { sobre: 1 } })
    expect(kindPayload('sin_asignar', {})).toEqual({})
  })
  it('vaciar un campo lo quita; un valor no numérico no se guarda; el resto de attrs se conserva', () => {
    expect(kindPayload('lugar', { dentroDe: '' }, { dentroDe: 4, otro: 1 })).toEqual({ attrs: { otro: 1 } })
    expect(kindPayload('hito', { relato: 'abc' }, {})).toEqual({})
  })
})

describe('«+ Nueva ficha»', () => {
  const create = async (kind, fill, name = 'Algo') => {
    const onCreated = vi.fn()
    render(<NewCard bookId={3} cards={CARDS} kind={kind} onCreated={onCreated} />)
    fireEvent.change(screen.getByLabelText('Nombre de la ficha nueva'), { target: { value: name } })
    fill?.()
    fireEvent.click(screen.getByRole('button', { name: 'Crear ficha' }))
    await waitFor(() => expect(atlasApi.createEntity).toHaveBeenCalled())
    return onCreated
  }
  const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  it('símbolo: nombre + significado y representa; muestra cómo se añaden las citas, sin inventarlas', async () => {
    const onCreated = await create('simbolo', () => {
      expect(screen.getByText(NO_QUOTES_YET)).toBeTruthy()
      expect(screen.getByRole('region', { name: 'Citas donde aparece' })).toBeTruthy()
      type('Qué significa', 'La espera')
      type('Qué representa', 'Lena')
    }, 'faro')
    expect(atlasApi.createEntity).toHaveBeenCalledWith(3, { name: 'faro', kind: 'simbolo', attrs: { significado: 'La espera', representa: 'Lena' } })
    expect(atlasApi.addEvidence).not.toHaveBeenCalled()
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 70, name: 'faro' })))
  })
  it('personaje: rol, descripción y los campos de «Más detalles»', async () => {
    await create('personaje', () => { type('Rol en la historia', 'testigo'); type('Qué quiere', 'irse') }, 'Lena')
    expect(atlasApi.createEntity).toHaveBeenCalledWith(3, { name: 'Lena', kind: 'personaje', attrs: { rol: 'testigo', quiere: 'irse' } })
  })
  it('hito: fecha, posición en el relato como número y lugar como id numérico', async () => {
    await create('hito', () => { type('Fecha', '1931'); type('Posición en el relato', '2'); type('Dónde', '4') }, 'La partida')
    expect(atlasApi.createEntity).toHaveBeenCalledWith(3, { name: 'La partida', kind: 'hito', attrs: { fecha: '1931', relato: 2, lugarId: 4 } })
  })
  it('nota: el título es el nombre, el texto va en notes y «sobre» como id', async () => {
    await create('nota', () => { type('Texto', 'Revisar el final'); type('Sobre qué ficha trata', '1') }, 'Pendiente')
    expect(atlasApi.createEntity).toHaveBeenCalledWith(3, { name: 'Pendiente', kind: 'nota', notes: 'Revisar el final', attrs: { sobre: 1 } })
  })
  it('sin asignar: solo el nombre', async () => {
    const onCreated = await create('sin_asignar', null, 'Algo suelto')
    expect(atlasApi.createEntity).toHaveBeenCalledWith(3, { name: 'Algo suelto', kind: 'sin_asignar' })
    await waitFor(() => expect(onCreated).toHaveBeenCalled())
  })
  it('el selector de tipo cambia el formulario y sin nombre no se crea', () => {
    render(<NewCard bookId={3} cards={CARDS} kind="lugar" />)
    expect(screen.getByLabelText('Atmósfera')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tema' }))
    expect(screen.getByLabelText('La pregunta que plantea')).toBeTruthy()
    expect(screen.queryByLabelText('Atmósfera')).toBeNull()
    expect(screen.getByRole('button', { name: 'Crear ficha' }).disabled).toBe(true)
  })
})

describe('la ficha de un símbolo', () => {
  const faro = { id: 2, name: 'faro', kind: 'simbolo', stage: 'activa', version: 1, aliases: [], notes: '', attrs: { significado: 'La espera' } }
  it('muestra el significado y las citas antes de «Notas del autor», con las citas en una sola sección', async () => {
    const { container } = render(<MemoryRouter><EntityCard bookId={3} entity={faro} cards={CARDS} names={{}} /></MemoryRouter>)
    await screen.findByText(/el faro apagado/)
    const text = container.textContent
    const iMean = text.indexOf('Qué significa')
    const iCitas = text.indexOf('Citas')
    const iNotas = text.indexOf('Notas del autor')
    expect(iMean).toBeGreaterThan(-1)
    expect(iMean).toBeLessThan(iCitas)
    expect(iCitas).toBeLessThan(iNotas)
    expect(screen.getByText('Ancladas')).toBeTruthy()
    expect(screen.getByText('Menciones del texto')).toBeTruthy()
    expect(screen.queryByText('Dónde la nombra el texto')).toBeNull()
    expect(screen.queryByText('Citas ancladas')).toBeNull()
    expect(screen.getByRole('button', { name: 'Anclar' })).toBeTruthy()
    expect(container.querySelector('details.atlas-datos summary').textContent).toBe('Datos del Atlas')
    expect([...container.querySelectorAll('details > summary')].map((x) => x.textContent)).toContain('Más')
  })
  it('un campo se guarda al salir de él, como del autor', async () => {
    render(<MemoryRouter><EntityCard bookId={3} entity={faro} cards={CARDS} names={{}} /></MemoryRouter>)
    const f = await screen.findByLabelText('Qué representa')
    fireEvent.change(f, { target: { value: 'Lena' } })
    fireEvent.blur(f)
    await waitFor(() => expect(atlasApi.updateEntity).toHaveBeenCalledWith(3, 2, { attrs: { significado: 'La espera', representa: 'Lena' } }))
  })
})

describe('la tira de códigos del cajón', () => {
  it('sigue creando ficha + cita con el mismo payload, con el formulario único', async () => {
    const sel = { start: 0, end: 4, text: 'faro' }
    render(<CodeStrip book={3} writingId={9} selection={sel} cards={CARDS} code="simbolo" onCode={() => {}} onDone={() => {}} />)
    fireEvent.change(screen.getByLabelText('Qué significa'), { target: { value: 'la espera' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear y anclar' }))
    await waitFor(() => expect(atlasApi.addEvidence).toHaveBeenCalledWith(3, 'entities', 70, { writingId: 9, start: 0, end: 4, quote: 'faro' }))
    expect(atlasApi.createEntity).toHaveBeenCalledWith(3, { name: 'faro', kind: 'simbolo', attrs: { significado: 'la espera' } })
  })
  it('un hito del cajón guarda su lugar como id numérico', async () => {
    render(<CodeStrip book={3} writingId={9} selection={{ start: 0, end: 4, text: 'zarpa' }} cards={CARDS} code="hito" onCode={() => {}} onDone={() => {}} />)
    fireEvent.change(screen.getByLabelText('Dónde'), { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear y anclar' }))
    await waitFor(() => expect(atlasApi.createEntity).toHaveBeenCalledWith(3, { name: 'zarpa', kind: 'hito', attrs: { lugarId: 4 } }))
  })
})
