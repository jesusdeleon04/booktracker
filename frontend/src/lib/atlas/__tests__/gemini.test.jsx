// @vitest-environment jsdom
// Gemini (optional, on demand): a draft marked as unconfirmed, with literal quotes; nothing is asked until the author
// presses the button, a missing key is only a message, and nothing is saved without «Aceptar».
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({ atlasApi: {} }))

import GeminiDraft, { ResonanceResult, SymbolResult, symbolDraftText } from '../../../components/atlas/GeminiDraft'

afterEach(cleanup)

const SYMBOL = {
  funcionSimbolica: 'Marca el paso entre vigilia y sueño.',
  evolucion: [{ tramo: 'Capítulo 1', cambio: 'Aparece soñando.', quote: 'Aedo soñó con el mar aquella noche.' }],
  conexiones: [{ ficha: 'Lena', motivo: 'Comparten escena.', quote: '—Aedo, despierta —dijo Lena.' }],
  citas: [{ quote: 'Aedo soñó con el mar aquella noche.', chapter: 'Capítulo 1 · Uno' }],
}

describe('GeminiDraft', () => {
  it('asks nothing until the button is pressed, then shows an unconfirmed draft with its quotes', async () => {
    const run = vi.fn(async () => ({ status: 'ok', model: 'gemini-2.5-flash-lite', discarded: 1, result: SYMBOL }))
    render(<GeminiDraft label="Analizar símbolo con Gemini" run={run} renderResult={SymbolResult} />)
    expect(run).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Analizar símbolo con Gemini' }))
    const draft = await screen.findByLabelText('Borrador de Gemini')
    expect(run).toHaveBeenCalledTimes(1)
    expect(draft.textContent).toContain('sin confirmar')
    expect(draft.textContent).toContain('Marca el paso entre vigilia y sueño.')
    expect(draft.textContent).toContain('Aedo soñó con el mar aquella noche.')
    expect(draft.textContent).toContain('1 cita devuelta no era literal y se descartó.')
  })

  it('a missing key or a rate limit is only a message', async () => {
    const run = vi.fn(async () => ({ status: 'limite', message: 'Gemini ha alcanzado su límite de uso (429).' }))
    render(<GeminiDraft label="Leer el eco con Gemini" run={run} renderResult={ResonanceResult} />)
    fireEvent.click(screen.getByRole('button', { name: 'Leer el eco con Gemini' }))
    expect(await screen.findByText(/límite de uso/)).toBeTruthy()
    expect(screen.queryByLabelText('Borrador de Gemini')).toBeNull()
  })

  it('«Reanalizar» forces a new reading, a cached answer says so, and it is not offered without a key', async () => {
    const run = vi.fn(async () => ({ status: 'ok', model: 'm', discarded: 0, fromCache: true, truncated: true, result: SYMBOL }))
    render(<GeminiDraft label="Analizar símbolo con Gemini" run={run} renderResult={SymbolResult} />)
    fireEvent.click(screen.getByRole('button', { name: 'Analizar símbolo con Gemini' }))
    const draft = await screen.findByLabelText('Borrador de Gemini')
    expect(run).toHaveBeenLastCalledWith({ force: false })
    expect(draft.textContent).toContain('Leído de la caché local')
    expect(draft.textContent).toContain('primeros capítulos')
    fireEvent.click(screen.getByRole('button', { name: 'Reanalizar' }))
    await waitFor(() => expect(run).toHaveBeenCalledTimes(2))
    expect(run).toHaveBeenLastCalledWith({ force: true })
    cleanup()
    render(<GeminiDraft label="Analizar" run={async () => ({ status: 'desactivado', available: false, message: 'Desactivado.' })} renderResult={SymbolResult} />)
    fireEvent.click(screen.getByRole('button', { name: 'Analizar' }))
    await screen.findByText('Desactivado.')
    expect(screen.queryByRole('button', { name: 'Reanalizar' })).toBeNull()
  })

  it('a failed request does not break the view', async () => {
    render(<GeminiDraft label="Analizar" run={async () => { throw new Error('sin red') }} renderResult={SymbolResult} />)
    fireEvent.click(screen.getByRole('button', { name: 'Analizar' }))
    expect(await screen.findByText('sin red')).toBeTruthy()
  })

  it('only «Aceptar en mis notas» hands the draft over; «Descartar» saves nothing', async () => {
    const onAccept = vi.fn(async () => {})
    const run = async () => ({ status: 'ok', model: 'm', discarded: 0, result: SYMBOL })
    render(<GeminiDraft label="Analizar" run={run} renderResult={SymbolResult} onAccept={onAccept} />)
    fireEvent.click(screen.getByRole('button', { name: 'Analizar' }))
    await screen.findByLabelText('Borrador de Gemini')
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(onAccept).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Analizar' }))
    await screen.findByLabelText('Borrador de Gemini')
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar en mis notas' }))
    await waitFor(() => expect(onAccept).toHaveBeenCalledWith(SYMBOL))
    expect(symbolDraftText(SYMBOL)).toContain('[Borrador de Gemini, aceptado por mí]')
  })

  it('the resonance reading shows the echo type, the tension axis and the literal evidence', async () => {
    const out = { status: 'ok', model: 'm', discarded: 0, result: { tipoEco: 'ausencia_significativa', ejeDeTension: 'Presencia frente a silencio.',
      evidenciaLiteral: [{ quote: 'El pueblo dormía.', chapter: 'Capítulo 2 · Dos' }] } }
    render(<GeminiDraft label="Leer el eco con Gemini" run={async () => out} renderResult={ResonanceResult} />)
    fireEvent.click(screen.getByRole('button', { name: 'Leer el eco con Gemini' }))
    const draft = await screen.findByLabelText('Borrador de Gemini')
    expect(draft.textContent).toContain('Ausencia significativa')
    expect(draft.textContent).toContain('Presencia frente a silencio.')
    expect(draft.textContent).toContain('El pueblo dormía.')
    expect(screen.queryByRole('button', { name: 'Aceptar en mis notas' })).toBeNull()
  })
})
