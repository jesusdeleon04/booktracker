// @vitest-environment jsdom
// Capacidades del servidor: en el servicio publicado (Render) el análisis pesado y Gemini están apagados; la interfaz
// explica por qué en lugar de ofrecer los botones, y lo manual (familias a mano, fichas) sigue a la vista.
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({
  atlasApi: { capabilities: vi.fn(), config: vi.fn(), families: vi.fn(), putConfig: vi.fn(), suggestFamily: vi.fn() },
}))

import { atlasApi } from '../api'
import { LOCAL_ONLY_MESSAGE, isAnalysisDisabled, resetCapabilities } from '../capabilities'
import Cover from '../../../components/atlas/Cover'
import GeminiDraft from '../../../components/atlas/GeminiDraft'
import Families from '../../../components/atlas/Families'

const OFF = { heavyAnalysis: false, gemini: false, message: LOCAL_ONLY_MESSAGE }
const ON = { heavyAnalysis: true, gemini: true, message: LOCAL_ONLY_MESSAGE }
const COUNTS = { personajes: 0, relaciones: 0 }

beforeEach(() => {
  resetCapabilities()
  atlasApi.config.mockResolvedValue({ families: [] })
  atlasApi.families.mockResolvedValue({ families: [] })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const cover = () => render(<MemoryRouter><Cover title="Obra" counts={COUNTS} analyzed={false} onAnalyze={() => {}} onOpen={() => {}} onInbox={() => {}} /></MemoryRouter>)

describe('capacidades apagadas (versión publicada)', () => {
  it('la portada explica en vez de ofrecer «Leer libro»', async () => {
    atlasApi.capabilities.mockResolvedValue(OFF)
    cover()
    expect(await screen.findByText(LOCAL_ONLY_MESSAGE)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Leer libro' })).toBeNull()
  })

  it('el botón de Gemini se sustituye por el aviso', async () => {
    atlasApi.capabilities.mockResolvedValue(OFF)
    render(<GeminiDraft label="Analizar símbolo con Gemini" run={vi.fn()} renderResult={() => null} />)
    expect(await screen.findByText(LOCAL_ONLY_MESSAGE)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Analizar símbolo con Gemini' })).toBeNull()
  })

  it('las familias no leen el texto, pero se pueden crear a mano', async () => {
    atlasApi.capabilities.mockResolvedValue(OFF)
    render(<MemoryRouter><Families bookId={1} cards={[]} /></MemoryRouter>)
    expect(await screen.findByText(LOCAL_ONLY_MESSAGE)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Sugerir borrador' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Nueva familia' })).toBeTruthy()
    expect(atlasApi.families).not.toHaveBeenCalled()
  })
})

describe('capacidades encendidas (local)', () => {
  it('muestra «Leer libro» y el botón de Gemini', async () => {
    atlasApi.capabilities.mockResolvedValue(ON)
    cover()
    expect(await screen.findByRole('button', { name: 'Leer libro' })).toBeTruthy()
    cleanup()
    render(<GeminiDraft label="Analizar símbolo con Gemini" run={vi.fn()} renderResult={() => null} />)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Analizar símbolo con Gemini' })).toBeTruthy())
  })

  it('si el servidor no responde, los botones se quedan como estaban', async () => {
    atlasApi.capabilities.mockRejectedValue(new Error('x'))
    cover()
    expect(await screen.findByRole('button', { name: 'Leer libro' })).toBeTruthy()
  })
})

it('reconoce el aviso controlado del servidor', () => {
  expect(isAnalysisDisabled({ status: 503, payload: { ok: false, code: 'analysis_disabled' } })).toBe(true)
  expect(isAnalysisDisabled({ status: 500, payload: null })).toBe(false)
})
