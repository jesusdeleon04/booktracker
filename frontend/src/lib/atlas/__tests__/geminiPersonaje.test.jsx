// @vitest-environment jsdom
// «Analizar personaje con Gemini»: an unconfirmed draft in five blocks; each one is accepted, edited or discarded by the
// author, and accepting only goes through the card's usual endpoints, appending to her notes and never replacing them.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../api', () => ({
  atlasApi: { geminiCharacter: vi.fn(), addAlias: vi.fn(), createRelation: vi.fn(), updateEntity: vi.fn(), entity: vi.fn() },
}))

import { atlasApi } from '../api'
import CharacterGemini from '../../../components/atlas/CharacterGemini'

const RESULT = {
  alias: [{ form: 'el soñador', quote: 'El soñador caminó hasta el muelle.', chapter: 'Capítulo 1 · Uno' }],
  sintesisDeRol: 'Aparece soñando y guía la escena.',
  citasDelRol: [{ quote: 'Aedo soñó con el mar.', chapter: 'Capítulo 1 · Uno' }],
  rasgos: [{ rasgo: 'Sueña despierto.', quote: 'Aedo soñó con el mar.', chapter: 'Capítulo 1 · Uno' }],
  relaciones: [{ ficha: 'Lena', fichaId: 7, tipo: 'coaparece', motivo: 'Comparten escena.', quote: '—Aedo, despierta —dijo Lena.', chapter: 'Capítulo 2 · Dos' }],
  evolucion: [{ tramo: 'Capítulo 2', cambio: 'Despierta.', quote: '—Aedo, despierta —dijo Lena.', chapter: 'Capítulo 2 · Dos' }],
}
const ENTITY = { id: 3, name: 'Aedo', kind: 'personaje', notes: 'Mis notas.' }

async function open(out = { status: 'ok', model: 'gemini-3.5-flash-lite', discarded: 0, result: RESULT }) {
  atlasApi.geminiCharacter.mockResolvedValue(out)
  render(<CharacterGemini bookId={1} entity={ENTITY} />)
  expect(atlasApi.geminiCharacter).not.toHaveBeenCalled() // nothing is asked until the button is pressed
  fireEvent.click(screen.getByRole('button', { name: 'Analizar personaje con Gemini' }))
  return screen.findByLabelText('Borrador de Gemini')
}

beforeEach(() => {
  vi.clearAllMocks()
  atlasApi.entity.mockResolvedValue({ ...ENTITY })
  atlasApi.addAlias.mockResolvedValue({})
  atlasApi.createRelation.mockResolvedValue({})
  atlasApi.updateEntity.mockResolvedValue({})
})
afterEach(cleanup)

