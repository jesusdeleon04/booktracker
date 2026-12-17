// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { existsSync } from 'node:fs'
import Mesa from '../../components/pareja/mesa/Mesa'
import { SPACES } from '../pareja/copy'

// jsdom no pinta lienzos ni conoce las preferencias de movimiento
HTMLCanvasElement.prototype.getContext = () => null
afterEach(cleanup)

const table = (summary, props) => render(<MemoryRouter><Mesa title="Bea" summary={summary} {...props} /></MemoryRouter>)

describe('La mesa de Nuestro Libro', () => {
  it('cada objeto es un enlace real a su espacio, con nombre accesible', () => {
    table()
    const links = screen.getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['', '/libro', '/carta', '/laboratorio', '/archivo'].map((p) => `/tertulia/pareja${p}`))
    expect(links.map((a) => a.getAttribute('aria-label'))).toEqual(SPACES.map((s) => s.label))
  })

  it('cada objeto recortado existe y reserva su sitio antes de cargar', () => {
    table()
    for (const img of document.querySelectorAll('img')) {
      expect(existsSync(`${process.cwd()}/public${img.getAttribute('src')}`)).toBe(true)
      expect(Number(img.getAttribute('width'))).toBeGreaterThan(0)
      expect(Number(img.getAttribute('height'))).toBeGreaterThan(0)
    }
  })

  it('avisa de las novedades solo donde las hay', () => {
    table({ unreadLetters: 2, proposals: 0 })
    expect(screen.getByRole('link', { name: 'La Carta Abierta, hay novedades' })).toBeTruthy()
    expect(document.querySelectorAll('.thing .news')).toHaveLength(1)
  })

  it('la puerta abre la entrada sin salir de la mesa', () => {
    let opened = 0
    table(undefined, { onEntrance: () => { opened += 1 } })
    fireEvent.click(screen.getByRole('link', { name: 'La Entrada' }))
    expect(opened).toBe(1)
  })
})
