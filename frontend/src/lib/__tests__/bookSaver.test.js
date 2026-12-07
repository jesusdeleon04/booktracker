// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api'
import { createBookSaver, localCopy, treeOf } from '../bookSaver'
import { find, moveStep, toServer, update } from '../outline'

vi.mock('../supabase', () => ({ supabase: null }))

function memory() {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }
}

const chapters = [1, 2, 3].map((id) => ({ writingId: id, title: `E${id}`, words: 10, included: true, guest: false, status: 'draft' }))
const sheetV = (version, items, extra = {}) => ({
  bookId: 7, version, title: 'Libro', subtitle: '', author: 'Ana', dedication: '', epigraph: '', preface: '', edition: 'clasica', cover: null,
  kind: '', state: '', structure: items ? 'items' : 'legacy', items, chapters, unplaced: [], ...extra,
})
const saved = (items, startId = 10) => {
  let id = startId
  const fill = (list) => list.map((n) => ({ ...n, id: n.id ?? id++, title: n.title || (n.writingId ? `E${n.writingId}` : ''), children: fill(n.children || []) }))
  return fill(items)
}

/** A fake server holding one book: version, items and sheet fields. */
function server(start) {
  const s = { version: start.version, items: start.items, title: start.title, calls: [], fail: null }
  const api = {
    put: vi.fn(async (path, body) => {
      s.calls.push({ path, body })
      if (s.fail) {
        const f = s.fail
        s.fail = null
        throw f
      }
      if (body.baseVersion !== s.version) throw new ApiError('Este libro cambió en otro sitio.', 409, { sheet: sheetV(s.version, s.items, { title: s.title }) })
      s.version += 1
      s.items = saved(body.items, 100 + s.version * 10)
      if (path.endsWith(`/books/7`)) s.title = body.title
      return sheetV(s.version, s.items, { title: s.title })
    }),
  }
  return { s, api }
}

let storage
beforeEach(() => {
  vi.useFakeTimers()
  storage = memory()
})
afterEach(() => vi.useRealTimers())

function make(start, opts = {}) {
  const { s, api } = server(start)
  const states = []
  let net = true
  const saver = createBookSaver({ bookId: 7, api, storage, online: () => net, onChange: (x) => states.push(x), ...opts })
  saver.load(start)
  return { saver, s, api, states, setOnline: (v) => (net = v) }
}

const items = () => saved([{ kind: 'section', title: 'Parte I', children: [{ kind: 'writing', writingId: 1 }, { kind: 'writing', writingId: 2 }] }, { kind: 'writing', writingId: 3 }], 1)

describe('saving the structure', () => {
  it('waits, then sends only the structure, and adopts the version', async () => {
    const { saver, api, s } = make(sheetV(1, items()))
    saver.change((t) => moveStep(t, 'i4', -1)) // E3 into Parte I
    saver.change((t) => update(t, 'i1', { title: 'Primera' }))
    expect(api.put).not.toHaveBeenCalled()
    expect(localCopy.read(7, storage).baseVersion).toBe(1) // on this device before anything goes out
    await vi.advanceTimersByTimeAsync(900)
    expect(api.put).toHaveBeenCalledTimes(1) // two edits, one request
    expect(s.calls[0].path).toBe('/studio/books/7/structure')
    expect(s.calls[0].body).not.toHaveProperty('title')
    expect(saver.state.version).toBe(2)
    expect(saver.state.status).toBe('idle')
    expect(localCopy.read(7, storage)).toBeNull()
  })

  it('a sheet edit sends the whole sheet together with the structure, in one queue', async () => {
    const { saver, s } = make(sheetV(1, items()))
    saver.edit({ title: 'Otro' })
    saver.change((t) => moveStep(t, 'i4', -1))
    await vi.advanceTimersByTimeAsync(900)
    expect(s.calls.map((c) => c.path)).toEqual(['/studio/books/7'])
    expect(s.calls[0].body).toMatchObject({ title: 'Otro', baseVersion: 1 })
    expect(s.calls[0].body.items[0].children.map((n) => n.writingId)).toEqual([1, 2, 3])
  })

  it('a legacy book is sent as a structure in the same order on its first save', async () => {
    const { saver, s } = make(sheetV(0, null))
    expect(toServer(saver.state.tree).map((n) => n.writingId)).toEqual([1, 2, 3])
    saver.change((t) => moveStep(t, saver.state.tree[2].key, -1))
    await vi.advanceTimersByTimeAsync(900)
    expect(s.calls[0].body.items.map((n) => n.writingId)).toEqual([1, 3, 2])
    expect(saver.state.tree.every((n) => n.id != null)).toBe(true) // ids from the server, same keys
  })

  it('edits made while a request is out are kept and sent next', async () => {
    const { saver, s, api } = make(sheetV(1, items()))
    let release
    const real = api.put.getMockImplementation()
    api.put.mockImplementationOnce((p, b) => new Promise((r) => (release = () => r(real(p, b)))))
    saver.change((t) => update(t, 'i4', { included: false }))
    await vi.advanceTimersByTimeAsync(900)
    saver.change((t) => update(t, 'i1', { title: 'Mientras' }))
    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(find(saver.state.tree, 'i1').node.title).toBe('Mientras')
    expect(saver.state.status).toBe('dirty')
    await vi.advanceTimersByTimeAsync(900)
    expect(s.calls).toHaveLength(2)
    expect(s.items[0].title).toBe('Mientras')
    expect(s.items[1].included).toBe(false)
  })
})

