// The dictionary runs here, apart from the page: loading it takes 0,7 s on a desktop and 4–8 s on a slow
// phone, and the typewriter must keep answering meanwhile. Nothing here talks to the network except to
// fetch the dictionary files from this same app.
import nspell from 'nspell'
import { spellFindings } from './spellcore'
import { buildIndex, findRhymes, wordsFromDic } from './rhyme'

let spell = null
let words = '' // the dictionary's own list, for rhymes
let index = null

self.onmessage = async (e) => {
  const { id, type } = e.data
  try {
    if (type === 'load') {
      if (!spell) {
        const [aff, dic] = await Promise.all([fetch(e.data.aff).then((r) => r.text()), fetch(e.data.dic).then((r) => r.text())])
        spell = nspell(aff, dic)
        words = dic
      }
      self.postMessage({ id, ok: true })
    } else if (type === 'check') {
      self.postMessage({ id, ok: true, findings: spellFindings(spell, e.data.text, e.data.options) })
    } else if (type === 'rhymes') {
      index ||= buildIndex(wordsFromDic(words))
      self.postMessage({ id, ok: true, rhymes: findRhymes(index, e.data.word, { isWord: (w) => spell.correct(w) }) })
    } else if (type === 'suggest') {
      self.postMessage({ id, ok: true, suggestions: spell.suggest(e.data.word).slice(0, 3) })
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) })
  }
}
