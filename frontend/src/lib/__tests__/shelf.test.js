import { describe, expect, it } from 'vitest'
import {
  contrastRatio, finishOf, hashId, parseHex, perShelf, spineBackdrop, spineScale, spineHeight, spineInk, spineText, spineThickness, thumbUrl, toShelves,
} from '../shelf'

describe('spines are stable and proportional', () => {
  it('thickness grows with chapters and stays between 20 and 48', () => {
    expect(spineThickness(0)).toBe(20)
    expect(spineThickness(12)).toBeGreaterThan(spineThickness(5))
    expect(spineThickness(500)).toBe(48)
    expect(spineThickness(undefined)).toBe(20)
  })

  it('height depends only on the id: the same on every reload, within 104–136', () => {
    const heights = Array.from({ length: 200 }, (_, i) => spineHeight(i + 1))
    expect(heights).toEqual(Array.from({ length: 200 }, (_, i) => spineHeight(i + 1)))
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(104)
    expect(Math.max(...heights)).toBeLessThanOrEqual(136)
    expect(new Set(heights).size).toBeGreaterThan(2) // it does vary
    expect(hashId(7)).toBe(hashId('7'))
  })

  it('the finish follows the edition and falls back to Clásica', () => {
    expect(finishOf('antigua')).toBe('antigua')
    expect(finishOf('horaAzul')).toBe('horaAzul')
    expect(finishOf(undefined)).toBe('clasica')
    expect(finishOf('nope')).toBe('clasica')
  })
})

describe('shelves', () => {
  it('3–5 books per shelf on a phone, 6–10 on a desk', () => {
    expect(perShelf(300)).toBe(4)
    expect(perShelf(200)).toBe(3)
    expect(perShelf(630)).toBe(5)
    expect(perShelf(700)).toBe(8)
    expect(perShelf(1400)).toBe(10)
    expect(perShelf(0)).toBe(3)
  })

  it('draws books larger as the screen grows', () => {
    expect(spineScale(390)).toBeLessThan(spineScale(800))
    expect(spineScale(800)).toBeLessThan(spineScale(1300))
  })

  it('splits in order and never loses a book', () => {
    const items = Array.from({ length: 25 }, (_, i) => i)
    const rows = toShelves(items, 8)
    expect(rows.map((r) => r.length)).toEqual([8, 8, 8, 1])
    expect(rows.flat()).toEqual(items)
    expect(toShelves([], 8)).toEqual([])
  })
})

describe('contrast', () => {
  it('reads hex colours, short and long, and rejects the rest', () => {
    expect(parseHex('#fff')).toEqual([255, 255, 255])
    expect(parseHex('B07A9E')).toEqual([176, 122, 158])
    expect(parseHex('red')).toBeNull()
  })

  it('computes the WCAG ratio', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0)
    expect(contrastRatio('#777777', '#777777')).toBeCloseTo(1, 5)
  })

  it('picks the ink that reads, and warns with an alternative when the choice does not', () => {
    const night = spineInk('#2a1e15')
    expect(night.ink).toBe('light')
    expect(night.ok).toBe(true)
    const pale = spineInk('#f3e3b0')
    expect(pale.ink).toBe('dark')

    const bad = spineInk('#f3e3b0', 'light') // light ink on a pale spine
    expect(bad.ok).toBe(false)
    expect(bad.warn).toBe(true)
    expect(bad.alternative).toBe('dark')
  })

  it('every factory colour reads with the automatic ink in both light and dark', () => {
    for (const c of ['#B07A9E', '#93ABD4', '#A1B47F', '#E9A34F', '#6F9BB5', '#C0594A', '#7C6A9C']) {
      expect(spineInk(c).ratio).toBeGreaterThanOrEqual(3) // large spine titles need 3:1
    }
  })
})

describe('spine ink per finish', () => {
  const FACTORY = ['#B07A9E', '#93ABD4', '#A1B47F', '#E9A34F', '#6F9BB5', '#C0594A', '#7C6A9C']
  const FINISH = ['antigua', 'clasica', 'moderna', 'mecanografiada', 'horaAzul']

  it('every factory colour reads in every finish (3:1 for large spine titles)', () => {
    for (const c of FACTORY) {
      for (const f of FINISH) {
        const t = spineText(c, f)
        expect(t.ratio, `${c} ${f}`).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('the paper finish is always dark ink; the old finish prefers gold when it reads', () => {
    expect(spineBackdrop('#C0594A', 'mecanografiada')).toBe('#eadfc6')
    expect(spineText('#C0594A', 'mecanografiada').ink).toBe('dark')
    const old = spineText('#7C6A9C', 'antigua')
    expect(['gold', 'light']).toContain(old.ink)
  })
})


describe('thumbnails', () => {
  it('asks the server for a small version of a studio image, and leaves other urls alone', () => {
    const url = '/api/studio/media/' + 'a'.repeat(32)
    expect(thumbUrl(url)).toBe(url + '?w=96')
    expect(thumbUrl(url, 240)).toBe(url + '?w=240')
    expect(thumbUrl(url + '?w=96', 240)).toBe(url + '?w=96')
    expect(thumbUrl('/api/studio/images/3/file')).toBe('/api/studio/images/3/file')
    expect(thumbUrl(null)).toBeNull()
  })
})
