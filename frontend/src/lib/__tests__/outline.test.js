// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  addSection, adoptIds, canNest, find, flatten, fromChapters, height, indent, isHidden, levelName, merge,
  moveStep, moveTo, outdent, place, remove, signature, toServer, unplaced, update, where, withKeys, writingIds,
} from '../outline'

const w = (id, extra = {}) => ({ id: 100 + id, kind: 'writing', writingId: id, included: true, title: `E${id}`, children: [], ...extra })
const s = (id, title, children = [], extra = {}) => ({ id, kind: 'section', included: true, title, children, ...extra })

// Parte I (1) → [E1, Capítulo (2) → [E2, E3]], Parte II (3) → [E4], E5
const book = () => withKeys([s(1, 'Parte I', [w(1), s(2, 'Capítulo', [w(2), w(3)])]), s(3, 'Parte II', [w(4)]), w(5)])
const shape = (tree) => tree.map((n) => (n.kind === 'section' ? { [n.title]: shape(n.children) } : n.writingId))

describe('reading the tree', () => {
  it('keys saved items by id and new ones with a temporary key', () => {
    const t = withKeys([{ kind: 'section', title: 'Nueva', children: [w(1)] }])
    expect(t[0].key).toMatch(/^t/)
    expect(t[0].children[0].key).toBe('i101')
    expect(withKeys(t)[0].key).toBe(t[0].key) // kept
  })

  it('flattens in reading order and hides what a folded section holds', () => {
    const t = book()
    expect(flatten(t).map((r) => [r.depth, r.node.title])).toEqual([
      [1, 'Parte I'], [2, 'E1'], [2, 'Capítulo'], [3, 'E2'], [3, 'E3'], [1, 'Parte II'], [2, 'E4'], [1, 'E5'],
    ])
    expect(flatten(t, new Set(['i1'])).map((r) => r.node.title)).toEqual(['Parte I', 'Parte II', 'E4', 'E5'])
  })

  it('names each level from where it is, never from what is stored', () => {
    expect(levelName({ kind: 'section' }, 1)).toBe('part')
    expect(levelName({ kind: 'section' }, 2)).toBe('chapter')
    expect(levelName({ kind: 'writing' }, 1)).toBe('chapter')
    expect(levelName({ kind: 'writing' }, 2)).toBe('chapter')
    expect(levelName({ kind: 'writing' }, 3)).toBe('scene')
  })

  it('says where a node is', () => {
    expect(where(book(), 'i103')).toEqual({ position: 2, count: 2, parentTitle: 'Capítulo', depth: 3 })
    expect(where(book(), 'i105')).toMatchObject({ position: 3, count: 3, parentTitle: null })
  })
})

describe('the rules (same as the server)', () => {
  it('never goes deeper than three levels', () => {
    const t = book()
    expect(height(find(t, 'i1').node)).toBe(3)
    expect(height(s(9, 'vacía'))).toBe(2) // a section always needs room for one more level
    expect(canNest(t, 'i105', 'i2')).toBe(true) // a writing as a scene
    expect(canNest(t, 'i2', 'i3')).toBe(true) // the chapter-section into another part
    expect(canNest(t, 'i1', 'i3')).toBe(false) // a whole part inside a part: four levels
    expect(moveTo(t, 'i1', 'i3', 0)).toBe(t) // refused: the same tree back
  })

  it('writings hold nothing, editorial pieces stay on the first level, nothing goes inside itself', () => {
    const t = withKeys([...book(), { id: 50, kind: 'matter', matterKind: 'preface', title: 'Prólogo', children: [] }])
    expect(canNest(t, 'i105', 'i101')).toBe(false)
    expect(canNest(t, 'i50', 'i3')).toBe(false)
    expect(canNest(t, 'i1', 'i2')).toBe(false)
    expect(canNest(t, 'i1', 'i1')).toBe(false)
  })
})

