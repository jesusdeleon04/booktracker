// Metrical syllables of a Spanish verse (P1 · motor métrico). Pure functions.
//
// Every reading says how it was made. The preferred reading applies synalepha («sinalefa») between a word that
// ends in a vowel and one that begins with a vowel, and nothing else. The range of the verse goes from the
// shortest reading (every synalepha, also across a silent h, and every synaeresis) to the longest (no
// synalepha, every diaeresis). A word that is only a vowel («y», «o», «a») between two vowels joins one side
// only in the preferred reading («rosa y azucena»). Then the end of the verse: an oxytone («aguda») adds one,
// a proparoxytone («esdrújula») takes one away. A verse of 13 or more may break into two halves
// («hemistiquios», 7+7 or 6+6), each counted on its own with no synalepha across the break.
import { ATONIC, stressType, syllabify } from './syllables.js'

const WORD = /[a-záéíóúüñ]+/gi
const VOWEL_START = /^[aeiouáéíóúü]/i
const VOWEL_END = /[aeiouáéíóúüy]$/i
const SINGLE_VOWEL = new Set(['y', 'e', 'o', 'u', 'a'])
const NAMES = {
  2: 'bisílabo', 3: 'trisílabo', 4: 'tetrasílabo', 5: 'pentasílabo', 6: 'hexasílabo', 7: 'heptasílabo', 8: 'octosílabo',
  9: 'eneasílabo', 10: 'decasílabo', 11: 'endecasílabo', 12: 'dodecasílabo', 13: 'tridecasílabo', 14: 'alejandrino',
}
const ADJUST = { aguda: 1, llana: 0, esdrújula: -1, sobresdrújula: -2 }

export function verseName(n) {
  if (!n || n < 1) return ''
  return NAMES[n] || (n === 1 ? 'monosílabo' : `verso de ${n} sílabas`)
}

export function arte(n) {
  return n >= 9 ? 'mayor' : 'menor'
}

function wordsOf(line) {
  const out = []
  for (const m of String(line || '').matchAll(WORD)) {
    const text = m[0]
    const lower = text.toLowerCase()
    const syl = syllabify(lower)
    out.push({ text, lower, at: m.index, syl, tonic: !(ATONIC.has(lower) && syl.nuclei <= 2) && syl.nuclei > 0 })
  }
  return out
}

/** Junction between words i and i+1: 'pure' (vowel + vowel), 'h' (vowel + silent h + vowel) or null. */
function junction(a, b) {
  if (!VOWEL_END.test(a.lower) || a.syl.nuclei === 0) return null
  // a final «y» after a vowel («soy», «rey», «hay») is a consonant before the next vowel (so-yun): no synalepha.
  // Only the conjunction «y» on its own joins like a vowel.
  if (a.lower.endsWith('y') && a.lower !== 'y') return null
  if (VOWEL_START.test(b.lower) || b.lower === 'y') return 'pure'
  if (/^h[aeiouáéíóú]/.test(b.lower) && !/^hie|^hue|^hui/.test(b.lower)) return 'h'
  return null
}

function count(words, { pureJoin = true, hJoin = false, merge = false, split = false } = {}) {
  // -> { phon, joins: Set(index i: word i joins word i+1) }
  let phon = 0
  const joins = new Set()
  words.forEach((w) => {
    phon += w.syl.nuclei + (merge ? -w.syl.synaeresis : 0) + (split ? w.syl.diaeresis : 0)
  })
  for (let i = 0; i + 1 < words.length; i++) {
    const kind = junction(words[i], words[i + 1])
    if (!kind || (kind === 'pure' && !pureJoin) || (kind === 'h' && !hJoin)) continue
    const lone = SINGLE_VOWEL.has(words[i].lower) && joins.has(i - 1)
    if (lone && pureJoin && !hJoin && !merge) continue // «rosa y azucena»: the lone vowel joins one side only
    joins.add(i)
    phon -= 1
  }
  return { phon, joins }
}

