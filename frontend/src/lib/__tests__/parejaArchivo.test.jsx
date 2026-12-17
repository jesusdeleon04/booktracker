// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import Archivo from '../../pages/pareja/Archivo'
import { spotifyRef } from '../../components/pareja/Sound'
import { parejaApi } from '../pareja/api'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Eros · el baúl', () => {
  it('solo reconoce enlaces de Spotify', () => {
    expect(spotifyRef('https://open.spotify.com/intl-es/track/4uLU6hMCjMI75M1A2tKUQC?si=x')).toBe('track/4uLU6hMCjMI75M1A2tKUQC')
    expect(spotifyRef('https://open.spotify.com.evil.test/track/4uLU6hMCjMI75M1A2tKUQC')).toBeNull()
    expect(spotifyRef('https://example.com/c')).toBeNull()
  })

  it('la canción de Spotify se despliega solo al pedirlo', async () => {
    vi.spyOn(parejaApi, 'keepsakes').mockResolvedValue({ available: false, items: [] })
    vi.spyOn(parejaApi, 'objects').mockResolvedValue([{ id: 1, kind: 'song', title: 'una', authorName: 'Ana', url: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' }])
    render(<MemoryRouter><Archivo data={{ status: 'active' }} /></MemoryRouter>)
    fireEvent.click(await screen.findByRole('button', { name: 'Canción: una' }))
    expect(document.querySelector('iframe')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Desplegar Spotify' }))
    expect(document.querySelector('iframe').src).toContain('/embed/track/4uLU6hMCjMI75M1A2tKUQC')
  })
})