describe('moving', () => {
  it('moves anywhere allowed and keeps every id and writing', () => {
    const t = moveTo(book(), 'i105', 'i2', 0)
    expect(shape(t)).toEqual([{ 'Parte I': [1, { Capítulo: [5, 2, 3] }] }, { 'Parte II': [4] }])
    expect([...writingIds(t)].sort()).toEqual([1, 2, 3, 4, 5])
    expect(find(t, 'i105').node.id).toBe(105)
  })

  it('steps down into the next section and out at the end, like an outline', () => {
    let t = book()
    t = moveStep(t, 'i101', 1) // E1 into the chapter-section below it, first
    expect(shape(t)[0]).toEqual({ 'Parte I': [{ Capítulo: [1, 2, 3] }] })
    t = moveStep(t, 'i103', 1) // the last scene leaves its chapter, just after it
    expect(shape(t)[0]).toEqual({ 'Parte I': [{ Capítulo: [1, 2] }, 3] })
    t = moveStep(t, 'i103', 1) // and then its part
    expect(shape(t)).toEqual([{ 'Parte I': [{ Capítulo: [1, 2] }] }, 3, { 'Parte II': [4] }, 5])
    t = moveStep(t, 'i103', -1) // going up enters the part above, at its end
    expect(shape(t)[0]).toEqual({ 'Parte I': [{ Capítulo: [1, 2] }, 3] })
  })

  it('a part steps over its neighbours instead of going inside them', () => {
    const t = moveStep(book(), 'i1', 1)
    expect(shape(t).map((x) => (typeof x === 'object' ? Object.keys(x)[0] : x))).toEqual(['Parte II', 'Parte I', 5])
  })

  it('does nothing at the very ends', () => {
    const t = book()
    expect(moveStep(t, 'i1', -1)).toBe(t)
    expect(moveStep(t, 'i105', 1)).toBe(t)
  })

  it('indents into the section above and outdents just after its section', () => {
    let t = indent(book(), 'i105')
    expect(shape(t)[1]).toEqual({ 'Parte II': [4, 5] })
    t = outdent(t, 'i104')
    expect(shape(t)).toEqual([expect.anything(), { 'Parte II': [5] }, 4])
    expect(indent(t, 'i1')).toBe(t) // the first one has nothing above
  })
})

describe('changing the structure without losing anything', () => {
  it('removing a writing does not delete it: an own one is «Sin colocar»', () => {
    const chapters = [1, 2, 3, 4, 5, 6].map((id) => ({ writingId: id, title: `E${id}`, guest: id === 6 }))
    const t = remove(book(), 'i105')
    expect(unplaced(chapters, t).map((c) => c.writingId)).toEqual([5]) // 6 is a guest: never «Sin colocar»
    const back = place(t, chapters[4])
    expect(unplaced(chapters, back)).toEqual([])
    expect(place(back, chapters[4])).toBe(back) // never twice
  })

  it('removing a section leaves its contents where it was', () => {
    const t = remove(book(), 'i1')
    expect(shape(t)).toEqual([1, { Capítulo: [2, 3] }, { 'Parte II': [4] }, 5])
  })

  it('adds parts, and sections inside parts but not deeper', () => {
    const [t, key] = addSection(book(), 'Parte III')
    expect(find(t, key).node).toMatchObject({ kind: 'section', title: 'Parte III' })
    const [t2, inner] = addSection(t, 'Capítulo nuevo', 'i3')
    expect(find(t2, inner).depth).toBe(2)
    const [t3, none] = addSection(t2, 'Demasiado', 'i2')
    expect(none).toBeNull()
    expect(t3).toBe(t2)
  })

  it('leaving a section out hides everything inside it', () => {
    const t = update(book(), 'i1', { included: false })
    expect(isHidden(t, 'i103')).toBe(true)
    expect(isHidden(t, 'i104')).toBe(false)
  })

  it('sends the server only what it keeps, and the extra keys untouched', () => {
    const t = update(book(), 'i101', { extra: { summary: 'Llega el invierno', atlas: { x: 1 } } })
    const out = toServer(t)
    expect(out[0]).toEqual({ id: 1, kind: 'section', included: true, title: 'Parte I', children: expect.any(Array) })
    expect(out[0].children[0]).toEqual({ id: 101, kind: 'writing', included: true, title: '', writingId: 1, children: [], extra: { summary: 'Llega el invierno', atlas: { x: 1 } } })
  })

  it('a flat legacy book becomes the same order as chapters', () => {
    const t = fromChapters([{ writingId: 2, included: false }, { writingId: 1 }])
    expect(toServer(t)).toEqual([
      { kind: 'writing', included: false, title: '', writingId: 2, children: [] },
      { kind: 'writing', included: true, title: '', writingId: 1, children: [] },
    ])
  })
})

