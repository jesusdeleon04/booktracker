// One shared revision per book for the whole Atlas (Bloque 4). Every change sent through atlasApi bumps it; every view
// (Portada, Fichas, Relaciones, Cronología, Resonancias, Huella, Hallazgos, the editor's drawer) reads it and reloads its
// data when it moves. Other tabs of the same browser hear it through a BroadcastChannel. GETs made at the same revision
// share one request (no duplicates when several views ask at once); a bump forgets them.
import { useSyncExternalStore } from 'react'

const revs = new Map()
const subs = new Set()
const inflight = new Map()
const chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('atlas-revision') : null

export function revisionOf(bookId) {
  return revs.get(String(bookId)) || 0
}

export function bump(bookId, local = true) {
  if (bookId == null) return
  const k = String(bookId)
  revs.set(k, revisionOf(k) + 1)
  for (const key of [...inflight.keys()]) if (key.startsWith(`${k}|`)) inflight.delete(key)
  subs.forEach((f) => f())
  if (local) chan?.postMessage(k)
}

if (chan) chan.onmessage = (e) => bump(e.data, false)

function subscribe(f) {
  subs.add(f)
  return () => subs.delete(f)
}

/** The book's revision, as React state: put it in the dependencies of whatever loads Atlas data. */
export function useAtlasRevision(bookId) {
  return useSyncExternalStore(subscribe, () => revisionOf(bookId), () => 0)
}

/** One request per (book, url, params, revision): views that ask for the same thing at once share it. */
export function shared(bookId, key, fetcher) {
  const k = `${bookId}|${key}|${revisionOf(bookId)}`
  if (!inflight.has(k)) {
    const p = fetcher().catch((err) => {
      inflight.delete(k)
      throw err
    })
    inflight.set(k, p)
  }
  return inflight.get(k)
}
