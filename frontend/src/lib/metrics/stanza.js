// Rhyme schemes and the form a poem seems to have (P2). Pure functions; the form is an estimate with its
// confidence and its reasons, never imposed.
//
// Rhyme comes from rhymeOf (lib/proofread/rhyme.js): consonant rhyme (every sound from the stressed vowel) is
// looked for first, then assonance (only the vowels). Letters run across the whole poem in order of
// appearance — capitals for arte mayor (9 syllables or more), small letters for arte menor — and a verse that
// rhymes with nothing gets «-». Latin American seseo by default (s = z = c before e/i); `distinguishSZ` keeps
// them apart.
import { rhymeOf } from '../proofread/rhyme'
import { scanVerse } from './verse.js'

const LAST_WORD = /([a-záéíóúüñ]+)[^a-záéíóúüñ]*$/i
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'

function stanzasOf(text) {
  const out = []
  let cur = []
  String(text || '')
    .split('\n')
    .forEach((line, i) => {
      if (line.trim()) cur.push({ line: i, text: line })
      else if (cur.length) {
        out.push(cur)
        cur = []
      }
    })
  if (cur.length) out.push(cur)
  return out
}

function keys(line, distinguishSZ) {
  const m = String(line).match(LAST_WORD)
  if (!m) return null
  const word = m[1].toLowerCase()
  const r = rhymeOf(word)
  if (!r) return null
  let consonant = r.consonant
  if (distinguishSZ && /s/.test(consonant)) {
    const tail = word.slice(-Math.max(3, consonant.length))
    consonant += /z|c[eéií]/.test(tail) ? '|θ' : '|s'
  }
  return { consonant, assonant: r.assonant, word }
}

/** { stanzas: [{ verses: [{ line, text, letter, kind: 'consonante'|'asonante'|null, count }], scheme }], scheme } */
export function rhymeScheme(text, { distinguishSZ = false } = {}) {
  const stanzas = stanzasOf(text)
  const verses = stanzas.flat().map((v) => ({ ...v, keys: keys(v.text, distinguishSZ), scan: scanVerse(v.text) }))
  const byConsonant = {}
  verses.forEach((v, i) => v.keys && (byConsonant[v.keys.consonant] ||= []).push(i))
  const group = new Array(verses.length).fill(null)
  const kind = new Array(verses.length).fill(null)
  for (const idx of Object.values(byConsonant)) {
    if (idx.length < 2) continue
    idx.forEach((i) => {
      group[i] = 'c:' + verses[i].keys.consonant
      kind[i] = 'consonante'
    })
  }
  // Assonance: verses left without a consonant partner. A consonant group that shares their assonance joins
  // them (a romance whose even verses happen to rhyme fully now and then is still one assonance).
  const byAssonant = {}
  verses.forEach((v, i) => v.keys && group[i] === null && (byAssonant[v.keys.assonant] ||= []).push(i))
  for (const [key, loose] of Object.entries(byAssonant)) {
    const joined = verses.map((v, i) => i).filter((i) => group[i] !== null && verses[i].keys.assonant === key)
    if (loose.length + joined.length < 2) continue
    ;[...loose, ...joined].forEach((i) => {
      group[i] = 'a:' + key
      kind[i] = 'asonante'
    })
  }
  const letterOf = {}
  let next = 0
  const out = verses.map((v, i) => {
    let letter = '-'
    if (group[i]) {
      if (!(group[i] in letterOf)) letterOf[group[i]] = LETTERS[next++ % LETTERS.length]
      letter = letterOf[group[i]]
      if (v.scan && v.scan.count >= 9) letter = letter.toUpperCase()
    }
    return { line: v.line, text: v.text, letter, kind: kind[i], count: v.scan ? v.scan.count : 0, rhyme: v.keys }
  })
  let at = 0
  const result = stanzas.map((s) => {
    const vs = out.slice(at, at + s.length)
    at += s.length
    return { verses: vs, scheme: vs.map((v) => v.letter).join('') }
  })
  return { stanzas: result, scheme: result.map((s) => s.scheme).join(' ') }
}

function share(arr, pred) {
  return arr.length ? arr.filter(pred).length / arr.length : 0
}

function sameShape(scheme, pattern) {
  // «ABBA» matches «CDDC»: same equalities, letters free
  if (scheme.length !== pattern.length) return false
  const map = {}
  const back = {}
  for (let i = 0; i < scheme.length; i++) {
    const a = scheme[i].toLowerCase()
    const b = pattern[i].toLowerCase()
    if (b === '-') {
      if (a !== '-' && scheme.toLowerCase().split(a).length > 2 && pattern[i] === '-') continue
      continue
    }
    if (a === '-') return false
    if ((a in map && map[a] !== b) || (b in back && back[b] !== a)) return false
    map[a] = b
    back[b] = a
  }
  return true
}

