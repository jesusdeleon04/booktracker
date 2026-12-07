// Search and replace inside the text of a writing (pure functions, no React).
//
// The text is plain: media markers ([[imagen:…]], [[audio:…]], [[salto]]) are whole lines and are never
// matched or changed. Options:
//   matchCase  «Casa» is not «casa»            (default: off)
//   accents    «canción» is not «cancion»      (default: off, so a search without accents finds both)
//   wholeWord  «mar» does not find «amar»       (default: off)
import { findBlocks, findBreaks } from './studioBlocks'

const MARK = /\p{M}/gu
const WORDCHAR = /[\p{L}\p{N}_]/u

/** The text folded for comparison, with where each folded character came from in the original. */
function fold(text, { matchCase = false, accents = false } = {}) {
  let out = ''
  const at = []
  for (let i = 0; i < text.length; i++) {
    let c = text[i]
    if (!accents) c = c.normalize('NFD').replace(MARK, '')
    if (!matchCase) c = c.toLocaleLowerCase('es')
    for (let k = 0; k < c.length; k++) {
      out += c[k]
      at.push(i)
    }
  }
  at.push(text.length)
  return { out, at }
}

/** Ranges [{start, end}] of the original text that are inside media marker lines. */
function lockedRanges(text) {
  return [...findBlocks(text).map((b) => ({ start: b.start, end: b.markerEnd })), ...findBreaks(text)]
}

/**
 * Every match of `query` in `text`, in order: [{ start, end }] (offsets of the original text).
 * Matches never overlap and never touch a media marker line.
 */
export function findAll(text = '', query = '', options = {}) {
  if (!query || !text) return []
  const { out, at } = fold(text, options)
  const q = fold(query, options).out
  if (!q) return []
  const locked = text.includes('[[') ? lockedRanges(text) : []
  const found = []
  let from = 0
  while (from <= out.length - q.length) {
    const i = out.indexOf(q, from)
    if (i < 0) break
    const start = at[i]
    let end = at[i + q.length - 1] + 1
    while (end < text.length && /\p{M}/u.test(text[end])) end++ // an accent written apart belongs to its letter
    const okWord = !options.wholeWord || ((start === 0 || !WORDCHAR.test(text[start - 1])) && (end >= text.length || !WORDCHAR.test(text[end])))
    const okLock = !locked.some((r) => start < r.end && end > r.start)
    if (okWord && okLock) {
      found.push({ start, end })
      from = i + q.length
    } else from = i + 1
  }
  return found
}

/**
 * Keeps the case of what is replaced when it is clear: «MAR» → «OCÉANO», «Mar» → «Océano».
 * Only when the search ignores case; otherwise the replacement goes in exactly as typed.
 */
export function caseLike(found, replacement, { matchCase = false } = {}) {
  if (matchCase || !replacement) return replacement
  const letters = found.replace(/[^\p{L}]/gu, '')
  if (!letters) return replacement
  if (letters.length > 1 && letters === letters.toLocaleUpperCase('es')) return replacement.toLocaleUpperCase('es')
  const first = letters[0]
  if (first === first.toLocaleUpperCase('es') && first !== first.toLocaleLowerCase('es')) {
    return replacement[0].toLocaleUpperCase('es') + replacement.slice(1)
  }
  return replacement
}

/** Replaces one match. Returns { text, caret } (caret just after the replacement). */
export function replaceOne(text, match, replacement, options = {}) {
  const r = caseLike(text.slice(match.start, match.end), replacement, options)
  return { text: text.slice(0, match.start) + r + text.slice(match.end), caret: match.start + r.length }
}

/** Replaces every match. Returns { text, count }. */
export function replaceAll(text, query, replacement, options = {}) {
  const matches = findAll(text, query, options)
  if (!matches.length) return { text, count: 0 }
  let out = ''
  let last = 0
  for (const m of matches) {
    out += text.slice(last, m.start) + caseLike(text.slice(m.start, m.end), replacement, options)
    last = m.end
  }
  return { text: out + text.slice(last), count: matches.length }
}

/** The match at or after `caret` (wrapping to the first one), as an index into `matches`. */
export function nextIndex(matches, caret = 0) {
  if (!matches.length) return -1
  const i = matches.findIndex((m) => m.start >= caret)
  return i < 0 ? 0 : i
}

/** A short excerpt around a match, for lists: { before, hit, after }. */
export function excerpt(text, match, room = 40) {
  const a = Math.max(0, match.start - room)
  const b = Math.min(text.length, match.end + room)
  const clean = (s) => s.replace(/\s+/g, ' ')
  return {
    before: (a > 0 ? '…' : '') + clean(text.slice(a, match.start)),
    hit: text.slice(match.start, match.end),
    after: clean(text.slice(match.end, b)) + (b < text.length ? '…' : ''),
  }
}
