// Synonyms from the Spanish OpenThesaurus (thesaurus/ORIGEN.md), all on this device.
// The file: an encoding line, then «entry|n» followed by n lines «-|synonym|synonym…», one per meaning.

export function parseThesaurus(text) {
  const out = new Map()
  const lines = text.split('\n')
  for (let i = 1; i < lines.length; i++) {
    const [entry, n] = lines[i].trim().split('|')
    if (!entry || !(Number(n) > 0)) continue
    const senses = []
    for (let k = 0; k < Number(n) && i + 1 < lines.length; k++) {
      senses.push(lines[++i].trim().split('|').slice(1).filter(Boolean))
    }
    out.set(entry.toLowerCase(), senses)
  }
  return out
}

/** The forms to look up: as written, then without a plural ending. */
function forms(word) {
  const w = word.toLowerCase().trim().replace(/\s+/g, ' ')
  const out = [{ form: w, plural: false }]
  if (w.endsWith('ces')) out.push({ form: `${w.slice(0, -3)}z`, plural: true })
  if (w.endsWith('es')) out.push({ form: w.slice(0, -2), plural: true })
  if (w.endsWith('s')) out.push({ form: w.slice(0, -1), plural: true })
  return out
}

/** { word, entry, plural, senses: [[synonym…]] } — one list per meaning, without repeats. */
export function synonymsOf(thesaurus, word) {
  for (const { form, plural } of forms(word)) {
    const found = thesaurus.get(form)
    if (!found) continue
    const seen = new Set([form])
    const senses = found
      .map((list) => list.filter((s) => !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase())))
      .filter((list) => list.length)
    if (senses.length) return { word, entry: form, plural, senses }
  }
  return { word, entry: '', plural: false, senses: [] }
}
