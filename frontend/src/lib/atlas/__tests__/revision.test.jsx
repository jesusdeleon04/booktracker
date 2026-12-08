// @vitest-environment jsdom
// Bloque 4: one shared revision per book. A change made anywhere (a card created in the inbox, a finding accepted, a
// milestone placed) reloads every view of the Atlas without reloading the page; views asking at once share one request.
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
const server = { cards: [] }
vi.mock('../../api', () => ({
  api: {
    get: vi.fn(async (url) => {
      if (url.endsWith('/footprint')) return { chapters: [{ writingId: 1, title: 'Uno' }], entities: server.cards.map((c, i) => ({ id: i + 1, name: c, kind: 'personaje', origin: 'author_written', counts: [1], total: 1 })) }
      if (url.endsWith('/entities')) return { entities: server.cards.map((c, i) => ({ id: i + 1, name: c })) }
      return {}
    }),
    post: vi.fn(async (url, body) => {
      if (url.endsWith('/entities')) server.cards.push(body.name)
      return { id: server.cards.length, name: body?.name, scan: { mentions: 1, writings: 1, of: 1, links: [] } }
    }),
    patch: vi.fn(async () => ({})),
    del: vi.fn(async () => ({})),
  },
}))

import { api } from '../../api'
import { atlasApi } from '../api'
import { bump, revisionOf, shared, useAtlasRevision } from '../revision'
import Footprint from '../../../components/atlas/Footprint'

afterEach(cleanup)

describe('una revisión compartida por libro', () => {
  it('cada cambio enviado por atlasApi la mueve; las lecturas no', async () => {
    const r0 = revisionOf(7)
    await atlasApi.entities(7)
    expect(revisionOf(7)).toBe(r0)
    await atlasApi.createEntity(7, { name: 'Lena', kind: 'personaje' })
    await atlasApi.finding(7, 1, 'accept')
    await atlasApi.place(7, 1, { axis: 'relato', where: 'inicio' })
    expect(revisionOf(7)).toBe(r0 + 3)
    expect(revisionOf(8)).toBe(0)                                   // other books are not disturbed
  })

  it('las vistas que piden lo mismo a la vez comparten una petición; un cambio la renueva', async () => {
    api.get.mockClear()
    await Promise.all([atlasApi.entities(9), atlasApi.entities(9), atlasApi.entities(9)])
    expect(api.get).toHaveBeenCalledTimes(1)
    bump(9)
    await atlasApi.entities(9)
    expect(api.get).toHaveBeenCalledTimes(2)
    const failing = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(1)
    await expect(shared(9, 'k', failing)).rejects.toThrow('x')
    await expect(shared(9, 'k', failing)).resolves.toBe(1)            // a failure is not kept
  })

  it('el hook re-renderiza al cambiar la revisión', () => {
    function Probe() {
      return <span>rev {useAtlasRevision(11)}</span>
    }
    render(<Probe />)
    expect(screen.getByText('rev 0')).toBeTruthy()
    act(() => bump(11))
    expect(screen.getByText('rev 1')).toBeTruthy()
  })

  it('crear una ficha la muestra en la huella sin recargar la página', async () => {
    server.cards = []
    render(<Footprint bookId={3} />)
    expect(await screen.findByText(/Ninguna ficha de este tipo/)).toBeTruthy()
    await act(async () => {
      await atlasApi.createEntity(3, { name: 'Lena', kind: 'personaje' })
    })
    expect(await screen.findByRole('button', { name: 'Lena' })).toBeTruthy()
  })
})
