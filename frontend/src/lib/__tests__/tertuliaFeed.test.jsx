// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FeedItem from '../../components/social/FeedItem'
import ReportDialog from '../../components/social/ReportDialog'
import PublicationCard from '../../components/social/PublicationCard'
import { FORMATS, feedApi } from '../social'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const pub = {
  id: 7, title: 'Ante el mar', preview: 'Sal en la boca', kind: 'poema', public: true, audience: 'friends', publishedAt: '2026-12-01T10:00:00Z',
  author: { id: 3, name: 'Bea Poeta', username: 'bea' }, reasons: ['Sigues a su autor', 'Os une: Poesía'],
}
const wrap = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('feeds of the Tertulia', () => {
  it('every item says why it is there', () => {
    wrap(<FeedItem pub={pub} />)
    expect(screen.getByText(/Sigues a su autor · Os une: Poesía/)).toBeTruthy()
  })

  it('«No me interesa» hides the item and tells the server', async () => {
    vi.spyOn(feedApi, 'hide').mockResolvedValue({ hidden: true })
    const onGone = vi.fn()
    wrap(<FeedItem pub={pub} onGone={onGone} />)
    fireEvent.click(screen.getByLabelText('Más opciones'))
    fireEvent.click(screen.getByRole('menuitem', { name: /no me interesa/i }))
    await waitFor(() => expect(onGone).toHaveBeenCalledWith(pub))
    expect(feedApi.hide).toHaveBeenCalledWith(7)
  })

  it('muting is offered with the author\'s name', async () => {
    vi.spyOn(feedApi, 'mute').mockResolvedValue({ muted: true })
    wrap(<FeedItem pub={pub} />)
    fireEvent.click(screen.getByLabelText('Más opciones'))
    fireEvent.click(screen.getByRole('menuitem', { name: /silenciar a bea poeta/i }))
    await waitFor(() => expect(feedApi.mute).toHaveBeenCalledWith(3))
  })

  it('a report needs a reason before it can be sent', async () => {
    vi.spyOn(feedApi, 'reasons').mockResolvedValue([{ key: 'spam', label: 'Es spam o publicidad' }, { key: 'otro', label: 'Otro motivo' }])
    vi.spyOn(feedApi, 'report').mockResolvedValue({ reported: true })
    const onClose = vi.fn()
    render(<ReportDialog open onClose={onClose} publicationId={7} />)
    const send = await screen.findByRole('button', { name: /enviar denuncia/i })
    expect(send.disabled).toBe(true)
    fireEvent.click(await screen.findByRole('radio', { name: /spam/i }))
    expect(send.disabled).toBe(false)
    fireEvent.click(send)
    await waitFor(() => expect(feedApi.report).toHaveBeenCalledWith({ publicationId: 7, reason: 'spam', note: '' }))
  })

  it('formats are labelled and the card shows its format', () => {
    expect(Object.keys(FORMATS)).toEqual(['escrito', 'poema', 'resena', 'carta', 'momento'])
    wrap(<PublicationCard pub={{ ...pub, kind: 'carta' }} />)
    expect(screen.getByText(FORMATS.carta.label)).toBeTruthy()
  })
})
