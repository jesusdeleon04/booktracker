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

// Ajuste 2 · what each kind of card asks for, one form per kind shared by the card, the drawer's strip and «Nueva ficha».
// Every field is the author's, optional, and lives in the card's `attrs` (or `notes` for a note): no migration, nothing is
// filled in by itself. `group`: «esencial» shows when creating; «mas» waits under «Más detalles». `card`: a selector of an
// existing card (the kinds it offers first; [] = any kind), saved as its numeric id. A card can be created with its name
// alone and completed later; quotes are added one by one from the writing machine («Como cita»).
export const KIND_FIELDS = {
  personaje: [
    { key: 'rol', label: 'Rol en la historia', hint: 'Opcional: protagonista, testigo, antagonista…', group: 'esencial' },
    { key: 'descripcion', label: 'Descripción', hint: 'Quién es, en pocas palabras.', area: true, group: 'esencial' },
    { key: 'quiere', label: 'Qué quiere', hint: 'Lo que persigue en la historia.', area: true, group: 'mas' },
    { key: 'impide', label: 'Qué se lo impide', hint: 'El obstáculo, dentro o fuera de él.', area: true, group: 'mas' },
    { key: 'cambia', label: 'Cómo cambia', hint: 'Qué es distinto en él al final.', area: true, group: 'mas' },
  ],
  lugar: [
    { key: 'descripcion', label: 'Descripción', hint: 'Cómo es este lugar, en pocas palabras.', area: true, group: 'esencial' },
    { key: 'dentroDe', label: 'Está dentro de', card: ['lugar'], group: 'esencial' },
    { key: 'atmosfera', label: 'Atmósfera', hint: 'Qué se siente al estar allí.', group: 'mas' },
  ],
  hito: [
    { key: 'fecha', label: 'Fecha', hint: 'AAAA, AAAA-MM o AAAA-MM-DD', group: 'esencial' },
    { key: 'relato', label: 'Posición en el relato', hint: 'Un número: 1 es lo primero que se cuenta.', number: true, group: 'esencial' },
    { key: 'ocurre', label: 'Qué ocurre', hint: 'El acontecimiento, con tus palabras.', area: true, group: 'esencial' },
    { key: 'lugarId', label: 'Dónde', card: ['lugar'], group: 'mas' },
  ],
  tema: [
    { key: 'formulacion', label: 'Formulación', hint: 'El tema en tus palabras.', area: true, group: 'esencial' },
    { key: 'pregunta', label: 'La pregunta que plantea', hint: 'Qué se pregunta el libro con este tema.', group: 'mas' },
  ],
  idea: [
    { key: 'formulacion', label: 'Formulación', hint: 'La idea en tus palabras.', area: true, group: 'esencial' },
    { key: 'importa', label: 'Por qué importa', hint: 'Qué cambia en el libro si esta idea está o no.', area: true, group: 'mas' },
  ],
  concepto: [
    { key: 'formulacion', label: 'Definición en tus palabras', hint: 'Qué significa este concepto para ti.', area: true, group: 'esencial' },
    { key: 'ejemplo', label: 'Ejemplo en el libro', hint: 'Dónde o cómo se ve en tu texto.', area: true, group: 'mas' },
  ],
  simbolo: [
    { key: 'significado', label: 'Qué significa', hint: 'Tuyo y opcional: puedes escribirlo después.', area: true, group: 'esencial' },
    { key: 'representa', label: 'Qué representa', hint: 'La cosa, persona o idea a la que apunta.', group: 'mas' },
  ],
  nota: [
    { key: 'notes', label: 'Texto', hint: 'Lo que quieres recordar.', area: true, notes: true, group: 'esencial' },
    { key: 'sobre', label: 'Sobre qué ficha trata', card: [], group: 'mas' },
  ],
  sin_asignar: [],
}

/** The kinds whose card carries quotes anchored one by one from the writing machine (a symbol's «Citas donde aparece»). */
export const KINDS_WITH_QUOTES = ['simbolo']

/** The body of a create / update call for these field values ({key: text}): attrs merged, a note's text in `notes`. */
export function kindPayload(kind, values, attrs = {}) {
  const out = {}
  const next = { ...attrs }
  for (const f of KIND_FIELDS[kind] || []) {
    const v = values[f.key]
    if (v === undefined) continue
    if (f.notes) out.notes = v
    else if (v === '' || v == null) delete next[f.key]
    else if (f.number || f.card) {
      const n = Number(v)
      if (Number.isFinite(n)) next[f.key] = n
      else delete next[f.key]
    } else next[f.key] = v
  }
  if (Object.keys(next).length || Object.keys(attrs).length) out.attrs = next
  return out
}
