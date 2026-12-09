// Ajuste 1 · which kinds of card each place of the Atlas offers first, one map for every selector (CardSelect). The kinds
// are the base kinds of vocab.json: the author's own types of relation and stages are mapped to a base and never change
// which kinds a card can have. The author can always switch to «todas» in the selector itself.
export const KIND_LABEL = { personaje: 'Personaje', lugar: 'Lugar', tema: 'Tema', simbolo: 'Símbolo', nota: 'Nota', hito: 'Hito', idea: 'Idea',
  concepto: 'Concepto', sin_asignar: 'Sin asignar' }
export const KIND_ORDER = ['personaje', 'lugar', 'hito', 'tema', 'idea', 'concepto', 'simbolo', 'nota', 'sin_asignar']

// The coding strip of the writing machine: the kinds a code stands for («Nota» takes notes and ideas; «Cita anclada» any).
export const CODE_KINDS = { personaje: ['personaje'], hito: ['hito'], lugar: ['lugar'], tema: ['tema', 'idea', 'concepto'], simbolo: ['simbolo'],
  nota: ['nota', 'idea', 'sin_asignar'], cita: null }

/**
 * context → kinds shown first (null = every kind). Documented in docs/atlas-progreso.md («Refinamiento»).
 *  - codigo:<code>    the strip's active code (CODE_KINDS)
 *  - fusionar         the kind of the card that stays (a merge joins cards of one kind)
 *  - mover_cita       the kind of the card the quote comes from
 *  - linaje           characters only
 *  - porque           every kind (milestones, characters, places can cause)
 *  - relaciones       every kind (origin and destination)
 *  - continuidad      every kind; consultas: every kind (plus the author's groups)
 *  - figura           characters (a figure without a name is a person)
 */
export function contextKinds(context, card) {
  if (context.startsWith('codigo:')) return CODE_KINDS[context.slice(7)] ?? null
  if (context === 'fusionar' || context === 'mover_cita') return card ? [card.kind] : null
  if (context === 'linaje' || context === 'figura') return ['personaje']
  return null
}

export function kindsLabel(kinds) {
  if (!kinds?.length) return 'todos los tipos'
  return kinds.map((k) => KIND_LABEL[k] || k).join(' · ')
}

/** The cards a selector shows: of the kinds asked (unless «todas»), matching the search, minus the excluded ones. */
export function filterCards(cards, { kinds = null, all = false, query = '', exclude = [] } = {}) {
  const q = query.trim().toLowerCase()
  return cards.filter((c) => !exclude.includes(c.id) && (all || !kinds?.length || kinds.includes(c.kind))
    && (!q || c.name.toLowerCase().includes(q) || (c.aliases || []).some((a) => a.form.toLowerCase().includes(q))))
}

// Ajuste 2 · what each kind of card asks for first, so that a symbol is not a character's form. Every field is the
// author's, optional, and lives in the card's `attrs` (or `notes` for a note): no migration. A card can be created with
// its name alone and completed later; quotes are added one by one from the writing machine («Como cita»).
export const KIND_FIELDS = {
  simbolo: [{ key: 'significado', label: 'Significado / lectura simbólica', hint: 'Tuyo y opcional: puedes escribirlo después.', area: true }],
  personaje: [{ key: 'rol', label: 'Rol en la historia', hint: 'Opcional: protagonista, testigo, antagonista…' }],
  lugar: [{ key: 'descripcion', label: 'Descripción breve', hint: 'Opcional.' }, { key: 'dentroDe', label: 'Está dentro de', card: ['lugar'] }],
  hito: [{ key: 'fecha', label: 'Fecha', hint: 'AAAA, AAAA-MM o AAAA-MM-DD' }, { key: 'relato', label: 'Posición en el relato', number: true }],
  tema: [{ key: 'formulacion', label: 'Formulación', hint: 'El tema en tus palabras.' }],
  idea: [{ key: 'formulacion', label: 'Formulación', hint: 'La idea en tus palabras.' }],
  concepto: [{ key: 'formulacion', label: 'Formulación', hint: 'El concepto en tus palabras.' }],
  nota: [{ key: 'notes', label: 'Texto de la nota', area: true, notes: true }],
}

/** The body of a create / update call for these field values ({key: text}): attrs merged, a note's text in `notes`. */
export function kindPayload(kind, values, attrs = {}) {
  const out = {}
  const next = { ...attrs }
  for (const f of KIND_FIELDS[kind] || []) {
    const v = values[f.key]
    if (v === undefined) continue
    if (f.notes) out.notes = v
    else if (v === '' || v == null) delete next[f.key]
    else next[f.key] = f.number || f.card ? Number(v) : v
  }
  if (Object.keys(next).length || Object.keys(attrs).length) out.attrs = next
  return out
}
