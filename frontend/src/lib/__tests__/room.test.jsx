// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Room from '../../components/room/Room'
import { ROOM_IMG, ROOM_OBJECTS, polyBox, roomGroups, roomObjects, sparkPoints, thumbStyle } from '../room'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const mount = (objects) =>
  render(
    <MemoryRouter>
      <Routes>
        <Route path="*" element={<Room objects={objects} />} />
      </Routes>
    </MemoryRouter>,
  )

describe('room objects', () => {
  it('every object has a label, a hint, a route and a polygon inside the picture', () => {
    for (const o of ROOM_OBJECTS) {
      expect(o.label && o.hint && o.to.startsWith('/')).toBeTruthy()
      expect(o.poly.length).toBeGreaterThanOrEqual(3)
      const b = polyBox(o.poly)
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.y).toBeGreaterThanOrEqual(0)
      expect(b.x + b.w).toBeLessThanOrEqual(ROOM_IMG.w)
      expect(b.y + b.h).toBeLessThanOrEqual(ROOM_IMG.h)
    }
    expect(new Set(ROOM_OBJECTS.map((o) => o.id)).size).toBe(ROOM_OBJECTS.length)
    expect(ROOM_OBJECTS).toHaveLength(10)
  })

  it('the Tertulia only exists with accounts', () => {
    expect(roomObjects({ social: false }).some((o) => o.to === '/tertulia')).toBe(false)
    expect(roomObjects({ social: true }).some((o) => o.to === '/tertulia')).toBe(true)
  })

  it('the corkboard opens the Atlas of the first book, or the Studio when there is none', () => {
    expect(roomObjects({ atlasBookId: 7 }).find((o) => o.id === 'cork').to).toBe('/estudio/libro/7/atlas')
    expect(roomObjects({}).find((o) => o.id === 'cork').to).toBe('/estudio')
  })

  it('keeps every object once in the groups, and thumbnails stay inside the picture', () => {
    const objs = roomObjects({ social: false })
    expect(roomGroups(objs).flatMap((g) => g.items)).toHaveLength(objs.length)
    for (const o of ROOM_OBJECTS) {
      const t = thumbStyle(o.poly)
      const [px, py] = t.backgroundPosition.split(' ').map(parseFloat)
      expect(px).toBeGreaterThanOrEqual(0)
      expect(px).toBeLessThanOrEqual(100)
      expect(py).toBeGreaterThanOrEqual(0)
      expect(py).toBeLessThanOrEqual(100)
      expect(parseFloat(t.backgroundSize)).toBeGreaterThanOrEqual(100)
    }
  })
})

describe('sparks', () => {
  it('are deterministic and sit around the object, never scaling it', () => {
    const o = ROOM_OBJECTS[3]
    const a = sparkPoints(o.poly)
    expect(sparkPoints(o.poly)).toEqual(a)
    expect(a).toHaveLength(28)
    const b = polyBox(o.poly)
    for (const p of a) {
      expect(p.x).toBeGreaterThan(b.x - 80)
      expect(p.x).toBeLessThan(b.x + b.w + 80)
      expect(p.y).toBeLessThan(b.y + b.h + 80)
    }
  })
})

describe('room scene (desktop)', () => {
  it('each object is a real link with its name, reachable by keyboard', () => {
    mount(roomObjects({ social: true, atlasBookId: 2 }))
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(ROOM_OBJECTS.length)
    expect(screen.getByRole('link', { name: /^Estudio:/ }).getAttribute('href')).toBe('/estudio')
    expect(screen.getByRole('link', { name: /^Atlas:/ }).getAttribute('href')).toBe('/estudio/libro/2/atlas')
    expect(screen.getByRole('link', { name: /^Biblioteca:/ }).getAttribute('href')).toBe('/biblioteca')
    expect(screen.getByRole('link', { name: /^Retos:/ }).getAttribute('href')).toBe('/descubrir/retos')
  })

  it('pointing or focusing an object shows its plaque; leaving hides it', () => {
    const { container } = mount(roomObjects({ social: true }))
    const lamp = screen.getByRole('link', { name: /^Descubrir:/ })
    expect(container.querySelector('.room-pop')).toBeNull()
    fireEvent.pointerEnter(lamp)
    expect(container.querySelector('.room-pop').textContent).toContain('Libros y planes a tu medida')
    expect(container.querySelector('.room-lit')).toBeTruthy()
    expect(container.querySelectorAll('.room-spark').length).toBeGreaterThan(8)
    fireEvent.pointerLeave(lamp)
    expect(container.querySelector('.room-pop')).toBeNull()
    fireEvent.focus(lamp)
    expect(container.querySelector('.room-pop')).toBeTruthy()
    fireEvent.blur(lamp)
    expect(container.querySelector('.room-pop')).toBeNull()
  })

  it('a plain click navigates inside the app', () => {
    mount(roomObjects({ social: true }))
    const ev = fireEvent.click(screen.getByRole('link', { name: /^Perfil:/ }))
    expect(ev).toBe(false) // default prevented: client-side navigation, no page reload
  })
})

describe('room (narrow screen)', () => {
  it('shows grouped cards with visible labels and the same links, once each', () => {
    vi.stubGlobal('matchMedia', (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }))
    mount(roomObjects({ social: true }))
    expect(screen.getAllByRole('link')).toHaveLength(ROOM_OBJECTS.length)
    expect(screen.getByText('Compartir')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Retos/ }).getAttribute('href')).toBe('/descubrir/retos')
    expect(screen.getByText('Mi lectura')).toBeTruthy()
  })
})
