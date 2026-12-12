// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StudioDesk from '../../components/studio/StudioDesk'
import { polyBox } from '../room'
import { DESK_IMG, LOOSE, activeBook, deskModel, deskObjects, fitSpineLabel, layoutSpines, spineLabel, wrapText } from '../studioDesk'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const books = [
  { id: 1, name: 'Mi novela', color: '#B07A9E', count: 3 },
  { id: 2, name: 'Cuentos', color: '#93ABD4', count: 1 },
  { id: 3, name: 'Poesía', color: '#A1B47F', count: 0 },
]
const writings = [
  { id: 10, title: 'La casa del lago', categoryId: 1, excerpt: 'Pensé tanto en la casa', updatedAt: '2026-12-01T10:00:00', wordCount: 5 },
  { id: 11, title: 'Capítulo dos', categoryId: 1, excerpt: 'No supe qué decirle', updatedAt: '2026-12-03T10:00:00', wordCount: 5 },
  { id: 12, title: 'El gato y la luna', categoryId: 2, excerpt: 'Había una vez un gato', updatedAt: '2026-12-05T10:00:00', wordCount: 5 },
  { id: 13, title: 'Nota suelta', categoryId: null, excerpt: 'El río baja turbio', updatedAt: '2026-12-02T10:00:00', wordCount: 4 },
]

describe('wrapText', () => {
  it('parte por palabras, corta las muy largas y marca lo que no cabe', () => {
    expect(wrapText('uno dos tres cuatro', 8, 5)).toEqual(['uno dos', 'tres', 'cuatro'])
    expect(wrapText('anticonstitucionalmente', 10, 5)).toEqual(['anticonsti', 'tucionalme', 'nte'])
    expect(wrapText('uno dos tres cuatro cinco', 8, 2)).toEqual(['uno dos', 'tres…'])
    expect(wrapText('uno dos tres cuatro cinco', 8, 2, { tail: true })[0].startsWith('…')).toBe(true)
  })
})

describe('el libro activo', () => {
  it('es el pedido si existe; si no, el del último escrito modificado; si no, el primero', () => {
    expect(activeBook({ books, writings, wanted: 3 })).toBe(3)
    expect(activeBook({ books, writings, wanted: 99 })).toBe(2)
    expect(activeBook({ books, writings: [], wanted: null })).toBe(1)
    expect(activeBook({ books: [], writings: [], wanted: null })).toBeNull()
    expect(activeBook({ books, writings, wanted: LOOSE })).toBe(LOOSE)
  })
})

describe('las hojas y la máquina siguen al libro elegido', () => {
  it('cada libro trae sus hojas (la más reciente delante) y el final de su último escrito', () => {
    const a = deskModel({ books, writings, active: 1, resume: { id: 11, before: 'y entonces llamaron a la puerta' } })
    expect(a.sheets.map((s) => s.title)).toEqual(['Capítulo dos', 'La casa del lago'])
    expect(a.typewriter.title).toBe('Capítulo dos')
    expect(a.typewriter.lines.join(' ')).toContain('llamaron a la puerta')
    expect(a.typewriter.to).toBe('/estudio/escrito/11')
    expect(a.routes).toMatchObject({ book: '/estudio/libro/1', atlas: '/estudio/libro/1/atlas', new: '/estudio/libro/1/escrito/nuevo' })

    const b = deskModel({ books, writings, active: 2 })
    expect(b.sheets.map((s) => s.title)).toEqual(['El gato y la luna'])
    expect(b.typewriter.lines.join(' ')).toContain('Había una vez') // sin «dónde lo dejó», el comienzo del escrito
    expect(b.routes.atlas).toBe('/estudio/libro/2/atlas')
  })
  it('un libro vacío deja una hoja en blanco que lo empieza; los sueltos van al archivo', () => {
    const empty = deskModel({ books, writings, active: 3 })
    expect(empty.sheets).toHaveLength(1)
    expect(empty.sheets[0]).toMatchObject({ blank: true, to: '/estudio/libro/3/escrito/nuevo' })
    expect(empty.typewriter.empty).toBe(true)
    const loose = deskModel({ books, writings, active: LOOSE })
    expect(loose.sheets.map((s) => s.title)).toEqual(['Nota suelta'])
    expect(loose.routes.book).toBeNull()
    expect(loose.routes.new).toBe('/estudio/escrito/nuevo')
  })
  it('mientras carga no inventa una hoja en blanco', () => {
    expect(deskModel({ books: [], writings: [], active: null, ready: false }).sheets).toEqual([])
  })
})

