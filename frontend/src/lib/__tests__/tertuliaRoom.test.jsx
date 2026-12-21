// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Room from '../../components/room/Room'
import { polyBox, roomGroups, thumbStyle } from '../room'
import { OFFICE_IMG, OFFICE_OBJECTS, OFFICE_SCENE, officeObjects } from '../tertuliaRoom'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const mount = (objects) =>
  render(
    <MemoryRouter>
      <Routes>
        <Route path="*" element={<Room objects={objects} scene={OFFICE_SCENE} />} />
      </Routes>
    </MemoryRouter>,
  )

describe('la foto del usuario en la oficina', () => {
  it('aparece en el óvalo del certificado cuando la imagen carga, y no si falla', async () => {
    class Loads { set src(v) { setTimeout(() => this.onload?.(), 0) } }
    vi.stubGlobal('Image', Loads)
    const { container, rerender } = render(
      <MemoryRouter><Room objects={officeObjects({})} scene={OFFICE_SCENE} photo="/api/social/avatar/x" /></MemoryRouter>,
    )
    await waitFor(() => expect(container.querySelector('.room-photo image')).toBeTruthy())
    expect(container.querySelector('.room-photo image').getAttribute('href')).toBe('/api/social/avatar/x')
    rerender(<MemoryRouter><Room objects={officeObjects({})} scene={OFFICE_SCENE} photo={null} /></MemoryRouter>)
    await waitFor(() => expect(container.querySelector('.room-photo')).toBeNull())
    cleanup()
    class Fails { set src(v) { setTimeout(() => this.onerror?.(), 0) } }
    vi.stubGlobal('Image', Fails)
    const r = render(<MemoryRouter><Room objects={officeObjects({})} scene={OFFICE_SCENE} photo="/rota" /></MemoryRouter>)
    await new Promise((res) => setTimeout(res, 20))
    expect(r.container.querySelector('.room-photo')).toBeNull()
  })
})

describe('oficina de correos de la Tertulia', () => {
  it('cada objeto tiene nombre, pista, ruta real y un polígono dentro de la imagen', () => {
    for (const o of OFFICE_OBJECTS.filter((x) => !x.secret)) {
      expect(o.label && o.hint && o.to.startsWith('/tertulia') || o.to === '/lectores').toBeTruthy()
      const b = polyBox(o.poly)
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.y).toBeGreaterThanOrEqual(0)
      expect(b.x + b.w).toBeLessThanOrEqual(OFFICE_IMG.w)
      expect(b.y + b.h).toBeLessThanOrEqual(OFFICE_IMG.h)
    }
    expect(new Set(OFFICE_OBJECTS.map((o) => o.id)).size).toBe(OFFICE_OBJECTS.length)
  })

  it('las Secret Societies son un libro secreto: sin pista, sin grupo de móvil y solo se muestran como un libro', () => {
    const secret = OFFICE_OBJECTS.filter((o) => o.secret)
    expect(secret).toHaveLength(1)
    expect(secret[0].to).toBe('/tertulia/sociedades')
    expect(secret[0].hint).toBe('')
    expect(OFFICE_SCENE.copy.groups[secret[0].group]).toBeUndefined() // no card on phones
    expect(OFFICE_OBJECTS.at(-1)).toBe(secret[0]) // last: it wins the click over «Libros»
    const r = render(<MemoryRouter><Room objects={officeObjects({})} scene={OFFICE_SCENE} /></MemoryRouter>)
    expect(r.container.textContent).not.toMatch(/sociedad|societies|secret/i)
    expect(r.container.querySelector('a[href="/tertulia/sociedades"]').getAttribute('aria-label')).toBe('Libro')
  })

  it('cubre todas las secciones de la Tertulia', () => {
    const to = Object.fromEntries(OFFICE_OBJECTS.map((o) => [o.label, o.to]))
    expect(to).toMatchObject({
      Correspondencia: '/tertulia/correspondencia',
      'Escribir carta': '/tertulia/correspondencia?escribir=1',
      Obsequios: '/tertulia/obsequios',
      Eros: '/tertulia/pareja',
      Amigos: '/tertulia/amigos',
      Lectores: '/lectores',
      Escritos: '/tertulia/escritos',
      Libros: '/tertulia/libros',
      'Para ti': '/tertulia/feed',
      Avisos: '/tertulia/avisos',
      'Editar perfil': '/tertulia/ficha',
    })
    expect(OFFICE_OBJECTS.filter((o) => !o.secret)).toHaveLength(12)
  })

  it('«Mi perfil» abre la página del lector cuando se conoce su usuario', () => {
    expect(officeObjects({}).find((o) => o.label === 'Mi perfil').to).toBe('/tertulia/ficha')
    expect(officeObjects({ username: 'ana' }).find((o) => o.label === 'Mi perfil').to).toBe('/tertulia/lector/ana')
  })

  it('agrupa cada objeto una vez y las miniaturas quedan dentro de la imagen', () => {
    expect(roomGroups(OFFICE_OBJECTS, OFFICE_SCENE.copy.groups).flatMap((g) => g.items)).toHaveLength(OFFICE_OBJECTS.filter((o) => !o.secret).length)
    for (const o of OFFICE_OBJECTS) {
      const [px, py] = thumbStyle(o.poly, OFFICE_IMG).backgroundPosition.split(' ').map(parseFloat)
      expect(px >= 0 && px <= 100 && py >= 0 && py <= 100).toBe(true)
    }
  })

  it('escritorio: cada objeto es un enlace; apuntar muestra su placa', () => {
    const { container } = mount(officeObjects({}))
    expect(screen.getAllByRole('link')).toHaveLength(OFFICE_OBJECTS.length)
    const link = screen.getByRole('link', { name: /^Obsequios:/ })
    expect(link.getAttribute('href')).toBe('/tertulia/obsequios')
    fireEvent.pointerEnter(link)
    expect(container.querySelector('.room-pop').textContent).toContain('Detalles que das y recibes')
    fireEvent.pointerLeave(link)
    expect(container.querySelector('.room-pop')).toBeNull()
    // the secret book: it lights up, but never shows a plaque
    fireEvent.pointerEnter(screen.getByRole('link', { name: 'Libro' }))
    expect(container.querySelector('.room-pop')).toBeNull()
  })

  it('móvil: tarjetas con etiqueta visible, una por objeto', () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }))
    mount(officeObjects({}))
    expect(screen.getAllByRole('link')).toHaveLength(OFFICE_OBJECTS.filter((o) => !o.secret).length)
    expect(screen.getByText('Correo')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Escribir carta/ }).getAttribute('href')).toBe('/tertulia/correspondencia?escribir=1')
  })
})
