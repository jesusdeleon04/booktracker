// Spanish syllables of a word, by rule (P1 · motor métrico). Pure functions, no dictionary, nothing leaves the device.
//
//   · Digraphs ch, ll, rr and the silent u of qu/gu before e/i are one consonant.
//   · «y» is a vowel at the end of a word or standing alone, a consonant before a vowel («mayo» = ma-yo).
//   · Vowels: a e o (and an accented í/ú) are strong; i u are weak. Two strong vowels make a hiatus (they may
//     merge by synaeresis, «sinéresis»); a weak one next to another vowel makes a diphthong (it may split by
//     diaeresis, «diéresis»). A written diaeresis («süave») always splits; «ü» after g is just a pronounced u.
//   · Consonants between nuclei: one goes with the next syllable; two split unless they are an inseparable
//     cluster (pr, bl, tr, dr…); three or four split so the cluster stays together.
//   · Stress: the written accent, else the penultimate syllable if the word ends in a vowel, n or s, else the last.

const STRONG = 'aeoáéóíú'
const WEAK = 'iuü'
const VOWELS = STRONG + WEAK
const ACCENTED = 'áéíóú'
const CLUSTERS = new Set(['pr', 'pl', 'br', 'bl', 'fr', 'fl', 'tr', 'dr', 'cr', 'cl', 'gr', 'gl', 'kr', 'kl'])

/** Words that carry no stress in a verse: articles, clitic pronouns, prepositions, conjunctions, relatives. */
export const ATONIC = new Set(
  ('el la lo los las mi tu su mis tus sus me te se nos os le les de del a al en con por para sin sobre tras ' +
    'entre hacia hasta desde que y e o u ni pero mas aunque si cuando donde como quien cual cuyo cuya tan ' +
    'un una unos unas').split(' '),
)

function units(word) {
  // [{ t: text, v: isVowel, strong, written: written diaeresis }]
  const w = word.toLowerCase()
  const out = []
  for (let i = 0; i < w.length; i++) {
    const c = w[i]
    const two = w.slice(i, i + 2)
    if (two === 'ch' || two === 'll' || two === 'rr') {
      out.push({ t: two, v: false })
      i++
      continue
    }
    if ((c === 'q' || c === 'g') && w[i + 1] === 'u' && w[i + 2] && 'eéií'.includes(w[i + 2])) {
      out.push({ t: c + 'u', v: false })
      i++
      continue
    }
    if (c === 'y') {
      const vowelNext = Boolean(w[i + 1]) && VOWELS.includes(w[i + 1])
      if (vowelNext) out.push({ t: c, v: false })
      else out.push({ t: c, v: true, strong: false, y: true })
      continue
    }
    if (VOWELS.includes(c)) {
      const written = c === 'ü' && w[i - 1] !== 'g'
      out.push({ t: c, v: true, strong: STRONG.includes(c), written })
      continue
    }
    out.push({ t: c, v: false })
  }
  return out
}

/** Syllables of one word: { syllables: [text], nuclei, stress (index or -1), synaeresis, diaeresis }.
 *  `synaeresis` = hiatuses that may merge (−1 each); `diaeresis` = diphthongs that may split (+1 each). */
export function syllabify(word) {
  const u = units(String(word || '').replace(/[^a-záéíóúüñ]/gi, ''))
  // vowel groups → nuclei
  const groups = [] // { start, end (exclusive unit indices), splits: [unit index where a new nucleus begins] }
  let synaeresis = 0
  let diaeresis = 0
  for (let i = 0; i < u.length; i++) {
    if (!u[i].v) continue
    let j = i
    while (j + 1 < u.length && u[j + 1].v) j++
    // split the run i..j into nuclei
    let start = i
    for (let k = i + 1; k <= j; k++) {
      const a = u[k - 1]
      const b = u[k]
      const hiatus = (a.strong && b.strong) || b.written || a.written
      if (hiatus) {
        groups.push({ start, end: k })
        if (a.strong && b.strong) synaeresis++
        start = k
      } else {
        diaeresis++
      }
    }
    groups.push({ start, end: j + 1 })
    i = j
  }
  if (!groups.length) return { syllables: [word], nuclei: 0, stress: -1, synaeresis: 0, diaeresis: 0 }
  // consonants between nuclei
  const cuts = []
  for (let g = 1; g < groups.length; g++) {
    const from = groups[g - 1].end
    const to = groups[g].start
    const cons = u.slice(from, to).map((x) => x.t)
    let cut
    if (cons.length === 0) cut = from
    else if (cons.length === 1) cut = from
    else if (cons.length === 2) cut = CLUSTERS.has(cons.join('')) ? from : from + 1
    else if (cons.length === 3) cut = CLUSTERS.has(cons.slice(1).join('')) ? from + 1 : from + 2
    else cut = to - 2
    cuts.push(cut)
  }
  const syllables = []
  let prev = 0
  for (const c of [...cuts, u.length]) {
    syllables.push(u.slice(prev, c).map((x) => x.t).join(''))
    prev = c
  }
  // stress
  let stress = groups.findIndex((g) => u.slice(g.start, g.end).some((x) => ACCENTED.includes(x.t)))
  if (stress < 0) {
    const plain = String(word).toLowerCase().replace(/[^a-záéíóúüñ]/g, '')
    const llana = /[aeiouns]$/.test(plain) && !/y$/.test(plain)
    stress = groups.length === 1 ? 0 : llana ? groups.length - 2 : groups.length - 1
  }
  return { syllables, nuclei: groups.length, stress, synaeresis, diaeresis }
}

/** 'aguda' | 'llana' | 'esdrújula' | 'sobresdrújula' from a syllabify() result. */
export function stressType(s) {
  const fromEnd = s.nuclei - 1 - s.stress
  return ['aguda', 'llana', 'esdrújula'][fromEnd] || 'sobresdrújula'
}