describe('after a save', () => {
  it('new nodes take the ids the server gave them, even after more edits', () => {
    const [sent, key] = addSection(book(), 'Parte III')
    const saved = [...toServer(sent).slice(0, 3), { ...toServer(sent)[3], id: 77 }]
    const local = update(sent, 'i105', { included: false }) // edited while the request was out
    const t = adoptIds(local, sent, saved)
    expect(find(t, key).node.id).toBe(77)
    expect(find(t, 'i105').node.included).toBe(false)
  })
})

describe('two places editing the same book', () => {
  const base = book()
  it('takes both when they touched different parts', () => {
    const mine = update(base, 'i103', { included: false }) // inside Parte I
    const theirs = update(base, 'i3', { title: 'Segunda parte' })
    const m = merge(base, mine, theirs)
    expect(find(m, 'i103').node.included).toBe(false)
    expect(find(m, 'i3').node.title).toBe('Segunda parte')
  })

  it('asks when both touched the same part, or both reordered the first level', () => {
    expect(merge(base, update(base, 'i3', { title: 'A' }), update(base, 'i3', { title: 'B' }))).toBeNull()
    expect(merge(base, moveStep(base, 'i1', 1), moveStep(base, 'i105', -1))).toBeNull()
  })

  it('never lets a writing be read twice', () => {
    const mine = moveTo(base, 'i104', 'i1', 0) // E4 from Parte II to Parte I
    const theirs = update(base, 'i3', { title: 'Otra' }) // Parte II changed there too, still with E4
    expect(merge(base, mine, theirs)).toBeNull()
  })

  it('one side unchanged: the other wins as it is', () => {
    const mine = moveStep(base, 'i1', 1)
    expect(signature(merge(base, mine, base))).toBe(signature(mine))
    expect(signature(merge(base, base, mine))).toBe(signature(mine))
  })
})

describe('where a drop lands', () => {
  it('before, after and inside a row, counting the dragged node out', async () => {
    const { dropPlace, ancestors } = await import('../outline')
    const t = book()
    expect(dropPlace(t, 'i105', 'i101', 'before')).toEqual({ parentKey: 'i1', index: 0, ok: true })
    expect(dropPlace(t, 'i105', 'i3', 'inside')).toEqual({ parentKey: 'i3', index: 0, ok: true })
    expect(dropPlace(t, 'i105', 'i3', 'after')).toEqual({ parentKey: 'i3', index: 0, ok: true }) // open section: first child
    expect(dropPlace(t, 'i105', 'i3', 'after', new Set(['i3']))).toEqual({ parentKey: null, index: 2, ok: true })
    expect(dropPlace(t, 'i105', 'i3', 'inside', new Set(['i3']))).toEqual({ parentKey: 'i3', index: 1, ok: true })
    expect(dropPlace(t, 'i1', 'i104', 'before')).toMatchObject({ ok: false }) // a part inside a part: too deep
    expect(dropPlace(t, 'i101', 'i103', 'after')).toEqual({ parentKey: 'i2', index: 2, ok: true })
    // same parent, moving down: the index is counted after taking it out
    expect(dropPlace(t, 'i1', 'i105', 'after')).toEqual({ parentKey: null, index: 2, ok: true })
    expect(ancestors(t, 'i103')).toEqual(['i1', 'i2'])
  })
})

it('flatten marks what a left-out section hides', () => {
  const t = update(book(), 'i2', { included: false })
  const rows = flatten(t)
  expect(rows.filter((r) => r.hidden).map((r) => r.node.title)).toEqual(['Capítulo', 'E2', 'E3'])
})

it('editorial pieces: front ones first, back ones last, and new chapters stay before the closing ones', async () => {
  const { addPiece, place, addSection } = await import('../outline')
  let [t] = addPiece(book(), 'acknowledgements')
  ;[t] = addPiece(t, 'credits')
  ;[t] = addPiece(t, 'dedication')
  expect(t.map((n) => n.matterKind || n.kind)).toEqual(['credits', 'dedication', 'section', 'section', 'writing', 'acknowledgements'])
  expect(place(t, { writingId: 9 }).at(-2).writingId).toBe(9)
  expect(addSection(t, 'Parte III')[0].at(-2).title).toBe('Parte III')
  expect(toServer(t)[0]).toMatchObject({ kind: 'matter', matterKind: 'credits', zone: 'front', body: '' })
})
