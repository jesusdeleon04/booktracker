// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createHistory } from '../history'

function clockAt() {
  let t = 1000
  return { now: () => t, wait: (ms) => (t += ms) }
}

describe('undo and redo', () => {
  it('groups typing close together and splits it after a pause', () => {
    const c = clockAt()
    const h = createHistory({ now: c.now })
    h.record('', 0, { typing: true })
    c.wait(200)
    h.record('H', 1, { typing: true })
    c.wait(200)
    h.record('Ho', 2, { typing: true })
    c.wait(3000)
    h.record('Hola', 4, { typing: true })
    expect(h.undo('Hola mundo', 10)).toEqual({ content: 'Hola', caret: 4 })
    expect(h.undo('Hola', 4)).toEqual({ content: '', caret: 0 })
    expect(h.undo('', 0)).toBe(null)
  })

  it('keeps the steps the app makes on its own', () => {
    const c = clockAt()
    const h = createHistory({ now: c.now })
    h.record('el mar', 6, { typing: true })
    h.record('el mar y', 8) // «Reemplazar todo», right after typing: a step of its own
    expect(h.undo('el océano y', 11)).toEqual({ content: 'el mar y', caret: 8 })
    expect(h.redo('el mar y', 8)).toEqual({ content: 'el océano y', caret: 11 })
  })

  it('forgets what was undone once something new is written', () => {
    const h = createHistory({ now: clockAt().now })
    h.record('a', 1)
    expect(h.undo('ab', 2)).toEqual({ content: 'a', caret: 1 })
    h.record('a', 1)
    expect(h.canRedo).toBe(false)
  })

  it('has a limit and can start again', () => {
    const h = createHistory({ now: clockAt().now, limit: 3 })
    for (const t of ['1', '2', '3', '4', '5']) h.record(t, 1)
    expect([h.undo('6', 1), h.undo('5', 1), h.undo('4', 1), h.undo('3', 1)].map((x) => x && x.content)).toEqual(['5', '4', '3', null])
    h.reset()
    expect(h.canUndo).toBe(false)
  })
})
