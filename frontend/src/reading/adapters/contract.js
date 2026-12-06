/**
 * The contract every reading adapter fulfils, so <ReadingRoom> never knows which
 * kind of book it is showing (EPUB, PDF, a Studio category read as a book…).
 *
 * Lifecycle:   open(source) → render(container, opts) → … → destroy()
 *
 *   capabilities  { reflow, toc, search, highlights, scroll, spread, edition, bookStyles }  booleans; the room
 *                 hides every control the adapter cannot honour.
 *   open(source, {signal, onProgress}) → {meta:{title, author, language}, toc:[{id, label, level, target}]}
 *   render(container, {settings, edition, theme, locator})   mounts and goes to `locator` (or the start)
 *   goTo(target)    target: a locator the adapter emitted, a toc item's `target`, or {fraction}
 *   next() / prev()
 *   position() → {locator, fraction, label, page?, chapter?}   `locator` is opaque to the room
 *   search(query, {signal}) → async iterable of {locator, excerpt, label}
 *   applySettings(settings, edition, theme, layout)   layout: {spread} — whether the room shows two pages;
 *                 the room measures the stage, so adapters must not decide that from their own (narrower) container
 *   setHighlights([{id, locator, color}])
 *   on(event, fn) → off     events: 'relocate' (position), 'select' ({locator, quote, rect, chapter, page}),
 *                           'highlight' ({id, rect}), 'input' ({type: 'next'|'prev'|'tap'|'key', key?}),
 *                           'error' (Error)
 *   destroy()
 */

export const REQUIRED_METHODS = ['open', 'render', 'goTo', 'next', 'prev', 'position', 'search', 'applySettings', 'setHighlights', 'on', 'destroy']
export const CAPABILITIES = ['reflow', 'toc', 'search', 'highlights', 'scroll', 'spread', 'edition', 'bookStyles']

/** Throws a readable error when an adapter does not meet the contract. */
export function assertAdapter(adapter) {
  const missing = REQUIRED_METHODS.filter((m) => typeof adapter?.[m] !== 'function')
  if (missing.length) throw new Error(`El adaptador no cumple el contrato: faltan ${missing.join(', ')}`)
  const caps = adapter.capabilities
  if (!caps || typeof caps !== 'object') throw new Error('El adaptador debe declarar `capabilities`.')
  const unknown = Object.keys(caps).filter((c) => !CAPABILITIES.includes(c))
  if (unknown.length) throw new Error(`Capacidades desconocidas: ${unknown.join(', ')}`)
  return adapter
}

/** Tiny event emitter used by the adapters. */
export function createEmitter() {
  const handlers = new Map()
  return {
    on(event, fn) {
      if (!handlers.has(event)) handlers.set(event, new Set())
      handlers.get(event).add(fn)
      return () => handlers.get(event)?.delete(fn)
    },
    emit(event, payload) {
      handlers.get(event)?.forEach((fn) => {
        try {
          fn(payload)
        } catch (err) {
          console.error(err)
        }
      })
    },
    clear: () => handlers.clear(),
  }
}

/** Shared by the adapters: the section/chapter nearest to a table of contents. */
export function flattenToc(items = [], level = 0, out = []) {
  for (const it of items) {
    out.push({ id: it.id ?? `${out.length}`, label: (it.label || '').trim() || '…', level, target: it.target ?? it.href })
    if (it.subitems?.length) flattenToc(it.subitems, level + 1, out)
  }
  return out
}
