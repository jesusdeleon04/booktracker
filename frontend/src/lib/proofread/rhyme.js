// Spanish rhymes by rule, from the words of the dictionary the app already carries. All on this device.
//
//   consonant rhyme: every sound matches from the stressed vowel to the end  (camino · destino)
//   assonant rhyme:  only the vowels match from the stressed vowel           (camino · amigo)
//
// Sounds follow Latin American pronunciation: b = v, ll = y, c/z = s before e/i, g = j before e/i, h is silent.
import { COMMON } from './common'

const PLAIN = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u' }
const plain = (s) => s.replace(/[áéíóúü]/g, (c) => PLAIN[c])
const VOWEL = /[aeiouáéíóúü]/
const STRONG = /[aeoáéóíú]/ // an accented i or u counts as strong: it breaks the diphthong
const ACCENT = /[áéíóú]/

/** The word as it sounds, keeping its written accents (they say where the stress falls). */
export function sounds(word) {
  return word
    .toLowerCase()
    .replace(/h(?!$)/g, (h, i, s) => (s[i - 1] === 'c' ? h : '')) // «ch» keeps its h
    .replace(/qu(?=[eiéí])/g, 'k')
    .replace(/q/g, 'k')
    .replace(/gu(?=[eiéí])/g, 'G') // hard g, silent u
    .replace(/g(?=[eiéí])/g, 'j')
    .replace(/c(?=[eiéí])/g, 's')
    .replace(/ch/g, 'C')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/ll/g, 'y')
    .replace(/x/g, 'ks')
    .replace(/G/g, 'g')
    .replace(/y$/, 'i')
}

/** Syllable nuclei: [{ at, vowel }] — where each syllable's strongest vowel sits. */
function nuclei(s) {
  const out = []
  let group = null
  const close = () => {
    if (group) out.push(group)
    group = null
  }
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (!VOWEL.test(c)) {
      close()
      continue
    }
    const strong = STRONG.test(c)
    if (group && strong && group.strong) close()
    if (!group) group = { at: i, strong }
    else if (strong || !group.strong) {
      group.at = i // the strong one, or the second of two weak ones (ui → i)
      group.strong = group.strong || strong
    }
  }
  close()
  return out.map((n) => ({ at: n.at, vowel: plain(s[n.at]) }))
}

/** Where the word rhymes from: { consonant, assonant, syllables } or null for a word without vowels. */
export function rhymeOf(word) {
  const w = String(word || '').toLowerCase().trim()
  const s = sounds(w)
  const syl = nuclei(s)
  if (!syl.length) return null
  let stressed = syl.findIndex((n) => ACCENT.test(s[n.at]))
  if (stressed < 0) {
    const llana = /[aeiouáéíóúns]$/.test(w) // judged on the spelling: «rey», «ciudad» are agudas
    stressed = llana ? Math.max(0, syl.length - 2) : syl.length - 1
  }
  const from = syl.slice(stressed)
  return {
    consonant: plain(s.slice(from[0].at)),
    assonant: from[0].vowel + (from.length > 1 ? from[from.length - 1].vowel : ''),
    syllables: syl.length,
  }
}

const REGULAR = {
  ar: ['o', 'as', 'a', 'an', 'é', 'ó', 'aba', 'aban', 'ando', 'ado', 'ada', 'ará', 'e', 'en'],
  er: ['o', 'es', 'e', 'en', 'í', 'ió', 'ía', 'ían', 'iendo', 'ido', 'ida', 'erá', 'a', 'an'],
  ir: ['o', 'es', 'e', 'en', 'í', 'ió', 'ía', 'ían', 'iendo', 'ido', 'ida', 'irá', 'a', 'an'],
}

/** The words of a Hunspell .dic: lower-case entries only (no names or acronyms). */
export function wordsFromDic(dic) {
  const out = []
  for (const line of dic.split('\n')) {
    const w = line.split('/')[0].trim()
    if (w.length > 1 && /^[a-záéíóúüñ]+$/.test(w)) out.push(w)
  }
  return out
}

export function buildIndex(words) {
  return words.map((w) => ({ w, r: rhymeOf(w) })).filter((x) => x.r)
}

/**
 * Rhymes of `word`: { word, consonant: [...], assonant: [...] }. Dictionary entries first; when they are
 * few, plurals and regular verb forms are added, each one checked with `isWord`.
 */
export function findRhymes(index, word, { isWord = () => false, limit = 60 } = {}) {
  const target = word.toLowerCase()
  const key = rhymeOf(target)
  if (!key) return { word, consonant: [], assonant: [] }
  const consonant = new Map()
  const assonant = new Map()
  const add = (w, r, derived) => {
    if (w === target) return
    const into = r.consonant === key.consonant ? consonant : r.assonant === key.assonant ? assonant : null
    // usual words first (also their plural), then dictionary entries, then derived forms
    const usual = COMMON.has(w) || COMMON.has(w.replace(/e?s$/, ''))
    if (into && !into.has(w)) into.set(w, { w, score: (usual ? -200 : 0) + (derived ? 100 : 0) + Math.abs(r.syllables - key.syllables) * 4 + Math.abs(w.length - target.length) })
  }
  for (const { w, r } of index) add(w, r, false)
  if (target.endsWith('s')) for (const base of COMMON) {
    for (const f of [`${base}s`, `${base}es`]) {
      const r = rhymeOf(f)
      if (r && (r.consonant === key.consonant || r.assonant === key.assonant) && isWord(f)) add(f, r, false)
    }
  }
  if (consonant.size < 20) {
    const plural = target.endsWith('s')
    for (const { w } of index) {
      const forms = []
      if (plural) forms.push(/[aeiouáéó]$/.test(w) ? `${w}s` : `${w}es`)
      const verb = w.slice(-2)
      if (REGULAR[verb]) for (const end of REGULAR[verb]) forms.push(w.slice(0, -2) + end)
      for (const f of forms) {
        if (f[f.length - 1] !== target[target.length - 1]) continue // cheap first sieve
        const r = rhymeOf(f)
        if (r && r.consonant === key.consonant && isWord(f)) add(f, r, true)
      }
    }
  }
  const top = (m) => [...m.values()].sort((a, b) => a.score - b.score || a.w.localeCompare(b.w, 'es')).slice(0, limit).map((x) => x.w)
  return { word, consonant: top(consonant), assonant: top(assonant) }
}

/** The last word of the verse the caret is on (or of the verse above, on a fresh empty line). */
export function lastWordAt(text, caret) {
  const lines = String(text || '').slice(0, caret).split('\n')
  const rest = String(text || '').slice(caret).split('\n')[0]
  lines[lines.length - 1] += rest
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/^\s*\[\[/.test(lines[i])) continue
    const found = lines[i].match(/\p{L}+/gu)
    if (found) return found[found.length - 1]
  }
  return ''
}
