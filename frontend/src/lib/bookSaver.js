// Saving a Studio book from the workshop: the sheet (title, front matter…) and the structure share one
// version and one queue, so two saves never race. Plain JS (the React hook is a thin shell around it).
//
//  * Edits wait SAVE_DELAY ms, then go out; one request in flight at a time.
//  * Before every request the pending state is copied to this device (localStorage), so closing the tab,
//    losing the connection or a crash loses nothing. Without connection it waits and sends when back.
//  * Only the structure changed → PUT /structure (the rest of the sheet is not sent, so an older title
//    in this page cannot undo a newer one). The sheet changed → PUT /books with everything.
//  * 409: the book changed somewhere else. When only the structure is pending and both sides touched
//    different parts, the two are merged and sent again; otherwise the person decides. A copy on this
//    device is never thrown away without that decision.
import { ApiError } from './api'
import { factsOf, fromChapters, merge, refreshFacts, signature, toServer, withKeys, adoptIds } from './outline'

export const SAVE_DELAY = 900
const KEY = (id) => `bt-book-structure-${id}`
export const SHEET_FIELDS = ['title', 'subtitle', 'author', 'dedication', 'epigraph', 'preface', 'edition', 'cover', 'kind', 'state']

export const localCopy = {
  read(id, storage = globalThis.localStorage) {
    try {
      const raw = storage?.getItem(KEY(id))
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  },
  write(id, data, storage = globalThis.localStorage) {
    try {
      storage?.setItem(KEY(id), JSON.stringify({ ...data, at: Date.now() }))
      return true
    } catch {
      return false
    }
  },
  clear(id, storage = globalThis.localStorage) {
    try {
      storage?.removeItem(KEY(id))
    } catch {
      /* ignore */
    }
  },
}

/** The structure a sheet describes, ready to edit (a legacy book: its flat list, same order). */
export function treeOf(sheet) {
  return sheet?.items ? withKeys(sheet.items) : fromChapters(sheet?.chapters || [])
}

const pickSheet = (s) => Object.fromEntries(SHEET_FIELDS.map((k) => [k, s?.[k] ?? (k === 'cover' ? null : '')]))

/**
 * createBookSaver({ bookId, api, storage, online, onChange })
 *   api: { put(path, body) } (the app's api), online(): boolean
 *   onChange(state) is called with { form, tree, pool, status, conflict, version, savedAt, error }
 */
export function createBookSaver({ bookId, api, storage = globalThis.localStorage, online = () => globalThis.navigator?.onLine !== false, onChange = () => {}, delay = SAVE_DELAY }) {
  const st = {
    form: null, // the sheet as edited here
    tree: [], // the structure as edited here
    pool: [], // the book's own writings (to know what is «Sin colocar»)
    status: 'loading', // loading | idle | dirty | saving | offline | conflict | error
    conflict: null, // { theirs: sheet, mine: { tree, form } }
    version: 0,
    savedAt: 0,
    error: null,
  }
  let base = [] // the structure as the server last had it (the common ancestor for a merge)
  let dirtySheet = false
  let dirtyTree = false
  let timer = null
  let inflight = null
  let again = false
  const emit = () => onChange({ ...st })

  const sheetPayload = () => {
    const f = st.form
    return {
      title: f.title, subtitle: f.subtitle, author: f.author, dedication: f.dedication, epigraph: f.epigraph, preface: f.preface,
      edition: f.edition, coverImageId: f.cover?.id || null, kind: f.kind || '', state: f.state || '',
    }
  }

  const keepLocal = () => {
    if (!dirtySheet && !dirtyTree) return
    localCopy.write(bookId, { baseVersion: st.version, tree: toServer(st.tree), form: dirtySheet ? pickSheet(st.form) : null }, storage)
  }

  /** The server's sheet becomes the truth. Local edits made while the request was out are kept. */
  const takeServer = (sheet, sentTree) => {
    st.version = sheet.version
    base = treeOf(sheet)
    st.pool = (sheet.chapters || []).filter((c) => !c.guest)
    const facts = factsOf(base)
    for (const c of sheet.chapters || []) if (!facts.has(c.writingId)) facts.set(c.writingId, c)
    if (sentTree && sheet.items) st.tree = adoptIds(st.tree, sentTree, sheet.items)
    st.tree = refreshFacts(st.tree, facts)
    if (!dirtySheet) st.form = { ...st.form, ...pickSheet(sheet), cover: sheet.cover }
  }

  function schedule() {
    clearTimeout(timer)
    keepLocal()
    if (st.status !== 'conflict') st.status = online() ? 'dirty' : 'offline'
    emit()
    timer = setTimeout(run, delay)
  }

  async function run() {
    clearTimeout(timer)
    if (st.status === 'conflict' || (!dirtySheet && !dirtyTree)) return
    if (inflight) {
      again = true
      return inflight
    }
    if (!online()) {
      st.status = 'offline'
      emit()
      return
    }
    const sentTree = st.tree
    const sentForm = st.form
    const withSheet = dirtySheet
    const body = withSheet
      ? { ...sheetPayload(), items: toServer(sentTree), baseVersion: st.version }
      : { items: toServer(sentTree), baseVersion: st.version }
    keepLocal()
    st.status = 'saving'
    emit()
    inflight = (async () => {
      try {
        const sheet = await api.put(withSheet ? `/studio/books/${bookId}` : `/studio/books/${bookId}/structure`, body)
        if (st.tree === sentTree) dirtyTree = false
        if (withSheet && st.form === sentForm) dirtySheet = false
        takeServer(sheet, sentTree)
        st.savedAt = Date.now()
        st.error = null
        if (!dirtySheet && !dirtyTree) localCopy.clear(bookId, storage)
        else keepLocal()
        st.status = dirtySheet || dirtyTree ? 'dirty' : 'idle'
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.payload?.sheet) {
          onConflict(err.payload.sheet, withSheet)
        } else if (!(err instanceof ApiError) || err.status === 0) {
          st.status = 'offline' // the copy on this device waits for the connection
        } else {
          st.status = 'error'
          st.error = err.message
        }
      } finally {
        inflight = null
      }
      emit()
      const soon = again // someone asked to send while this request was out (flush)
      again = false
      if (st.status === 'dirty') {
        clearTimeout(timer)
        timer = setTimeout(run, soon ? 0 : delay)
      }
    })()
    return inflight
  }

  function onConflict(theirs, withSheet) {
    const theirTree = treeOf(theirs)
    const merged = withSheet ? null : merge(base, st.tree, theirTree)
    if (merged) {
      // both changes fit together: keep them and send again on top of the newer version
      st.tree = merged
      takeServer(theirs, null)
      dirtyTree = true
      keepLocal()
      st.status = 'dirty'
      return
    }
    st.conflict = { theirs, mine: { tree: st.tree, form: dirtySheet ? st.form : null } }
    st.status = 'conflict'
  }

  return {
    get state() {
      return { ...st }
    },
    /** First load: the sheet from the server and whatever this device still had pending. */
    load(sheet) {
      st.form = { ...pickSheet(sheet), cover: sheet.cover }
      st.tree = treeOf(sheet)
      base = st.tree
      st.version = sheet.version
      st.pool = (sheet.chapters || []).filter((c) => !c.guest)
      st.status = 'idle'
      const local = localCopy.read(bookId, storage)
      if (local && (local.tree || local.form)) {
        const mineTree = local.tree ? refreshFacts(withKeys(local.tree), factsOf(st.tree, new Map((sheet.chapters || []).map((c) => [c.writingId, c])))) : st.tree
        const mineForm = local.form ? { ...st.form, ...local.form } : null
        const sameSheet = !mineForm || SHEET_FIELDS.every((k) => k === 'cover' ? (mineForm.cover?.id ?? null) === (sheet.cover?.id ?? null) : (mineForm[k] ?? '') === (sheet[k] ?? ''))
        if (signature(mineTree) === signature(st.tree) && sameSheet) {
          // already on the server (the tab closed while the answer was on its way): nothing to decide
          localCopy.clear(bookId, storage)
        } else if (local.baseVersion === sheet.version) {
          // nothing changed on the server since: send what was left here
          st.tree = mineTree
          if (mineForm) st.form = mineForm
          dirtyTree = !!local.tree && signature(mineTree) !== signature(base)
          dirtySheet = !!mineForm
          if (dirtySheet || dirtyTree) {
            st.status = 'dirty'
            emit()
            run()
            return
          }
          localCopy.clear(bookId, storage)
        } else {
          st.conflict = { theirs: sheet, mine: { tree: mineTree, form: mineForm }, restored: true }
          st.status = 'conflict'
        }
      }
      emit()
    },
    edit(patch) {
      st.form = { ...st.form, ...patch }
      dirtySheet = true
      schedule()
    },
    /** Repaint facts that are saved elsewhere (a writing's tags): the book itself has nothing new to send. */
    touch(fn) {
      st.tree = fn(st.tree)
      emit()
    },
    change(fn) {
      const next = fn(st.tree)
      if (next === st.tree) return false
      st.tree = next
      dirtyTree = true
      schedule()
      return true
    },
    /** Send now what is pending (before reading, downloading, publishing…). */
    async flush() {
      clearTimeout(timer)
      if (inflight) await inflight
      if (dirtySheet || dirtyTree) await run()
      if (inflight) await inflight
      return st.status !== 'conflict' && st.status !== 'offline' && st.status !== 'error'
    },
    /** The person decides a conflict: keep this device's version, or the book's. */
    resolve(choice) {
      const c = st.conflict
      if (!c) return
      st.conflict = null
      if (choice === 'mine') {
        const { tree, form } = c.mine
        takeServer(c.theirs, null)
        st.tree = tree
        dirtyTree = true
        if (form) {
          st.form = form
          dirtySheet = true
        }
        st.status = 'dirty'
        keepLocal()
        emit()
        run()
      } else {
        dirtySheet = dirtyTree = false
        st.form = { ...pickSheet(c.theirs), cover: c.theirs.cover }
        st.tree = treeOf(c.theirs)
        takeServer(c.theirs, null)
        localCopy.clear(bookId, storage)
        st.status = 'idle'
        emit()
      }
    },
    /** Back online: whatever waited goes out. */
    retry() {
      if (st.status === 'offline' || st.status === 'error') {
        st.status = 'dirty'
        emit()
        run()
      }
    },
    dispose() {
      clearTimeout(timer)
      keepLocal()
    },
  }
}
