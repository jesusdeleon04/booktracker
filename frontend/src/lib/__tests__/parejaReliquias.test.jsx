// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import Reliquias from '../../components/pareja/reliquias/Reliquias'
import { parejaApi } from '../pareja/api'
import { R, kindOf } from '../pareja/reliquias'

const thing = (over) => ({
  id: 1, kind: 'music', title: 'Nuestra canción', body: 'para ti', paper: 'marfil', authorName: 'Ana', mine: true, sealed: false,
  locked: false, extra: { style: 'vinilo', spotify: 'track/4uLU6hMCjMI75M1A2tKUQC' }, ...over,
})
const draw = () => render(<MemoryRouter><Reliquias data={{ status: 'active' }} /></MemoryRouter>)

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Las reliquias de Eros', () => {
  it('Spotify no carga nada hasta que se despliega', async () => {
    vi.spyOn(parejaApi, 'keepsakes').mockResolvedValue({ available: true, items: [thing()] })
    draw()
    fireEvent.click(await screen.findByRole('button', { name: 'Nuestra canción' }))
    expect(document.querySelector('iframe')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: R.showSpotify }))
    expect(document.querySelector('iframe').getAttribute('src')).toBe('https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC')
  })

  it('lo sellado solo ofrece abrirse', async () => {
    vi.spyOn(parejaApi, 'keepsakes').mockResolvedValue({ available: true, items: [thing({ kind: 'capsule', title: 'cuando llueva', mine: false, sealed: true, canOpen: true, body: undefined, extra: undefined })] })
    const open = vi.spyOn(parejaApi, 'openKeepsake').mockResolvedValue({})
    draw()
    fireEvent.click(screen.queryByRole('button', { name: kindOf('capsule').label }) || await screen.findByRole('button', { name: kindOf('capsule').label }))
    fireEvent.click(await screen.findByRole('button', { name: `cuando llueva · ${R.sealed}` }))
    fireEvent.click(screen.getByRole('button', { name: R.open }))
    await waitFor(() => expect(open).toHaveBeenCalledWith(1))
  })

  it('guarda un papelito con las palabras tal cual', async () => {
    vi.spyOn(parejaApi, 'keepsakes').mockResolvedValue({ available: true, items: [] })
    const create = vi.spyOn(parejaApi, 'createKeepsake').mockResolvedValue({ id: 2 })
    draw()
    fireEvent.click(await screen.findByRole('button', { name: kindOf('slip').label }))
    fireEvent.click(screen.getByRole('button', { name: kindOf('slip').add }))
    fireEvent.change(await screen.findByLabelText('Papelito'), { target: { value: 'te espero' } })
    fireEvent.click(screen.getByRole('button', { name: R.save }))
    await waitFor(() => expect(create).toHaveBeenCalledWith({ kind: 'slip', extra: {}, body: 'te espero' }))
  })
})
