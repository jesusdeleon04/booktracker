// The page's side of the dictionary: one Web Worker, loaded only when the person asks for a review.
// The package only exports its Node loader: its two files are taken straight from it as assets.
import affUrl from '../../../node_modules/dictionary-es/index.aff?url'
import dicUrl from '../../../node_modules/dictionary-es/index.dic?url'
import thesaurusUrl from './thesaurus/th_es_v2.dat?url'

let worker = null
let loading = null
let next = 0
const waiting = new Map()

function call(msg) {
  return new Promise((resolve, reject) => {
    const id = ++next
    waiting.set(id, { resolve, reject })
    worker.postMessage({ ...msg, id })
  })
}

/** Starts the dictionary (once). Resolves when it can check. */
export function loadSpeller() {
  if (loading) return loading
  worker = new Worker(new URL('./spell.worker.js', import.meta.url), { type: 'module' })
  worker.onmessage = (e) => {
    const w = waiting.get(e.data.id)
    if (!w) return
    waiting.delete(e.data.id)
    e.data.ok ? w.resolve(e.data) : w.reject(new Error(e.data.error))
  }
  loading = call({ type: 'load', aff: affUrl, dic: dicUrl }).catch((err) => {
    loading = null
    worker?.terminate()
    worker = null
    throw err
  })
  return loading
}

export async function spellCheck(text, options) {
  await loadSpeller()
  return (await call({ type: 'check', text, options })).findings
}

export async function rhymesFor(word) {
  await loadSpeller()
  return (await call({ type: 'rhymes', word })).rhymes
}

export async function synonymsFor(word) {
  await loadSpeller()
  return (await call({ type: 'synonyms', word, url: thesaurusUrl })).synonyms
}

export async function spellSuggest(word) {
  await loadSpeller()
  return (await call({ type: 'suggest', word })).suggestions
}
