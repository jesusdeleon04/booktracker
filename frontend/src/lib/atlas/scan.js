// What the Atlas found in the text for a card just added (Bloque 3, backend services/atlas_scan.py). A template
// filled with counts and names: nothing here writes prose about the book.
const KIND = { personaje: 'personaje', lugar: 'lugar', tema: 'tema', simbolo: 'símbolo', nota: 'nota', hito: 'hito', idea: 'idea', concepto: 'concepto' }
const veces = (n) => `${n} ${n === 1 ? 'vez' : 'veces'}`

export function scanSummary(name, scan) {
  if (!scan) return `«${name}» guardada.`
  const parts = [`«${name}» guardada.`]
  parts.push(scan.mentions ? `El texto ya la nombra ${veces(scan.mentions)} en ${scan.writings} de ${scan.of} escritos (regla).` : 'El texto aún no la nombra.')
  if (scan.links?.length) {
    parts.push(`Aparece en las mismas frases que ${scan.links.map((l) => `«${l.name}» (${l.sentences})`).join(', ')}: vínculo propuesto en Hallazgos, sin confirmar.`)
  }
  if (scan.suggestion?.kind) parts.push(`Por su entorno parece ${KIND[scan.suggestion.kind] || scan.suggestion.kind} (confianza ${scan.suggestion.confianza}); muévela si lo es.`)
  return parts.join(' ')
}
