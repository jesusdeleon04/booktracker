// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))

import { VOCAB, label, originLabel } from '../vocab'
import { CATEGORIES, categoryCounts, heptagram, spherePositions, starLayers, ticks } from '../sky'
import Cover from '../../../components/atlas/Cover'
import { EntityList } from '../../../components/atlas/Cards'
import { FindingsTray, filterFindings } from '../../../components/atlas/Trays'
import { OriginLegend } from '../../../components/atlas/Origin'

afterEach(cleanup)
const here = dirname(fileURLToPath(import.meta.url))
const JSON_VOCAB = JSON.parse(readFileSync(resolve(here, '../../../../../backend/services/atlas/vocab.json'), 'utf8'))

describe('vocab.js es vocab.json', () => {
  it('mismos campos, valores y etiquetas', () => {
    expect(VOCAB).toEqual(JSON_VOCAB)
  })
  it('etiquetas exactas en pantalla', () => {
    expect(label('origin', 'author_written')).toBe('Escrito por ti')
    expect(label('origin', 'generated_unconfirmed')).toBe('Generado · sin confirmar')
    expect(label('origin', 'generated_confirmed')).toBe('Confirmado por ti')
    expect(originLabel({ origin: 'generated_confirmed', authorFields: ['name'] })).toBe('Confirmado por ti · editado')
  })
})

describe('la carta celeste', () => {
  it('siete categorías, órbitas según lo que guardan', () => {
    expect(CATEGORIES).toHaveLength(7)
    const counts = categoryCounts({ byKind: { personaje: 40, lugar: 1, tema: 2, idea: 1 }, relations: 5 })
    expect(counts.personajes).toBe(40)
    expect(counts.temas).toBe(3)
    const pts = spherePositions(counts, 460)
    const p = Object.fromEntries(pts.map((x) => [x.key, x]))
    expect(p.personajes.orbit).toBeGreaterThan(p.lugares.orbit)
    expect(p.notas.orbit).toBeCloseTo(460 * 0.22)
    expect(heptagram(pts)).toHaveLength(7)
    expect(ticks(460).filter((t) => t.major)).toHaveLength(12)
    expect(starLayers(3)).toEqual(starLayers(3))
  })

  it('el buzón rápido guarda una nota', async () => {
    const onInbox = vi.fn(async () => {})
    render(<MemoryRouter><Cover base="/atlas" title="La obra" counts={{ personajes: 2 }} onInbox={onInbox} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'Personajes: 2 fichas' }).getAttribute('href')).toBe('/atlas/fichas?cat=personajes')
    // sin paneles de resumen ni de origen: los objetos de la carta son los botones
    expect(screen.queryByText('Resumen de la obra')).toBeNull()
    expect(screen.queryByLabelText('Origen de cada dato')).toBeNull()
    fireEvent.change(screen.getByLabelText(/Buzón rápido/), { target: { value: 'la hermana que no aparece' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await screen.findByText(/espera en Notas/i)
    expect(onInbox).toHaveBeenCalledWith('la hermana que no aparece')
  })
})

describe('origen visible y bandeja', () => {
  it('la leyenda y cada fila dicen de dónde viene el dato', () => {
    render(<OriginLegend />)
    expect(screen.getByText('Escrito por ti')).toBeTruthy()
    expect(screen.getByText('Generado · sin confirmar')).toBeTruthy()
    expect(screen.getByText('Confirmado por ti')).toBeTruthy()
    cleanup()
    render(<EntityList entities={[{ id: 1, name: 'Rosa', kind: 'personaje', stage: 'activa', origin: 'generated_unconfirmed', syncState: 'orphan' }]} />)
    expect(screen.getByText('Generado · sin confirmar')).toBeTruthy()
    expect(screen.getByText('Sin escrito de origen')).toBeTruthy()
  })

  it('filtros y acciones de la bandeja', () => {
    const entities = { 1: { origin: 'author_written' }, 2: { origin: 'generated_unconfirmed' } }
    const findings = [
      { id: 10, code: 'desaparece', method: 'estadistica', severity: 'sugerencia', message: 'Rosa falta', entityIds: [1], evidence: [{ quote: 'Rosa se fue.' }], status: 'nuevo' },
      { id: 11, code: 'posible_alias', method: 'heuristica', severity: 'sugerencia', message: 'Pepe y José', entityIds: [2], evidence: [], status: 'nuevo' },
    ]
    expect(filterFindings(findings, 'mio', entities).map((f) => f.id)).toEqual([10])
    expect(filterFindings(findings, 'sin', entities).map((f) => f.id)).toEqual([11])
    const onAct = vi.fn()
    render(<FindingsTray findings={findings} entities={entities} onAct={onAct} />)
    expect(screen.getByText('estadística')).toBeTruthy()
    expect(screen.getByText(/Rosa se fue\./)).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Descartar' })[0])
    expect(onAct).toHaveBeenCalledWith(findings[0], 'dismiss')
    fireEvent.click(screen.getByRole('button', { name: 'Sin confirmar' }))
    expect(screen.queryByText('Rosa falta')).toBeNull()
  })
})

import { classifyOpenError } from '../status'
import { countLabel } from '../../../components/atlas/Cover'

describe('por qué no se abre un Atlas (fallo del 8 de diciembre)', () => {
  const e404 = Object.assign(new Error('x'), { status: 404 })
  const e500 = Object.assign(new Error('x'), { status: 500 })
  it('libro ajeno: el servidor tiene el Atlas y dice 404', async () => {
    expect(await classifyOpenError(e404, async () => ({}))).toBe('missing')
  })
  it('servidor sin reiniciar: tampoco conoce /api/atlas/vocab', async () => {
    expect(await classifyOpenError(e404, async () => { throw e404 })).toBe('stale')
  })
  it('error de red o del servidor', async () => {
    expect(await classifyOpenError(e500)).toBe('error')
    expect(await classifyOpenError(Object.assign(new Error('x'), { status: 0 }))).toBe('error')
  })
  it('una categoría vacía invita en vez de mostrar un cero', () => {
    expect(countLabel('personajes', 0)).toBe('aún sin fichas · añadir')
    expect(countLabel('relaciones', 3)).toBe('3 vínculos')
  })
})
