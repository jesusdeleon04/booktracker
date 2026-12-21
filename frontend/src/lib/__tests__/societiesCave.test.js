import { describe, expect, it } from 'vitest'
import { PRESETS, PRESET_GROUPS, presetForm } from '../societies/presets'
import { CAVE_IMG, CAVE_OBJECTS, caveCards, cavePath, polyBox } from '../societies/cave'

describe('la cueva de las sociedades', () => {
  it('cada objeto tiene id único, nombre, pista y al menos un contorno dentro de la imagen', () => {
    const ids = CAVE_OBJECTS.map((o) => o.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const o of CAVE_OBJECTS) {
      expect(o.label && o.hint).toBeTruthy()
      expect(o.polys.length).toBeGreaterThan(0)
      for (const poly of o.polys) {
        expect(poly.length).toBeGreaterThanOrEqual(3)
        for (const [x, y] of poly) {
          expect(x).toBeGreaterThanOrEqual(0)
          expect(x).toBeLessThanOrEqual(CAVE_IMG.w)
          expect(y).toBeGreaterThanOrEqual(0)
          expect(y).toBeLessThanOrEqual(CAVE_IMG.h)
        }
      }
    }
  })

  it('la mesa abre el corrillo y las rutas cuelgan de la sociedad', () => {
    const table = CAVE_OBJECTS.find((o) => o.id === 'table')
    expect(table.screen).toBe('')
    expect(cavePath(7, '')).toBe('/tertulia/sociedades/7')
    expect(cavePath(7, 'himno')).toBe('/tertulia/sociedades/7/himno')
  })

  it('en móvil cada puerta aparece una sola vez y no sobran objetos ocultos', () => {
    const cards = caveCards()
    const keys = cards.map((o) => `${o.screen}:${o.label}`)
    expect(new Set(keys).size).toBe(keys.length)
    expect(cards.some((o) => o.hidden)).toBe(false)
    expect(cards.some((o) => o.id === 'table')).toBe(true)
  })

  it('polyBox da la caja de todos los contornos del objeto', () => {
    expect(polyBox([[[10, 20], [30, 20], [30, 50]], [[5, 60], [8, 70], [9, 61]]])).toEqual({ x0: 5, y0: 20, x1: 30, y1: 70 })
  })
})

describe('los desafíos preparados', () => {
  it('son doce o más, cortos, en sus cuatro grupos, y llenan el formulario', () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(12)
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length)
    for (const p of PRESETS) {
      expect(PRESET_GROUPS).toContain(p.group)
      const form = presetForm(p, { topic: 'Muerte', members: 4 })
      expect(form.title.length).toBeLessThanOrEqual(120)
      expect(form.title).not.toContain('{')
      expect(Number(form.goal)).toBeGreaterThanOrEqual(1)
      expect(Number(form.goal)).toBeLessThanOrEqual(500)
    }
    expect(presetForm(PRESETS[0], { topic: 'Amor' }).title).toBe('12 poemas sobre Amor')
    expect(presetForm(PRESETS.find((p) => p.goal === null), { members: 7 }).goal).toBe('7')
  })
})
