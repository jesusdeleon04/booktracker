// Proofreading in the browser, part 2: the dictionary (Hunspell, Spanish rla-es, through nspell).
// This file is the part that does not depend on a Web Worker, so it can be tested directly.
import { readable } from './rules'

const WORD = /\p{L}+(?:['’]\p{L}+)?/gu
let seq = 0

/** Words the dictionary should not judge: with digits around, all capitals (acronyms), one letter. */
function skippable(word, text, start, end) {
  if (word.length < 2) return true
  if (word === word.toUpperCase() && word.length <= 6) return true
  if (/\d/.test(text[start - 1] || '') || /\d/.test(text[end] || '')) return true
  return false
}

/**
 * Words the dictionary does not know, as findings. `personal` is the person's own dictionary (lower
 * case); `skip` are [start, end) ranges a rule already reported (its answer is better). Suggestions come
 * for the first `maxSuggest` unknown words only: the rest ask for them when opened.
 */
export function spellFindings(spell, raw, { personal = [], skip = [], maxSuggest = 40 } = {}) {
  const text = readable(raw)
  const mine = new Set(personal.map((w) => w.toLowerCase()))
  const out = []
  const cache = new Map()
  let suggested = 0
  WORD.lastIndex = 0
  let m
  while ((m = WORD.exec(text))) {
    const word = m[0]
    const start = m.index
    const end = start + word.length
    if (skippable(word, text, start, end) || mine.has(word.toLowerCase())) continue
    if (skip.some(([a, b]) => start < b && end > a)) continue
    let known = cache.get(word)
    if (known == null) {
      known = spell.correct(word)
      cache.set(word, known)
    }
    if (known) continue
    let suggestions = null
    if (suggested < maxSuggest) {
      suggestions = spell.suggest(word).slice(0, 3)
      suggested++
    }
    out.push({ id: `d${(seq++).toString(36)}`, start, end, text: word, kind: 'error', category: 'ortografía', method: 'diccionario',
      message: 'No está en el diccionario.', suggestions: suggestions || [], more: suggestions == null })
  }
  return out
}