function ending(words) {
  const last = [...words].reverse().find((w) => w.syl.nuclei > 0)
  if (!last) return { type: 'llana', adjust: 0 }
  const type = last.syl.nuclei === 1 ? 'aguda' : stressType(last.syl)
  return { type, adjust: ADJUST[type] }
}

/** Positions (1-based, metrical) of the stressed syllables of the tonic words, for a given set of joins. */
function stressMap(words, joins) {
  const out = []
  let pos = 0
  words.forEach((w, i) => {
    const start = pos - (joins.has(i - 1) ? 1 : 0)
    if (w.tonic && w.syl.stress >= 0) out.push(start + w.syl.stress + 1)
    pos = start + w.syl.nuclei
  })
  return out
}

function cased(w) {
  // the syllables in the word's own spelling (syllabify works in lower case; the lengths match letter for letter)
  const letters = w.text.replace(/[^a-záéíóúüñ]/gi, '')
  let at = 0
  return w.syl.syllables.map((s) => {
    const piece = letters.slice(at, at + s.length)
    at += s.length
    return piece
  })
}

function display(words, joins) {
  return words.map((w, i) => cased(w).join('-') + (joins.has(i) ? '‿' : ' ')).join('').trim()
}

function half(words) {
  const p = count(words)
  return p.phon + ending(words).adjust
}

/** One verse → { count, min, max, name, arte, ending, stresses, hemistichs, display, method, readings }. */
export function scanVerse(line) {
  const words = wordsOf(line)
  if (!words.length) return null
  const end = ending(words)
  const pref = count(words)
  const shortest = count(words, { hJoin: true, merge: true })
  const longest = count(words, { pureJoin: false, split: true })
  let total = pref.phon + end.adjust
  let hemistichs = null
  if (total >= 13) {
    for (let k = 1; k < words.length; k++) {
      const a = half(words.slice(0, k))
      const b = half(words.slice(k))
      if ((a === 7 && b === 7) || (a === 6 && b === 6)) {
        hemistichs = [a, b]
        total = a + b
        break
      }
    }
  }
  const min = Math.min(total, shortest.phon + end.adjust)
  const max = Math.max(total, longest.phon + end.adjust)
  const readings = []
  const hOnly = count(words, { hJoin: true })
  if (hOnly.phon + end.adjust !== total && !hemistichs) {
    readings.push({ count: hOnly.phon + end.adjust, how: 'sinalefa también ante h muda', display: display(words, hOnly.joins) })
  }
  const merged = count(words, { merge: true })
  if (merged.phon !== pref.phon) readings.push({ count: merged.phon + end.adjust, how: 'con sinéresis', display: display(words, merged.joins) })
  const stresses = stressMap(words, pref.joins)
  return {
    count: total,
    min,
    max,
    name: verseName(total),
    arte: arte(total),
    ending: end.type,
    stresses,
    hemistichs,
    kind: total === 11 ? endecasilaboType(stresses) : null,
    display: display(words, pref.joins),
    method: 'regla',
    readings,
  }
}

/** Accents of an hendecasyllable (1-based positions; the 10th is always stressed). */
export function endecasilaboType(stresses) {
  const s = new Set(stresses)
  if (s.has(6) && s.has(2)) return 'heroico'
  if (s.has(6) && s.has(3)) return 'melódico'
  if (s.has(6) && s.has(1)) return 'enfático'
  if (s.has(4) && s.has(8)) return 'sáfico'
  if (s.has(4) && s.has(7)) return 'galaico'
  if (s.has(4) && s.has(6)) return 'a la francesa'
  return null
}

/** A whole poem: each verse, the dominant measure and, where a verse's range allows it, the reading that fits
 *  that measure (a declared heuristic, never imposed). */
export function scanPoem(text) {
  const lines = String(text || '').split('\n')
  const verses = lines.map((l, i) => ({ line: i, text: l, scan: l.trim() ? scanVerse(l) : null }))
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
  return { verses, dominant, name: verseName(dominant), arte: dominant ? arte(dominant) : null }
}
