// Spanish syllable breaks, conservative: never between two vowels, never splitting ch, ll, rr or a
// consonant from the l/r it forms a group with. Used only to avoid wide gaps in justified lines.
const VOWEL = /[aeiouáéíóúü]/i
const PAIRS = new Set(['ch', 'll', 'rr', 'pr', 'br', 'tr', 'dr', 'cr', 'gr', 'fr', 'kr', 'pl', 'bl', 'cl', 'gl', 'fl', 'kl'])

/** Positions where a word may be cut (index of the first letter of the next part). */
export function breakPoints(word, { before = 2, after = 3 } = {}) {
  if (word.length < before + after || !/^\p{L}+$/u.test(word)) return []
  const w = word.toLowerCase()
  const out = []
  let i = 0
  while (i < w.length && !VOWEL.test(w[i])) i++
  while (i < w.length) {
    while (i < w.length && VOWEL.test(w[i])) i++
    let j = i
    while (j < w.length && !VOWEL.test(w[j])) j++
    if (j >= w.length) break
    const cluster = w.slice(i, j)
    if (cluster.length) {
      let cut
      if (cluster.length === 1) cut = i
      else if (PAIRS.has(cluster.slice(-2))) cut = j - 2
      else cut = j - 1
      if (cut >= before && w.length - cut >= after) out.push(cut)
    }
    i = j
  }
  return out
}