describe('el texto de los lomos', () => {
  it('quita los guiones bajos solo a la vista y no corta palabras que caben', () => {
    expect(spineLabel('Sin_equivalencia')).toBe('Sin equivalencia')
    const a = fitSpineLabel('Sin_equivalencia', 36, 140)
    expect(a.lines.join(' ')).toBe('SIN EQUIVALENCIA')
    expect(a.lines.join('')).not.toContain('…')
  })
  it('un nombre largo pasa a dos líneas antes que a recortarse', () => {
    const a = fitSpineLabel('Ensayos largos de verano', 40, 130)
    expect(a.lines.length).toBe(2)
    expect(a.lines.join('')).not.toContain('…')
  })
})

describe('los lomos', () => {
  it('marcan el activo y, si no caben, avisan con «+n»', () => {
    const s = layoutSpines(books, 2)
    expect(s.filter((x) => x.active).map((x) => x.id)).toEqual([2])
    const many = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, name: `Libro ${i + 1}`, color: '#8C7964', count: 5 }))
    const lay = layoutSpines(many, 1)
    expect(lay.at(-1).more).toBeGreaterThan(0)
    const right = Math.max(...lay.map((x) => x.x + x.w))
    expect(right).toBeLessThanOrEqual(DESK_IMG.w)
    expect(right).toBeLessThanOrEqual(580) // dentro de la repisa
  })
})

describe('las zonas del escritorio', () => {
  it('tienen nombre, pista y un polígono dentro de la imagen; abren una ruta o hacen algo', () => {
    const m = deskModel({ books, writings, active: 1 })
    const act = { pick() {}, archive() {}, library() {}, manage() {} }
    for (const o of deskObjects(m, act)) {
      expect(o.label && o.hint).toBeTruthy()
      expect(o.to || o.onActivate !== undefined).toBeTruthy()
      const b = polyBox(o.poly)
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.y).toBeGreaterThanOrEqual(0)
      expect(b.x + b.w).toBeLessThanOrEqual(DESK_IMG.w)
      expect(b.y + b.h).toBeLessThanOrEqual(DESK_IMG.h)
    }
    const ids = deskObjects(m, act).map((o) => o.id)
    for (const id of ['cork', 'typewriter', 'book', 'ink', 'archive', 'shelf']) expect(ids).toContain(id)
  })
})

describe('el escritorio en pantalla', () => {
  const stubWide = (wide) =>
    vi.stubGlobal('matchMedia', (q) => ({ matches: wide, media: q, addEventListener() {}, removeEventListener() {} }))
  const mount = (act) => {
    const model = deskModel({ books, writings, active: 1 })
    return render(
      <MemoryRouter>
        <StudioDesk model={model} act={act} />
      </MemoryRouter>,
    )
  }

  it('en pantalla ancha, los lomos son botones que eligen libro y los objetos enlazan a rutas reales', () => {
    stubWide(true)
    const pick = vi.fn()
    const { container } = mount({ pick, archive: vi.fn(), library: vi.fn(), manage: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: /^Cuentos:/ }))
    expect(pick).toHaveBeenCalledWith(2)
    expect(screen.getByRole('button', { name: /^Mi novela:/ }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.keyDown(screen.getByRole('button', { name: /^Poesía:/ }), { key: 'Enter' })
    expect(pick).toHaveBeenCalledWith(3)
    const hrefs = [...container.querySelectorAll('a.room-spot')].map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('/estudio/libro/1/atlas')
    expect(hrefs).toContain('/estudio/libro/1')
    expect(hrefs).toContain('/estudio/libro/1/escrito/nuevo')
    expect(hrefs).toContain('/estudio/escrito/11') // la máquina y la hoja más reciente
    // el texto de la máquina es el del escrito, dibujado encima de la imagen
    expect(container.querySelector('.desk-type').textContent).toContain('Capítulo dos')
  })

  it('en móvil, el libro se elige con botones y las hojas son enlaces', () => {
    stubWide(false)
    const pick = vi.fn()
    mount({ pick, archive: vi.fn(), library: vi.fn(), manage: vi.fn() })
    fireEvent.click(screen.getByRole('button', { name: 'Cuentos' }))
    expect(pick).toHaveBeenCalledWith(2)
    expect(screen.getAllByRole('link', { name: /Capítulo dos/ }).map((a) => a.getAttribute('href'))).toEqual(['/estudio/escrito/11', '/estudio/escrito/11'])
    expect(screen.getByRole('link', { name: /Nuevo escrito/ }).getAttribute('href')).toBe('/estudio/libro/1/escrito/nuevo')
  })
})