describe('without connection', () => {
  it('keeps everything on this device and sends it when the connection is back', async () => {
    const { saver, s, setOnline } = make(sheetV(1, items()))
    setOnline(false)
    saver.change((t) => update(t, 'i4', { included: false }))
    await vi.advanceTimersByTimeAsync(900)
    expect(saver.state.status).toBe('offline')
    expect(s.calls).toHaveLength(0)
    expect(localCopy.read(7, storage).tree[1].included).toBe(false)
    setOnline(true)
    saver.retry()
    await vi.advanceTimersByTimeAsync(0)
    expect(s.calls).toHaveLength(1)
    expect(saver.state.status).toBe('idle')
  })

  it('a request that fails on the network stays pending', async () => {
    const { saver, s } = make(sheetV(1, items()))
    s.fail = new ApiError('No se pudo conectar.', 0)
    saver.change((t) => update(t, 'i4', { included: false }))
    await vi.advanceTimersByTimeAsync(900)
    expect(saver.state.status).toBe('offline')
    expect(localCopy.read(7, storage)).not.toBeNull()
  })

  it('reopening the page sends what was left when nothing changed on the server', async () => {
    const first = make(sheetV(1, items()))
    first.setOnline(false)
    first.saver.change((t) => update(t, 'i4', { included: false }))
    first.saver.dispose()
    const again = make(sheetV(1, items()))
    await vi.advanceTimersByTimeAsync(0)
    expect(again.s.calls).toHaveLength(1)
    expect(again.s.items[1].included).toBe(false)
  })

  it('a copy that already reached the server (tab closed before the answer) is dropped without asking', async () => {
    const first = make(sheetV(1, items()))
    first.saver.change((t) => update(t, 'i4', { included: false }))
    first.saver.dispose() // copy left with baseVersion 1
    const done = items()
    done[1] = { ...done[1], included: false }
    const again = make(sheetV(2, done))
    expect(again.saver.state.status).toBe('idle')
    expect(localCopy.read(7, storage)).toBeNull()
  })

  it('reopening after the book changed elsewhere asks, and never drops the copy without a decision', async () => {
    const first = make(sheetV(1, items()))
    first.setOnline(false)
    first.saver.change((t) => update(t, 'i4', { included: false }))
    first.saver.dispose()
    const again = make(sheetV(3, items()))
    expect(again.saver.state.status).toBe('conflict')
    expect(again.saver.state.conflict.restored).toBe(true)
    expect(localCopy.read(7, storage)).not.toBeNull()
    again.saver.resolve('mine')
    await vi.advanceTimersByTimeAsync(0)
    expect(again.s.calls[0].body.baseVersion).toBe(3)
    expect(again.s.items[1].included).toBe(false)
  })
})

describe('two places editing the same book', () => {
  it('merges by itself when the changes are in different parts', async () => {
    const { saver, s } = make(sheetV(1, items()))
    // somewhere else, Parte I was renamed
    s.items = [{ ...s.items[0], title: 'Renombrada' }, s.items[1]]
    s.version = 2
    saver.change((t) => update(t, 'i4', { included: false }))
    await vi.advanceTimersByTimeAsync(900)
    expect(saver.state.status).toBe('dirty') // merged, sending again
    await vi.advanceTimersByTimeAsync(900)
    expect(s.calls).toHaveLength(2)
    expect(s.items[0].title).toBe('Renombrada')
    expect(s.items[1].included).toBe(false)
    expect(saver.state.status).toBe('idle')
  })

  it('asks when both changed the same part; the book version throws away only after that choice', async () => {
    const { saver, s } = make(sheetV(1, items()))
    s.items = [{ ...s.items[0], title: 'De allí' }, s.items[1]]
    s.version = 2
    saver.change((t) => update(t, 'i1', { title: 'De aquí' }))
    await vi.advanceTimersByTimeAsync(900)
    expect(saver.state.status).toBe('conflict')
    expect(localCopy.read(7, storage)).not.toBeNull()
    saver.resolve('theirs')
    expect(saver.state.tree[0].title).toBe('De allí')
    expect(saver.state.version).toBe(2)
    expect(localCopy.read(7, storage)).toBeNull()
  })

  it('a refused structure (an error, not a conflict) keeps the edit and says why', async () => {
    const { saver, s } = make(sheetV(1, items()))
    s.fail = new ApiError('Un libro admite como máximo 3 niveles.', 422)
    saver.change((t) => update(t, 'i4', { included: false }))
    await vi.advanceTimersByTimeAsync(900)
    expect(saver.state.status).toBe('error')
    expect(saver.state.error).toMatch(/3 niveles/)
    expect(saver.state.tree[1].included).toBe(false)
  })
})

describe('flush', () => {
  it('sends at once what is pending', async () => {
    const { saver, s } = make(sheetV(1, items()))
    saver.edit({ title: 'Ya' })
    const ok = await saver.flush()
    expect(ok).toBe(true)
    expect(s.title).toBe('Ya')
  })
})

it('treeOf reads both kinds of book', () => {
  expect(treeOf(sheetV(1, items()))[0].key).toBe('i1')
  expect(treeOf(sheetV(0, null)).map((n) => n.writingId)).toEqual([1, 2, 3])
})
