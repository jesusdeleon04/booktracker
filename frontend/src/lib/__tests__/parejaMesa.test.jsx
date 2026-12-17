// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { existsSync } from 'node:fs'
import Tiles from '../../components/pareja/Tiles'
import { SPACES } from '../pareja/copy'

afterEach(cleanup)

const table = (summary) => render(<MemoryRouter><Tiles summary={summary} /></MemoryRouter>)

describe('La mesa de Nuestro Libro', () => {
  it('cada objeto es un enlace real a su espacio, con nombre accesible', () => {
    table()
    const links = screen.getAllByRole('link')
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['', '/libro', '/carta', '/laboratorio', '/archivo'].map((p) => `/tertulia/pareja${p}`))
    expect(links.map((a) => a.getAttribute('aria-label'))).toEqual(SPACES.map((s) => s.label))
  })

  it('cada fotografía existe y reserva su sitio antes de cargar', () => {
    table()
    for (const img of document.querySelectorAll('img')) {
      expect(existsSync(`${process.cwd()}/public${img.getAttribute('src')}`)).toBe(true)
      expect(img.getAttribute('width')).toBe('900')
      expect(img.getAttribute('height')).toBe('900')
    }
  })

  it('avisa de las novedades solo donde las hay', () => {
    table({ unreadLetters: 2, proposals: 0 })
    expect(screen.getByRole('link', { name: 'La Carta Abierta, hay novedades' })).toBeTruthy()
    expect(document.querySelectorAll('.tile-news')).toHaveLength(1)
  })
})
