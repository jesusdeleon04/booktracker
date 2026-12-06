// Proofreading in the browser, part 1: our own rules. Pure functions, no network, nothing leaves the device.
//
// A finding never changes the text by itself. It says where it is (start, end in the writing's text),
// what it found, how it found it (`method`) and, when there is one, what could replace it. The person
// accepts or ignores; `applyFix` only applies a suggestion when the text there is still what was found.
//
//   finding: { id, start, end, text, kind: 'error' | 'style', category, method, message, suggestions: [string] }
//   method:  'regla' (a fixed rule), 'heurística' (a rule of thumb), 'estadística' (counting), 'diccionario'
//
// Errors are objective (spelling, punctuation, signs without a pair). Style suggestions are only that.
// Media marker lines ([[imagen:…]], [[audio:…]]) are never read.

const L = '\\p{L}'
const MARKER = /^[ \t]*\[\[(imagen|audio):[0-9a-f]{32}(\|[^\]\r\n]*)?\]\][ \t]*$/

/** Repetitions that are fine in Spanish prose (interjections, emphasis). */
const REPEAT_OK = new Set(['ja', 'je', 'ji', 'jo', 'bla', 'tic', 'tac', 'toc', 'no', 'sí', 'si', 'muy', 'poco', 'ay', 'oh', 'eh', 'pum', 'tan', 'paso', 'más', 'nada', 'nunca', 'adiós', 'ya', 'corre', 'ven'])
const ABBREV = /(?:^|[\s(«"“])(?:sr|sra|srta|dr|dra|etc|p|pág|págs|núm|ud|uds|vd|vds|av|avda|ej|aprox|cap|vol|fig|tel|art)\.$/i
const STOP = new Set(('a al algo ante antes aquel aquella aquello así aun aún cada casi como con contra cual cuando de del desde donde dos e el ella ellas ello ellos en entre era eran es esa ese eso esta este esto estaba fue fueron ha había habían han hasta hay la las le les lo los más me mi mientras muy nada ni no nos o otra otro para pero poco por porque que qué se sea ser si sí sin sobre su sus también tan te tenía todo toda todos todas tras tu tú un una uno unos unas y ya yo él sus nuestra nuestro cosa cosas vez veces solo sólo había hacía dijo').split(' '))

/** Common confusions with a fixed answer (whole words, case kept). */
const CONFUSIONS = [
  ['aver', ['a ver', 'haber'], 'Se escribe «a ver» (ver algo) o «haber» (verbo).'],
  ['haber si', ['a ver si'], '«A ver si…» se escribe separado y sin hache.'],
  ['hecho de menos', ['echo de menos'], '«Echar de menos» va sin hache.'],
  ['hechar', ['echar'], '«Echar» va sin hache.'],
  ['sobretodo', ['sobre todo'], '«Sobre todo» (especialmente) va separado.'],
  ['osea', ['o sea'], '«O sea» va separado.'],
  ['enserio', ['en serio'], '«En serio» va separado.'],
  ['talvez', ['tal vez'], '«Tal vez» va separado.'],
  ['aveces', ['a veces'], '«A veces» va separado.'],
  ['atravez|através|atravéz', ['a través'], '«A través» va separado y con tilde.'],
  ['porfavor', ['por favor'], '«Por favor» va separado.'],
  ['llendo', ['yendo'], 'El gerundio de «ir» es «yendo».'],
  ['haiga', ['haya'], 'La forma es «haya».'],
  ['¿porque', ['¿por qué'], 'En una pregunta, «por qué» va separado y con tilde.'],
].map(([words, reps, message]) => [new RegExp(`(?<![${L}])(?:${words})(?![${L}])`, 'giu'), reps, message])

const keepCase = (src, rep) => (src[0] && src[0] === src[0].toUpperCase() && src[0] !== src[0].toLowerCase() ? rep[0].toUpperCase() + rep.slice(1) : rep)

/** The writing's text with its media lines blanked (same length: offsets stay true). */
export function readable(text) {
  return String(text || '')
    .split('\n')
    .map((line) => (MARKER.test(line.replace(/\r$/, '')) ? ' '.repeat(line.length) : line))
    .join('\n')
}

let seq = 0
const make = (f) => ({ id: `r${(seq++).toString(36)}`, suggestions: [], ...f })

function each(re, text, fn) {
  re.lastIndex = 0
  let m
  while ((m = re.exec(text))) {
    fn(m)
    if (m[0] === '') re.lastIndex++
  }
}

/** Errors: objective, with the rule that found them. */
export function errorRules(raw) {
  const text = readable(raw)
  const out = []

  // a word written twice in a row
  each(new RegExp(`(?<![${L}])(${L}+)([ \\t]+)\\1(?![${L}])`, 'giu'), text, (m) => {
    if (m[1].toLowerCase() !== m[0].slice(m[1].length + m[2].length).toLowerCase()) return
    if (REPEAT_OK.has(m[1].toLowerCase())) return
    out.push(make({ start: m.index, end: m.index + m[0].length, text: m[0], kind: 'error', category: 'repetición', method: 'regla',
      message: 'La misma palabra dos veces seguidas.', suggestions: [m[1]] }))
  })

  // space before a closing sign
  each(/([^\s\n])([ \t]+)([,.;:?!)»”])/gu, text, (m) => {
    const start = m.index + m[1].length
    if (m[3] === '.' && text.slice(start + m[2].length, start + m[2].length + 3) === '...') return
    out.push(make({ start, end: start + m[2].length + 1, text: m[2] + m[3], kind: 'error', category: 'puntuación', method: 'regla',
      message: `Sin espacio antes de «${m[3]}».`, suggestions: [m[3]] }))
  })

  // no space after a comma, semicolon or colon before a word (not 3,5 nor 10:30)
  each(new RegExp(`(${L})([,;:])(${L})`, 'gu'), text, (m) => {
    const start = m.index + 1
    out.push(make({ start, end: start + 1, text: m[2], kind: 'error', category: 'puntuación', method: 'regla',
      message: `Falta un espacio después de «${m[2]}».`, suggestions: [`${m[2]} `] }))
  })

  // two spaces or more between words
  each(/(\S)( {2,})(?=\S)/gu, text, (m) => {
    const start = m.index + 1
    out.push(make({ start, end: start + m[2].length, text: m[2], kind: 'error', category: 'espacios', method: 'regla',
      message: 'Hay más de un espacio entre palabras.', suggestions: [' '] }))
  })

  // dialogue: the dash goes right before the words ("—Hola"), and is a dash, not a hyphen
  each(/^([ \t]*)(—|-|–)([ \t]+)(?=\S)/gmu, text, (m) => {
    const start = m.index + m[1].length
    const end = start + m[2].length + m[3].length
    out.push(make({ start, end, text: text.slice(start, end), kind: 'error', category: 'diálogo', method: 'regla',
      message: 'En un diálogo, la raya va pegada a lo que se dice: «—Hola».', suggestions: ['—'] }))
  })
  each(/^([ \t]*)(-|–)(?=[¿¡«"“\p{L}])/gmu, text, (m) => {
    const start = m.index + m[1].length
    out.push(make({ start, end: start + 1, text: m[2], kind: 'error', category: 'diálogo', method: 'regla',
      message: 'Los diálogos se abren con raya (—), no con guion.', suggestions: ['—'] }))
  })

  // opening and closing signs in pairs: ¿? ¡! «» (sentence by sentence)
  const pairs = [['¿', '?', 'pregunta'], ['¡', '!', 'exclamación']]
  for (const para of paragraphs(text)) {
    for (const [open, close, what] of pairs) {
      let openAt = -1
      for (let i = para.start; i < para.end; i++) {
        const ch = text[i]
        if (ch === open) openAt = i
        else if (ch === close) {
          if (openAt < 0) {
            const from = sentenceStart(text, para.start, i, open, close)
            out.push(make({ start: i, end: i + 1, text: ch, kind: 'error', category: 'signos', method: 'regla',
              message: `Falta el signo de apertura «${open}» de esta ${what}.`, suggestions: [], insertAt: from, insert: open }))
          }
          openAt = -1
        } else if (/[.\n]/.test(ch) && openAt >= 0 && !(ch === '.' && text[i + 1] === '.')) {
          out.push(make({ start: openAt, end: openAt + 1, text: open, kind: 'error', category: 'signos', method: 'regla',
            message: `Falta el signo de cierre «${close}».`, suggestions: [] }))
          openAt = -1
        }
      }
      if (openAt >= 0) {
        out.push(make({ start: openAt, end: openAt + 1, text: open, kind: 'error', category: 'signos', method: 'regla',
          message: `Falta el signo de cierre «${close}».`, suggestions: [] }))
      }
    }
    const opens = [...text.slice(para.start, para.end).matchAll(/«/g)].length
    const closes = [...text.slice(para.start, para.end).matchAll(/»/g)].length
    if (opens !== closes) {
      const sign = opens > closes ? '«' : '»'
      const at = text.indexOf(sign, para.start)
      out.push(make({ start: at, end: at + 1, text: sign, kind: 'error', category: 'signos', method: 'regla',
        message: opens > closes ? 'Unas comillas «» se abren y no se cierran en este párrafo.' : 'Unas comillas «» se cierran sin haberse abierto en este párrafo.' }))
    }
  }

  // capital letter after a full stop (not after «…», «etc.» or an abbreviation)
  each(new RegExp(`([.!?])([ \\t]+)([${L}])`, 'gu'), text, (m) => {
    const c = m[3]
    if (c === c.toUpperCase() || c.toLowerCase() !== c) return
    const before = text.slice(Math.max(0, m.index - 6), m.index + 1)
    if (m[1] === '.' && (text[m.index - 1] === '.' || ABBREV.test(before))) return
    if (m[1] !== '.' && /—/.test(text.slice(m.index + 1, m.index + 1 + m[2].length + 1))) return
    if (m[1] !== '.') return // after ? or ! a lower case word can continue the sentence: «¿Vienes?, preguntó»
    const start = m.index + 1 + m[2].length
    out.push(make({ start, end: start + 1, text: c, kind: 'error', category: 'mayúsculas', method: 'regla',
      message: 'Después de un punto va mayúscula.', suggestions: [c.toUpperCase()] }))
  })

  // confusions with a fixed answer
  for (const [re, reps, message] of CONFUSIONS) {
    each(re, text, (m) => {
      out.push(make({ start: m.index, end: m.index + m[0].length, text: m[0], kind: 'error', category: 'ortografía', method: 'regla',
        message, suggestions: reps.map((r) => keepCase(m[0], r)), confusion: true }))
    })
  }
  return dedupe(out)
}

/** Style: suggestions, never errors. */
export function styleRules(raw, { longSentence = 40, window = 30 } = {}) {
  const text = readable(raw)
  const out = []
  const wordRe = new RegExp(`${L}+`, 'gu')

  // very long sentences
  each(/[^.!?…\n]+[.!?…]*/gu, text, (m) => {
    const words = m[0].match(wordRe) || []
    if (words.length <= longSentence) return
    const lead = m[0].length - m[0].trimStart().length
    out.push(make({ start: m.index + lead, end: m.index + m[0].trimEnd().length, text: m[0].trim(), kind: 'style', category: 'frase larga', method: 'heurística',
      message: `Frase de ${words.length} palabras. Las frases muy largas cuestan de seguir en voz alta.` }))
  })

  // the same word again a few words later (content words of five letters or more)
  const words = []
  each(wordRe, text, (m) => words.push({ w: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length }))
  const seen = new Map()
  const reported = new Set()
  words.forEach((x, i) => {
    if (x.w.length < 5 || STOP.has(x.w)) return
    const prev = seen.get(x.w)
    if (prev != null && i - prev <= window && i - prev > 1 && !reported.has(prev)) {
      reported.add(i)
      out.push(make({ start: x.start, end: x.end, text: text.slice(x.start, x.end), kind: 'style', category: 'repetición cercana', method: 'estadística',
        message: `«${x.w}» aparece otra vez ${i - prev} palabras antes.`, related: [words[prev].start, words[prev].end] }))
    }
    seen.set(x.w, i)
  })

  // two adverbs in «-mente» in the same sentence
  each(/[^.!?…\n]+/gu, text, (m) => {
    const adv = [...m[0].matchAll(new RegExp(`${L}{3,}mente(?![${L}])`, 'gu'))]
    if (adv.length < 2) return
    const a = adv[1]
    const start = m.index + a.index
    out.push(make({ start, end: start + a[0].length, text: a[0], kind: 'style', category: 'adverbios en -mente', method: 'heurística',
      message: `Dos adverbios en «-mente» en la misma frase («${adv[0][0]}», «${a[0]}»).` }))
  })
  return out
}

function paragraphs(text) {
  const out = []
  let start = 0
  for (const part of text.split(/\n/)) {
    out.push({ start, end: start + part.length })
    start += part.length + 1
  }
  return out
}

/** Where the sentence that ends at `at` begins (after the last full stop, or a dialogue dash, in the paragraph). */
function sentenceStart(text, from, at, open, close) {
  let i = at - 1
  while (i >= from && !/[.!?…—]/.test(text[i]) && text[i] !== open && text[i] !== close) i--
  i++
  while (i < at && /[\s«"“]/.test(text[i])) i++
  return i
}

function dedupe(list) {
  const key = (f) => `${f.start}:${f.end}:${f.category}`
  const seen = new Set()
  return list.filter((f) => (seen.has(key(f)) ? false : (seen.add(key(f)), true))).sort((a, b) => a.start - b.start)
}

/**
 * Applies one suggestion (or the insertion a finding carries). Returns the new text, or null when the
 * text at that place is no longer what was found (it changed meanwhile): nothing is ever forced.
 */
export function applyFix(text, finding, suggestion) {
  if (text.slice(finding.start, finding.end) !== finding.text) return null
  if (suggestion == null && finding.insert != null) {
    const at = finding.insertAt ?? finding.start
    return text.slice(0, at) + finding.insert + text.slice(at)
  }
  if (suggestion == null) return null
  return text.slice(0, finding.start) + suggestion + text.slice(finding.end)
}

/** Moves the findings that come after an edit by how much the text grew or shrank. */
export function shiftFindings(findings, at, delta, removedEnd = at) {
  return findings
    .filter((f) => f.end <= at || f.start >= removedEnd)
    .map((f) => (f.start >= removedEnd ? { ...f, start: f.start + delta, end: f.end + delta, ...(f.insertAt != null ? { insertAt: f.insertAt + delta } : {}) } : f))
}
