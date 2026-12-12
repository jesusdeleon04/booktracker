// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ErrorBoundary from '../ErrorBoundary'

afterEach(cleanup)

function Boom() {
  throw new Error('fallo al dibujar')
}

describe('ErrorBoundary', () => {
  it('muestra un aviso en vez de dejar la pantalla negra', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('alert').textContent).toContain('Recargar')
    spy.mockRestore()
  })
  it('no estorba cuando todo va bien', () => {
    render(<ErrorBoundary><p>hola</p></ErrorBoundary>)
    expect(screen.getByText('hola')).toBeTruthy()
  })
})
