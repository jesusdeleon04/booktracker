// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { groupChallenges } from '../challenges'
import ChallengeCard from '../../components/challenges/ChallengeCard'
import Stamp from '../../components/challenges/Stamp'

afterEach(cleanup)

const branches = [
  { key: 'constancia', title: 'Constancia' },
  { key: 'exploracion', title: 'Exploración' },
]
const mk = (key, branch, state, extra = {}) => ({
  key, title: key, blurb: `blurb ${key}`, branch, kind: 'auto', goal: 3, count: 0, state, cycles: 0,
  marks: [], evidence: [], requires: [], ...extra,
})

describe('challenge board grouping', () => {
  it('makes four blocks in order, grouped by branch, and drops the empty ones', () => {
    const list = [
      mk('a', 'exploracion', null), mk('b', 'constancia', null), mk('c', 'constancia', 'active'),
      mk('d', 'constancia', 'done'), mk('e', 'exploracion', 'paused'),
    ]
    const blocks = groupChallenges(list, branches)
    expect(blocks.map((b) => b.key)).toEqual(['active', 'available', 'paused', 'done'])
    const available = blocks.find((b) => b.key === 'available')
    expect(available.groups.map((g) => g.branch.key)).toEqual(['constancia', 'exploracion'])
    expect(groupChallenges([mk('a', 'constancia', 'done')], branches).map((b) => b.key)).toEqual(['done'])
    expect(groupChallenges([], branches)).toEqual([])
  })
})

describe('typographic stamp', () => {
  it('is an SVG with an accessible name and shows repeated seals', () => {
    const { container } = render(<Stamp title="Prólogo" cycles={3} />)
    expect(container.querySelector('svg')).toBeTruthy()
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Sello: Prólogo ×3')
    expect(container.textContent).toContain('×3')
  })
})

describe('challenge card', () => {
  const setup = (c, onAct = vi.fn().mockResolvedValue(true)) => {
    render(
      <MemoryRouter>
        <ChallengeCard challenge={c} books={[{ id: 1, title: 'Pedro Páramo' }]} busy={false} onAct={onAct} />
      </MemoryRouter>,
    )
    return onAct
  }

  it('accepting an automatic challenge asks since when it counts', () => {
    const onAct = setup(mk('prologo', 'constancia', null, { historyCount: 2 }))
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }))
    expect(onAct).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Contar mi historial \(2 ya\)/ }))
    expect(onAct).toHaveBeenCalledWith(expect.objectContaining({ key: 'prologo' }), 'start', { since: 'history' })
  })

  it('«Desde hoy» starts counting from today', () => {
    const onAct = setup(mk('prologo', 'constancia', null))
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Desde hoy' }))
    expect(onAct).toHaveBeenCalledWith(expect.anything(), 'start', { since: 'today' })
  })

  it('a manual challenge starts at once and then offers «Marcar» with an optional note and book', async () => {
    const onAct = setup(mk('a-ciegas', 'exploracion', null, { kind: 'manual' }))
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }))
    expect(onAct).toHaveBeenCalledWith(expect.anything(), 'start', undefined)
    cleanup()
    const onAct2 = setup(mk('a-ciegas', 'exploracion', 'active', { kind: 'manual', goal: 1 }))
    fireEvent.click(screen.getByRole('button', { name: 'Marcar' }))
    fireEvent.change(screen.getByLabelText(/Una nota/), { target: { value: 'sin contraportada' } })
    fireEvent.change(screen.getByLabelText(/Un libro de tu biblioteca/), { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar la marca' }))
    await waitFor(() => expect(onAct2).toHaveBeenCalledWith(expect.anything(), 'mark', { note: 'sin contraportada', bookId: 1 }))
  })

  it('shows progress, evidence and keeps earned seals visible after a restart', () => {
    setup(mk('tres-reinos', 'exploracion', 'active', { count: 2, cycles: 1, evidence: [{ bookId: 1, title: 'Pedro Páramo' }] }))
    expect(screen.getByText('2 de 3')).toBeTruthy()
    expect(screen.getByText('Pedro Páramo')).toBeTruthy()
    expect(screen.getByText('Sellado una vez')).toBeTruthy()
  })

  it('restarting asks first and says the seals stay', () => {
    const onAct = setup(mk('a-ciegas', 'exploracion', 'paused', { kind: 'manual', cycles: 2 }))
    fireEvent.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))
    expect(screen.getByText(/Los sellos que ya ganaste se quedan/)).toBeTruthy()
    expect(onAct).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Sí, empezar de nuevo' }))
    expect(onAct).toHaveBeenCalledWith(expect.anything(), 'reset', {})
  })

  it('a sealed challenge shows its stamp and no pause button', () => {
    setup(mk('prologo', 'constancia', 'done', { cycles: 1, completedAt: '2026-12-10T10:00:00' }))
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Sello')
    expect(screen.queryByRole('button', { name: 'Pausar' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Jugarlo otra vez' })).toBeTruthy()
  })
})

describe('copy', () => {
  it('has no emoji or exclamation in the challenge voice', async () => {
    const { challenges } = await import('../copy')
    const text = JSON.stringify(challenges, (k, v) => (typeof v === 'function' ? v(2, 3) : v))
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u)
    expect(text).not.toMatch(/[¡!]/)
  })
})
