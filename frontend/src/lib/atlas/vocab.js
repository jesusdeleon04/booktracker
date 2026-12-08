// The Atlas vocabulary, the same as backend/services/atlas/vocab.json (a test compares them value by value).
// Never write these names by hand elsewhere: import them from here.

export const VOCAB = Object.freeze({
  "origin": [
    "author_written",
    "generated_unconfirmed",
    "generated_confirmed"
  ],
  "sync_state": [
    "ok",
    "ref_altered",
    "ref_trashed",
    "orphan",
    "out_of_book"
  ],
  "method": [
    "regla",
    "estadistica",
    "heuristica",
    "modelo"
  ],
  "stage": [
    "buzon",
    "semilla",
    "activa",
    "archivada"
  ],
  "entity_kind": [
    "personaje",
    "lugar",
    "tema",
    "simbolo",
    "nota",
    "hito",
    "idea",
    "concepto",
    "sin_asignar"
  ],
  "relation_type": [
    "parentesco",
    "afecto",
    "conflicto",
    "causa",
    "motivo",
    "consecuencia",
    "ocurre_en",
    "participa_en",
    "simboliza",
    "coaparece"
  ],
  "order_rel": [
    "antes",
    "simultaneo",
    "durante",
    "solapa",
    "incomparable"
  ],
  "run_status": [
    "queued",
    "running",
    "done",
    "failed",
    "cancelled"
  ],
  "run_trigger": [
    "manual",
    "auto"
  ],
  "finding_status": [
    "nuevo",
    "pospuesto"
  ],
  "severity": [
    "error",
    "aviso",
    "sugerencia",
    "dato"
  ],
  "actor": [
    "autor",
    "motor"
  ],
  "labels": {
    "origin": {
      "author_written": "Escrito por ti",
      "generated_unconfirmed": "Generado · sin confirmar",
      "generated_confirmed": "Confirmado por ti"
    },
    "sync_state": {
      "ok": "",
      "ref_altered": "El pasaje cambió",
      "ref_trashed": "Escrito en la papelera",
      "orphan": "Sin escrito de origen",
      "out_of_book": "Fuera de este libro"
    },
    "method": {
      "regla": "regla",
      "estadistica": "estadística",
      "heuristica": "heurística",
      "modelo": "modelo"
    }
  }
})

export const label = (field, value) => VOCAB.labels[field]?.[value] ?? ''
export const values = (field) => VOCAB[field] || []

/** «Confirmado por ti · editado» when the author made fields of a confirmed datum theirs. */
export function originLabel(row) {
  const base = label('origin', row?.origin)
  return row?.origin === 'generated_confirmed' && (row.authorFields || []).length ? `${base} · editado` : base
}
