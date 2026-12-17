// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ReaderPoets from '../../components/social/ReaderPoets'
import { socialApi } from '../social'
import { useStore } from '../../store/useStore'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const show = (social = true) => {
  useStore.setState({ authRequired: social })
  return render(
    <MemoryRouter>
      <ReaderPoets />
    </MemoryRouter>,
  )
}
const bea = { kind: 'user', id: 3, username: 'bea', name: 'Bea Poeta', avatar: null, poemCount: 2, followers: 1, following: 'none', relationship: 'none' }

describe('Poetas de Lectio in Poesía', () => {
  it('lists readers with their followers, and following updates the count', async () => {
    vi.spyOn(socialApi, 'poets').mockResolvedValue([bea])
    vi.spyOn(socialApi, 'follow').mockResolvedValue({ state: 'active' })
    show()
    expect(await screen.findByText('Bea Poeta')).toBeTruthy()
    expect(screen.getByText('1 seguidor')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /seguir/i }))
    await waitFor(() => expect(screen.getByText('2 seguidores')).toBeTruthy())
    expect(screen.getByRole('button', { name: /siguiendo/i })).toBeTruthy()
  })

  it('stays visible with no published poems, and says how to appear', async () => {
    vi.spyOn(socialApi, 'poets').mockResolvedValue([])
    show()
    expect(await screen.findByText(/nadie ha publicado/i)).toBeTruthy()
    expect(screen.getByRole('link', { name: /publicar un poema/i }).getAttribute('href')).toBe('/estudio')
  })

  it('says so when they cannot be fetched', async () => {
    vi.spyOn(socialApi, 'poets').mockRejectedValue(new Error('boom'))
    show()
    expect(await screen.findByText(/no hemos podido traer/i)).toBeTruthy()
  })

  it('does not exist without accounts', () => {
    const spy = vi.spyOn(socialApi, 'poets')
    const { container } = show(false)
    expect(container.firstChild).toBeNull()
    expect(spy).not.toHaveBeenCalled()
  })
})
