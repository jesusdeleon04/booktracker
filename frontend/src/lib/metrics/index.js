// The metrical engine of the writing machine (P1–P3): syllables, verses, rhymes and forms. Pure, on this device.
import { estimateForm, rhymeScheme } from './stanza.js'
import { scanVerse } from './verse.js'

export { syllabify, stressType, ATONIC } from './syllables.js'
export { scanVerse, scanPoem, verseName, arte, endecasilaboType } from './verse.js'
export { rhymeScheme, estimateForm } from './stanza.js'

const cache = new Map()
const CACHE_MAX = 4000

/** scanVerse with a memory of lines already measured: editing one verse re-measures only that one. */
export function scanLine(line) {
  if (cache.has(line)) return cache.get(line)
  const s = line.trim() ? scanVerse(line) : null
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value)
  cache.set(line, s)
  return s
}

/** Everything the «Verso» tab shows, for a whole poem. */
export function analyzePoem(text, options = {}) {
  const lines = String(text || '').split('\n')
  const verses = lines.map((l, i) => ({ line: i, text: l, scan: scanLine(l) }))
  const counts = {}
  for (const v of verses) if (v.scan) counts[v.scan.count] = (counts[v.scan.count] || 0) + 1
  const dominant = Number(Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0]) || null
  for (const v of verses) {
    if (!v.scan) continue
    v.fitted = v.scan.count
    v.fitMethod = 'regla'
    if (dominant && v.scan.count !== dominant && v.scan.min <= dominant && dominant <= v.scan.max) {
      v.fitted = dominant
      v.fitMethod = 'heuristica'
    }
  }
  const form = verses.some((v) => v.scan) ? estimateForm(text, options) : null
  return { verses, dominant, form, scheme: form ? form.scheme : rhymeScheme(text, options).scheme }
}

export const cacheSize = () => cache.size