describe('CharacterGemini', () => {
  it('shows the five blocks as an unconfirmed draft with their literal quotes', async () => {
    const draft = await open()
    const t = draft.textContent
    expect(t).toContain('sin confirmar')
    for (const s of ['el soñador', 'Aparece soñando y guía la escena.', 'Sueña despierto.', 'Lena', 'Coaparece', 'Despierta.', 'Aedo soñó con el mar.', '—Aedo, despierta —dijo Lena.']) expect(t.toLowerCase()).toContain(s.toLowerCase())
    expect(atlasApi.addAlias).not.toHaveBeenCalled()
    expect(atlasApi.updateEntity).not.toHaveBeenCalled()
  })

  it('accepting an alias adds it as «otro nombre» and nothing else', async () => {
    const draft = await open()
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Aceptar' })[0])
    await waitFor(() => expect(atlasApi.addAlias).toHaveBeenCalledWith(1, 3, 'el soñador'))
    expect(atlasApi.updateEntity).not.toHaveBeenCalled()
    expect(atlasApi.createRelation).not.toHaveBeenCalled()
  })

  it('an alias can be edited before it is accepted', async () => {
    const draft = await open()
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Editar' })[0])
    fireEvent.change(screen.getByLabelText('Editar el otro nombre'), { target: { value: 'el durmiente' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lo editado' }))
    await waitFor(() => expect(atlasApi.addAlias).toHaveBeenCalledWith(1, 3, 'el durmiente'))
  })

  it('accepting a relation creates it as hers; the type can be changed first', async () => {
    const draft = await open()
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Editar' })[3]) // alias, rol, rasgos, relación
    fireEvent.change(screen.getByLabelText('Tipo de relación con Lena'), { target: { value: 'afecto' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lo editado' }))
    await waitFor(() => expect(atlasApi.createRelation).toHaveBeenCalledWith(1, expect.objectContaining({ sourceId: 3, targetId: 7, type: 'afecto' })))
  })

  it('accepting a text block fills the card\'s EMPTY field with the plain text and leaves her notes alone', async () => {
    const draft = await open()
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Aceptar' })[1]) // the role block
    await waitFor(() => expect(atlasApi.updateEntity).toHaveBeenCalledTimes(1))
    expect(atlasApi.updateEntity).toHaveBeenCalledWith(1, 3, { attrs: { rol: 'Aparece soñando y guía la escena.' } })
    expect(await screen.findByText(/Escrito en «Rol en la historia»/)).toBeTruthy()
  })

  it('keeps the other fields of attrs when it fills one', async () => {
    atlasApi.entity.mockResolvedValue({ ...ENTITY, attrs: { quiere: 'Llegar al mar.' } })
    const draft = await open()
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Aceptar' })[4]) // evolution (alias, rol, rasgos, relación, evolución)
    await waitFor(() => expect(atlasApi.updateEntity).toHaveBeenCalledTimes(1))
    expect(atlasApi.updateEntity.mock.calls[0][2]).toEqual({ attrs: { quiere: 'Llegar al mar.', cambia: 'Capítulo 2: Despierta.' } })
  })

  it('if the field already has her text it appends to her notes (never replaces), marked as Gemini\'s with the quote', async () => {
    atlasApi.entity.mockResolvedValue({ ...ENTITY, attrs: { rol: 'Testigo.' } })
    const draft = await open()
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Aceptar' })[1])
    await waitFor(() => expect(atlasApi.updateEntity).toHaveBeenCalledTimes(1))
    const [book, id, body] = atlasApi.updateEntity.mock.calls[0]
    expect([book, id]).toEqual([1, 3])
    expect(body.attrs).toBeUndefined()
    expect(body.notes.startsWith('Mis notas.\n\n')).toBe(true)
    expect(body.notes).toContain('[Borrador de Gemini, aceptado por mí]')
    expect(body.notes).toContain('Rol: Aparece soñando y guía la escena.')
    expect(body.notes).toContain('«Aedo soñó con el mar.»')
  })

  it('a locked card, or notes that are hers, are never touched: the field is taken, so nothing is saved', async () => {
    for (const extra of [{ locked: true }, { authorFields: ['notes'] }]) {
      vi.clearAllMocks()
      atlasApi.entity.mockResolvedValue({ ...ENTITY, attrs: { rol: 'Testigo.' }, ...extra })
      atlasApi.updateEntity.mockResolvedValue({})
      const draft = await open()
      fireEvent.click(within(draft).getAllByRole('button', { name: 'Aceptar' })[1])
      expect(await screen.findByText(/no se ha cambiado nada/)).toBeTruthy()
      expect(atlasApi.updateEntity).not.toHaveBeenCalled()
      cleanup()
    }
  })

  it('an empty field is filled even on a locked card (it is empty, and she pressed Aceptar), without touching anything else', async () => {
    atlasApi.entity.mockResolvedValue({ ...ENTITY, locked: true, authorFields: ['notes'], attrs: { descripcion: 'Mía.' } })
    const draft = await open()
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Aceptar' })[1])
    await waitFor(() => expect(atlasApi.updateEntity).toHaveBeenCalledWith(1, 3, { attrs: { descripcion: 'Mía.', rol: 'Aparece soñando y guía la escena.' } }))
  })

  it('an edited text block goes where she edits it, marked when it ends up in the notes', async () => {
    atlasApi.entity.mockResolvedValue({ ...ENTITY, attrs: { rol: 'Testigo.' } })
    const draft = await open()
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Editar' })[1])
    fireEvent.change(screen.getByLabelText('Editar la propuesta'), { target: { value: 'Mi versión.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar lo editado' }))
    await waitFor(() => expect(atlasApi.updateEntity).toHaveBeenCalled())
    expect(atlasApi.updateEntity.mock.calls[0][2].notes).toContain('[Borrador de Gemini, aceptado por mí]\nMi versión.')
  })

  it('uses the notes as they are now, so text she wrote meanwhile is kept, and does not repeat a block', async () => {
    atlasApi.entity.mockResolvedValue({ ...ENTITY, attrs: { descripcion: 'Alta.' }, notes: 'Mis notas.\nY lo que escribí después.' })
    const draft = await open()
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Aceptar' })[2]) // traits
    await waitFor(() => expect(atlasApi.updateEntity).toHaveBeenCalled())
    expect(atlasApi.updateEntity.mock.calls[0][2].notes.startsWith('Mis notas.\nY lo que escribí después.\n\n')).toBe(true)
  })

  it('discarding a block saves nothing and removes it; a conflict is only a message', async () => {
    atlasApi.addAlias.mockRejectedValue(new Error('Esa ficha ya se llama así.'))
    const draft = await open()
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Descartar' })[1]) // the role block
    expect(screen.queryByText('Aparece soñando y guía la escena.')).toBeNull()
    expect(atlasApi.updateEntity).not.toHaveBeenCalled()
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Aceptar' })[0])
    expect(await screen.findByText('Esa ficha ya se llama así.')).toBeTruthy()
  })

  it('«Reanalizar» asks again forcing a new reading; the first press does not force', async () => {
    const draft = await open({ status: 'ok', model: 'm', discarded: 0, fromCache: true, result: RESULT })
    expect(atlasApi.geminiCharacter).toHaveBeenLastCalledWith(1, 3, { force: false })
    expect(draft.textContent).toContain('Leído de la caché local')
    fireEvent.click(screen.getByRole('button', { name: 'Reanalizar' }))
    await waitFor(() => expect(atlasApi.geminiCharacter).toHaveBeenCalledTimes(2))
    expect(atlasApi.geminiCharacter).toHaveBeenLastCalledWith(1, 3, { force: true })
  })

  it('says how many anchored quotes were sent and offers to expand to the whole chapter, explicitly', async () => {
    const draft = await open({ status: 'ok', model: 'm', discarded: 0, scope: 'citas', quotesSent: 3, quotesTotal: 5, result: RESULT })
    expect(screen.getByText(/Se enviaron 3 de 5 citas que anclaste/).textContent).toContain('No se envió ningún capítulo')
    expect(draft).toBeTruthy()
    atlasApi.geminiCharacter.mockResolvedValue({ status: 'ok', model: 'm', discarded: 0, scope: 'capitulo', chapters: [{}, {}], result: RESULT })
    fireEvent.click(screen.getByRole('button', { name: 'Ampliar al capítulo completo' }))
    await waitFor(() => expect(atlasApi.geminiCharacter).toHaveBeenLastCalledWith(1, 3, { force: false, scope: 'capitulo' }))
    expect(await screen.findByText(/texto completo de 2 capítulos/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Ampliar al capítulo completo' })).toBeNull()
  })

  it('shows the specific message of the server for each failure and for a card without anchored quotes', async () => {
    for (const [status, message] of [
      ['limite', 'Gemini ha alcanzado su cuota de uso (429).'],
      ['modelo', 'Gemini rechazó el modelo configurado (404).'],
      ['clave', 'Gemini no aceptó la clave.'],
      ['sin_citas', 'Esta ficha no tiene citas ancladas por ti.'],
    ]) {
      cleanup()
      atlasApi.geminiCharacter.mockResolvedValue({ status, available: true, message, scope: 'citas', quotesSent: 0, quotesTotal: 0, result: null })
      render(<CharacterGemini bookId={1} entity={ENTITY} />)
      fireEvent.click(screen.getByRole('button', { name: 'Analizar personaje con Gemini' }))
      expect(await screen.findByText(message)).toBeTruthy()
      expect(screen.queryByText(/No se pudo completar el análisis/)).toBeNull()
      expect(screen.getByRole('button', { name: 'Ampliar al capítulo completo' })).toBeTruthy()
    }
  })

  it('a partial reading says so, and without a key there is no «Reanalizar»', async () => {
    const draft = await open({ status: 'ok', model: 'm', discarded: 0, partial: true, result: RESULT })
    expect(draft.textContent).toContain('Lectura parcial')
    cleanup()
    atlasApi.geminiCharacter.mockResolvedValue({ status: 'sin_clave', available: false, message: 'Falta GEMINI_API_KEY.' })
    render(<CharacterGemini bookId={1} entity={ENTITY} />)
    fireEvent.click(screen.getByRole('button', { name: 'Analizar personaje con Gemini' }))
    expect(await screen.findByText(/Falta GEMINI_API_KEY/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reanalizar' })).toBeNull()
  })

  it('works the same in the editor\'s drawer variant', async () => {
    atlasApi.geminiCharacter.mockResolvedValue({ status: 'ok', model: 'm', discarded: 0, result: RESULT })
    render(<CharacterGemini bookId={1} entity={ENTITY} variant="drawer" />)
    fireEvent.click(screen.getByRole('button', { name: 'Analizar personaje con Gemini' }))
    const draft = await screen.findByLabelText('Borrador de Gemini')
    fireEvent.click(within(draft).getAllByRole('button', { name: 'Aceptar' })[0])
    await waitFor(() => expect(atlasApi.addAlias).toHaveBeenCalledWith(1, 3, 'el soñador'))
  })

  it('without a key or at a rate limit it is only a message', async () => {
    atlasApi.geminiCharacter.mockResolvedValue({ status: 'limite', message: 'Gemini ha alcanzado su límite de uso (429).' })
    render(<CharacterGemini bookId={1} entity={ENTITY} />)
    fireEvent.click(screen.getByRole('button', { name: 'Analizar personaje con Gemini' }))
    expect(await screen.findByText(/límite de uso/)).toBeTruthy()
    expect(screen.queryByLabelText('Borrador de Gemini')).toBeNull()
  })
})