const STANZAS = [
  // [name, verses, meter test, pattern]
  ['pareado', 2, null, 'aa'],
  ['terceto', 3, 'mayor', 'aba'],
  ['haiku', 3, [5, 7, 5], null],
  ['redondilla', 4, 'menor', 'abba'],
  ['cuarteta', 4, 'menor', 'abab'],
  ['cuarteto', 4, 'mayor', 'abba'],
  ['serventesio', 4, 'mayor', 'abab'],
  ['quintilla', 5, 'menor', null],
  ['lira', 5, [7, 11, 7, 7, 11], 'ababb'],
  ['octava real', 8, 11, 'abababcc'],
  ['décima espinela', 10, 8, 'abbaaccddc'],
]

function stanzaForm(st) {
  const counts = st.verses.map((v) => v.count)
  const scheme = st.scheme
  const fits = []
  for (const [name, n, meter, pattern] of STANZAS) {
    if (st.verses.length !== n) continue
    let ok = 1
    if (Array.isArray(meter)) ok *= counts.every((c, i) => c === meter[i]) ? 1 : 0.3
    else if (meter === 'mayor') ok *= share(counts, (c) => c >= 9)
    else if (meter === 'menor') ok *= share(counts, (c) => c <= 8)
    else if (typeof meter === 'number') ok *= share(counts, (c) => c === meter)
    if (pattern) ok *= sameShape(scheme, pattern) ? 1 : 0.2
    if (name === 'quintilla') ok *= scheme.includes('-') ? 0.3 : 1
    if (ok >= 0.5) fits.push({ form: name, confidence: Math.round(ok * 100) / 100 })
  }
  return fits.sort((a, b) => b.confidence - a.confidence)
}

/** The form the poem seems to have: { form, confidence, reasons, method: 'heuristica', alternatives, stanzas }. */
export function estimateForm(text, options = {}) {
  const r = rhymeScheme(text, options)
  const verses = r.stanzas.flatMap((s) => s.verses)
  const counts = verses.map((v) => v.count)
  const n = verses.length
  const candidates = []
  const reasons = []
  const elevens = share(counts, (c) => c === 11)
  const eights = share(counts, (c) => c === 8)
  // sonnet
  if (n === 14) {
    const shape = r.stanzas.map((s) => s.verses.length).join('-')
    let c = elevens
    if (shape === '4-4-3-3') c = Math.min(1, c + 0.1)
    const q = r.stanzas.length === 4 && sameShape(r.stanzas[0].scheme + r.stanzas[1].scheme, 'abbaabba')
    if (q) c = Math.min(1, c + 0.2)
    candidates.push({ form: 'soneto', confidence: Math.round(Math.min(1, c) * 100) / 100 })
    reasons.push(`14 versos (${shape}), ${Math.round(elevens * 100)} % endecasílabos${q ? ', cuartetos ABBA ABBA' : ''}`)
  }
  // romance: octosyllables, even verses share an assonance, odd ones free
  if (n >= 6) {
    const even = verses.filter((_v, i) => i % 2 === 1)
    const odd = verses.filter((_v, i) => i % 2 === 0)
    const as = {}
    even.forEach((v) => v.rhyme && (as[v.rhyme.assonant] = (as[v.rhyme.assonant] || 0) + 1))
    const best = Math.max(0, ...Object.values(as))
    const evenShare = even.length ? best / even.length : 0
    const oddFree = share(odd, (v) => v.letter === '-')
    const c = evenShare * (0.5 + 0.5 * eights) * (0.7 + 0.3 * oddFree)
    if (c >= 0.5) {
      candidates.push({ form: 'romance', confidence: Math.round(c * 100) / 100 })
      reasons.push(`los versos pares riman en asonante (${Math.round(evenShare * 100)} %), ${Math.round(eights * 100)} % octosílabos`)
    }
  }
  // silva: 7 and 11 mixed, free rhyme
  if (n >= 6 && share(counts, (c) => c === 7 || c === 11) > 0.85 && elevens < 0.85 && elevens > 0.15) {
    candidates.push({ form: 'silva', confidence: 0.6 })
    reasons.push('mezcla de heptasílabos y endecasílabos')
  }
  // a single stanza with a known form
  if (r.stanzas.length === 1) {
    for (const f of stanzaForm(r.stanzas[0])) candidates.push(f)
  } else {
    const per = r.stanzas.map(stanzaForm)
    const first = per[0]?.[0]?.form
    if (first && per.every((p) => p[0]?.form === first)) candidates.push({ form: `${first} (${r.stanzas.length} estrofas)`, confidence: 0.7 })
  }
  candidates.sort((a, b) => b.confidence - a.confidence)
  const best = candidates[0]
  const rhymed = share(verses, (v) => v.letter !== '-')
  if (!best || best.confidence < 0.6) {
    const variety = new Set(counts).size
    return {
      form: 'verso libre',
      confidence: Math.round(Math.min(1, (1 - rhymed) * 0.6 + Math.min(1, variety / 4) * 0.4) * 100) / 100,
      reasons: ['sin una medida ni una rima regulares'],
      method: 'heuristica',
      alternatives: candidates,
      scheme: r.scheme,
      stanzas: r.stanzas,
    }
  }
  return { form: best.form, confidence: best.confidence, reasons, method: 'heuristica', alternatives: candidates.slice(1), scheme: r.scheme, stanzas: r.stanzas }
}
