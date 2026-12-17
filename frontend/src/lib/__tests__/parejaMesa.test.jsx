// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { existsSync } from 'node:fs'
import Escena from '../../components/pareja/eros/Escena'
import { SCENE, SPOTS } from '../../components/pareja/eros/spots'
import { SPACES, T } from '../pareja/copy'

afterEach(cleanup)

const scene = (props) => render(<MemoryRouter><Escena title="Bea" {...props} /></MemoryRouter>)

describe('La escena de Eros', () => {
  it('cada objeto es un enlace o un botón real hacia su espacio', () => {
    scene()
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/libro', '/carta', '/laboratorio', '/archivo', '/carta/nueva'].map((p) => `/tertulia/pareja${p}`))
    const lamp = screen.getByRole('button', { name: /linterna/ })
    fireEvent.click(lamp)
    expect(lamp.getAttribute('aria-pressed')).toBe('true')
  })

  it('con el libro cerrado la pluma no escribe', () => {
    scene({ writable: false })
    expect(screen.queryByRole('link', { name: /pluma/ })).toBeNull()
  })

  it('no pinta carteles sobre la escena: ni texto ni tooltips, solo nombres accesibles', () => {
    scene()
    const nav = screen.getByRole('navigation', { name: 'La escena' })
    expect(nav.textContent).toBe('')
    expect(nav.querySelector('[title]')).toBeNull()
  })

  it('la foto y las miniaturas existen, y las zonas caen dentro de la foto', () => {
    for (const src of [SCENE.src, ...SPACES.map((s) => s.thumb)]) expect(existsSync(`${process.cwd()}/public${src}`)).toBe(true)
    for (const [x, y] of SPOTS.flatMap((s) => s.poly)) {
      expect(x >= 0 && x <= SCENE.w && y >= 0 && y <= SCENE.h).toBe(true)
    }
  })

  it('avisa de las novedades solo donde las hay, y la sección se llama Eros', () => {
    scene({ summary: { unreadLetters: 2, proposals: 0 } })
    expect(screen.getByRole('link', { name: /correspondencia, hay novedades/ })).toBeTruthy()
    expect(document.querySelectorAll('.spot-news')).toHaveLength(1)
    expect(T.universe).toBe('Eros')
  })
})
