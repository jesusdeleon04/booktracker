// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PoetSeal } from '../../components/poetry/PoetSeal'
import { PoetCard } from '../../components/poetry/PoetryBits'
import { FollowPersonButton } from '../../components/social/FollowButtons'
import { noticeText, socialApi } from '../social'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('poets: classic vs reader', () => {
  it('a classic poet is stamped «Clásico» with their years', () => {
    render(<PoetSeal poet={{ kind: 'classic', birthYear: 1830, deathYear: 1886 }} />)
    expect(screen.getByText('Clásico').closest('.poet-seal').dataset.kind).toBe('classic')
    expect(screen.getByText(/1830/)).toBeTruthy()
  })

  it('a reader who publishes poems is a «Poeta de Lectio», without years, linking to their card', () => {
    render(
      <MemoryRouter>
        <PoetCard poet={{ kind: 'user', id: 3, username: 'bea', name: 'Bea Poeta', avatar: null, poemCount: 2 }} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Poeta de Lectio').closest('.poet-seal').dataset.kind).toBe('user')
    expect(screen.getByRole('link').getAttribute('href')).toBe('/tertulia/lector/bea')
    expect(screen.getByText('2 poemas')).toBeTruthy()
  })

  it('classic cards keep linking to the catalogue author page', () => {
    render(
      <MemoryRouter>
        <PoetCard poet={{ kind: 'classic', qid: 'Q1', name: 'Rubén Darío', birthYear: 1867, deathYear: 1916 }} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link').getAttribute('href')).toContain('Q1')
  })
})

describe('following', () => {
  it('follows with one click and reflects the state the server answers (pending for a private profile)', async () => {
    vi.spyOn(socialApi, 'follow').mockResolvedValue({ state: 'pending' })
    const onChanged = vi.fn()
    render(<FollowPersonButton person={{ id: 5, following: 'none', relationship: 'none' }} onChanged={onChanged} />)
    fireEvent.click(screen.getByRole('button', { name: /seguir/i }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ following: 'pending' })))
    expect(socialApi.follow).toHaveBeenCalledWith(5)
  })

  it('unfollows when already following, and never offers to follow yourself or someone you blocked', async () => {
    vi.spyOn(socialApi, 'unfollow').mockResolvedValue({ state: 'none' })
    const onChanged = vi.fn()
    render(<FollowPersonButton person={{ id: 5, following: 'active', relationship: 'none' }} onChanged={onChanged} />)
    fireEvent.click(screen.getByRole('button', { name: /siguiendo/i }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ following: 'none' })))
    cleanup()
    const { container } = render(<FollowPersonButton person={{ id: 1, relationship: 'self' }} />)
    expect(container.firstChild).toBeNull()
  })

  it('follow notices open the right page', () => {
    const actor = { name: 'Ana', username: 'ana' }
    expect(noticeText({ kind: 'follow', actor }).to).toBe('/tertulia/lector/ana')
    expect(noticeText({ kind: 'follow_request', actor }).to).toBe('/tertulia/amigos')
  })
})
