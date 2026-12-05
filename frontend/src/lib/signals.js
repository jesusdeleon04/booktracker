// The reader's gestures, sent in small batches that never block the interface.
//
// Events wait in memory and localStorage (one queue per account) and go out
// every few seconds, when there are enough, or when the page is hidden.
// Everything here fails silently: losing a signal is harmless, an error toast
// about it would not be. Weights live on the server (services/rec_config.py).
import { authHeaders } from './api'

let settings = { batchSize: 20, flushSeconds: 15, readMinSeconds: 8, wordsPerSecond: 4, dwellMinSeconds: 5, dwellCapSeconds: 300 }
let owner = null // unknown until the app has booted
let enabled = true
let queue = []
let sending = null
let timer = null
const seenCards = new Set()
let syncedCollection = null
const RETRACTIONS = new Set(['unsave', 'unfavorite']) // always sent: forgetting is not learning

const storageKey = () => `bt-signals-queue:${owner}`
const newId = () => globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

function persist() {
  if (!owner) return
  try {
    localStorage.setItem(storageKey(), JSON.stringify(queue.slice(-300)))
  } catch {
    /* private mode or full: the queue lives in memory */
  }
}

export const signalSettings = () => settings

export function configureSignals({ client, accountId, learn }) {
  settings = { ...settings, ...(client || {}) }
  const first = !owner
  owner = accountId || 'local'
  if (first) {
    try {
      queue = [...JSON.parse(localStorage.getItem(storageKey()) || '[]'), ...queue]
    } catch {
      /* unreadable: start again */
    }
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushSignals({ leaving: true }))
    window.addEventListener('pagehide', () => flushSignals({ leaving: true }))
    timer = timer || setInterval(() => flushSignals(), settings.flushSeconds * 1000)
  }
  setLearning(learn)
}

export function setLearning(learn) {
  enabled = learn !== false
  if (!enabled) {
    queue = queue.filter((e) => RETRACTIONS.has(e.kind))
    persist()
  }
}

export function track(event) {
  if (!enabled && !RETRACTIONS.has(event.kind)) return
  queue.push({ id: newId(), at: new Date().toISOString(), ...event })
  persist()
  if (queue.length >= settings.batchSize) flushSignals()
}

/** Send what is waiting. `keepalive` requests survive the page being closed. */
export function flushSignals({ leaving = false } = {}) {
  if (!owner || !queue.length) return sending || Promise.resolve()
  if (sending && !leaving) return sending
  // keepalive bodies are limited to 64 KB in total.
  const batch = []
  let size = 0
  while (queue.length && batch.length < 100) {
    const length = JSON.stringify(queue[0]).length
    if (batch.length && size + length > 40000) break
    size += length
    batch.push(queue.shift())
  }
  persist()
  const run = fetch('/api/events', {
    method: 'POST',
    keepalive: size < 60000,
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ events: batch }),
  })
    .then((res) => {
      if (!res.ok && res.status !== 400) throw new Error(String(res.status))
      return true
    })
    .catch(() => {
      queue = [...batch, ...queue].slice(-300)
      persist()
      return false
    })
    .then((ok) => {
      sending = null
      return ok && queue.length && !leaving ? flushSignals() : undefined
    })
  sending = run
  return run
}

// ── what describes a book or a poem ────────────────────────────────────────

export function bookKey(item) {
  if (!item) return null
  if (item.catalogId) return item.catalogId
  if (typeof item.id === 'string' && item.id.includes(':')) return item.id
  return item.id ? `lib:${item.id}` : null
}

const bookSnapshot = (b, description) => ({
  title: b.title,
  authors: (b.authors || []).slice(0, 4),
  genres: (b.genres || []).slice(0, 4),
  themes: (b.themes || []).slice(0, 6),
  categories: (b.categories || []).slice(0, 15),
  description: (b.description || '').slice(0, description),
})

export function trackBook(item, kind, { value, shelf } = {}) {
  const key = bookKey(item)
  if (!key) return
  track({ type: 'book', kind, key, value, shelf, item: bookSnapshot(item, kind === 'impression' ? 200 : 900) })
}

// Verses travel only when the poem is free everywhere; the server reads their
// themes and does not keep the text. Notes are never sent.
function poemSnapshot(p, category) {
  const lines = p.rights?.universal && p.rights?.allowsFullText ? p.lines : null
  const text = lines ? lines.join('\n') : p.text || ''
  return { title: p.title, author: p.author?.name || '', text: text.slice(0, 2000), category: category || '' }
}

export function trackPoem(key, poem, kind, { value, shelf, category, at } = {}) {
  if (!key) return
  const event = { type: 'poem', kind, key, value, shelf, item: poem ? poemSnapshot(poem, category) : undefined }
  if (at) event.at = at
  track(event)
}

export function trackTopic(key) {
  track({ type: 'topic', kind: 'explore', key })
}

/** A recommendation was on screen: once per card, shelf and visit. */
export function trackSeen(key, send) {
  if (seenCards.has(key)) return
  seenCards.add(key)
  send()
}

/**
 * Tell the server what the collection holds now, so that what was removed stops
 * being kept (however it was removed), then what it holds (idempotent there).
 * Call it only after a collection has loaded successfully: empty means empty.
 */
export async function syncCollection(items, categories) {
  const saved = items.map((i) => i.pid)
  const favorites = items.filter((i) => i.isFavorite).map((i) => i.pid)
  const signature = JSON.stringify([saved, favorites])
  if (signature === syncedCollection) return
  syncedCollection = signature
  try {
    const res = await fetch('/api/events/collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ saved, favorites }),
    })
    if (!res.ok) throw new Error(String(res.status))
  } catch {
    syncedCollection = null // try again with the next load
    return
  }
  const names = Object.fromEntries(categories.map((c) => [c.id, c.name]))
  for (const it of items) {
    const extra = { category: names[it.categoryId], at: it.savedAt }
    trackPoem(it.pid, it, 'save', extra)
    if (it.isFavorite) trackPoem(it.pid, it, 'favorite', extra)
  }
}
