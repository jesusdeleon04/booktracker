// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import CartaAbierta from '../../pages/pareja/CartaAbierta'
import { parejaApi } from '../pareja/api'
import { A } from '../pareja/album'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const letter = (over) => ({ id: 1, status: 'sent', mine: true, read: true, subject: 'asunto', excerpt: '', authorName: 'Ana', sentAt: '2026-05-02T10:00:00Z', stationery: 'marfil', seal: 'lacre', ...over })
const draw = (data = { status: 'active' }) => render(<MemoryRouter><CartaAbierta data={data} /></MemoryRouter>)

describe('Eros · el escritorio de cartas', () => {
  it('pega al libro solo lo enviado, por referencia', async () => {
    vi.spyOn(parejaApi, 'letters').mockResolvedValue([letter(), letter({ id: 2, status: 'draft', sentAt: null, subject: 'a medias' })])
    vi.spyOn(parejaApi, 'sheets').mockResolvedValue({ available: true, pages: [], chapters: [] })
    const paste = vi.spyOn(parejaApi, 'paste').mockResolvedValue({ id: 9 })
    draw()
    const buttons = await screen.findAllByRole('button', { name: A.paste })
    expect(buttons).toHaveLength(1)
    fireEvent.click(buttons[0])
    fireEvent.click(await screen.findByRole('button', { name: 'Sobre plegado' }))
    fireEvent.click(screen.getAllByRole('button', { name: A.paste }).at(-1))
    await vi.waitFor(() => expect(paste).toHaveBeenCalledWith(expect.objectContaining({ refKind: 'letter', refId: 1, fixStyle: 'sobre' })))
  })

  it('con el libro cerrado no ofrece escribir ni pegar', async () => {
    vi.spyOn(parejaApi, 'letters').mockResolvedValue([letter()])
    draw({ status: 'closed' })
    await screen.findByRole('link', { name: /asunto/ })
    expect(screen.queryByRole('button', { name: A.paste })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Escribir una carta' })).toBeNull()
  })
})
