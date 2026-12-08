// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabase', () => ({ supabase: null }))
vi.mock('../../proofread', () => ({ review: async () => ({ errors: [], style: [] }), applyFix: () => null, shiftFindings: (l) => l }))
vi.mock('../../proofread/spell', () => ({ spellSuggest: async () => [] }))
vi.mock('../../../components/studio/proof/PoetryHelp', () => ({ default: () => null }))

import VersePanel from '../../../components/studio/proof/VersePanel'
import ProofPanel from '../../../components/studio/proof/ProofPanel'
import { analyzePoem, cacheSize, scanLine } from '..'

afterEach(cleanup)

const POEM = 'Verde que te quiero verde\nverde viento verdes ramas\n\nEl barco sobre la mar\ny el caballo en la montaña'

describe('pestaña «Verso»', () => {
  it('muestra la medida, la forma y el detalle sin tocar el texto', () => {
    const text = String(POEM)
    const onFocusLine = vi.fn()
    render(<VersePanel text={text} onFocusLine={onFocusLine} />)
    expect(screen.getByText(/4 versos · dominan los octosílabos/)).toBeTruthy()
    expect(screen.getAllByText(/8 sílabas/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByText('Ver-de que te quie-ro ver-de'))
    expect(onFocusLine).toHaveBeenCalledWith(0)
    expect(text).toBe(POEM)
  })

  it('en la revisión, la pestaña nunca cambia el texto por su cuenta', async () => {
    const onApply = vi.fn()
    render(<ProofPanel open text={POEM} writingId={1} poetry onApply={onApply} onClose={() => {}} caret={0} selectionEnd={0} onFindings={() => {}} />)
    expect(screen.getByRole('tab', { name: 'Verso' }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByText('Ver-de que te quie-ro ver-de'))
    fireEvent.click(screen.getByRole('tab', { name: /Errores/ }))
    fireEvent.click(screen.getByRole('tab', { name: 'Verso' }))
    await new Promise((r) => setTimeout(r, 20))
    expect(onApply).not.toHaveBeenCalled()
  })

  it('sin poesía no hay pestaña «Verso»', () => {
    render(<ProofPanel open text="Prosa." writingId={1} onApply={() => {}} onClose={() => {}} onFindings={() => {}} />)
    expect(screen.queryByRole('tab', { name: 'Verso' })).toBeNull()
  })
})

describe('recalcula solo los versos cambiados', () => {
  it('los versos ya medidos se recuerdan', () => {
    analyzePoem(POEM)
    const before = cacheSize()
    analyzePoem(POEM.replace('verdes ramas', 'verdes llamas'))
    expect(cacheSize()).toBe(before + 1)
    expect(scanLine('Verde que te quiero verde')).toBe(scanLine('Verde que te quiero verde'))
  })
})
