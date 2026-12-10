// Semantic families (10 Dec 2026, services/atlas_families.py): what the screen says about a family and its matches. The
// server decides every match; these are only labels and text helpers, so a name never differs between views.
export const TYPE_LABEL = {
  exacta: 'exacta',
  variante_morfologica: 'variante morfológica',
  campo_semantico: 'campo semántico',
}
export const TYPES = Object.keys(TYPE_LABEL)

export const typeLabel = (t) => TYPE_LABEL[t] || t || ''

/** «duelo, lágrimas\nvelorio» → ['duelo', 'lágrimas', 'velorio'] (trimmed, no repeats, accents and case ignored). */
export function parseTerms(text) {
  const seen = new Set()
  const out = []
  for (const raw of String(text || '').split(/[,;\n]/)) {
    const t = raw.replace(/\s+/g, ' ').trim()
    const k = t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    if (t && !seen.has(k)) {
      seen.add(k)
      out.push(t)
    }
  }
  return out
}

export const joinTerms = (list) => (list || []).join(', ')

/** The words of a family grouped by the kind of match, each kind in the order of the rule: exacta, variante, campo. */
export function termsByType(terms = []) {
  return TYPES.map((t) => ({ type: t, label: TYPE_LABEL[t], terms: terms.filter((x) => x.tipo_coincidencia === t) })).filter((g) => g.terms.length)
}

/** One line for a matched word: «duelo» · campo semántico · familia «Luto». */
export function wordLine(e) {
  if (!e?.termino_texto) return ''
  return `«${e.termino_texto}» · ${typeLabel(e.tipo_coincidencia)}${e.familia ? ` · familia «${e.familia}»` : ''}`
}

/** A family as the editor holds it → the body the server saves (author's data: it becomes author_written). */
export function familyBody(form) {
  const body = {
    canonical: String(form.canonical || '').trim(),
    variants: parseTerms(form.variants),
    field: parseTerms(form.field),
    exclude: parseTerms(form.exclude),
    entities: (form.entities || []).map(Number),
    groups: form.groups || [],
    note: String(form.note || '').trim(),
  }
  if (form.key) body.key = form.key
  const label = String(form.label || '').trim()
  if (label) body.label = label
  return body
}

/** A saved family (or a draft) → the editor's fields. */
export function familyForm(f = {}) {
  return {
    key: f.key || '',
    label: f.label || '',
    canonical: f.canonical || '',
    variants: joinTerms(f.variants),
    field: joinTerms(f.field),
    exclude: joinTerms(f.exclude),
    entities: (f.entities || []).map(Number),
    groups: f.groups || [],
    note: f.note || '',
  }
}

/** The config body for a list of saved families: what the server keeps of each, so that saving one keeps the rest as they are. */
export const keep = (f) => familyBody(familyForm(f))
