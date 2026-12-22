// Ready-made cooperative challenges: a title, a number and what is counted. Several come from the reading
// challenges catalogue (docs/retos-lectura.md: tres reinos, texto largo, forjador de citas, lectura en voz alta).
// `{tema}` is one of the society's own topics, chosen by whoever proposes it.

export const PRESET_GROUPS = ['Poesía', 'Libros', 'Escritura', 'Conversación']

export const PRESETS = [
  { id: 'poemas-tema', group: 'Poesía', title: '12 poemas sobre {tema}', goal: 12, unit: 'poemas' },
  { id: 'poetas', group: 'Poesía', title: '5 poetas distintos', goal: 5, unit: 'poetas' },
  { id: 'voz-alta', group: 'Poesía', title: 'Lectura en voz alta', goal: 3, unit: 'lecturas' },
  { id: 'libro-comun', group: 'Libros', title: 'Un libro entre todos', goal: null, unit: 'lectores' },
  { id: 'tres-reinos', group: 'Libros', title: 'Tres géneros distintos', goal: 3, unit: 'géneros' },
  { id: 'mismo-autor', group: 'Libros', title: '3 libros de un mismo autor', goal: 3, unit: 'libros' },
  { id: 'texto-largo', group: 'Libros', title: 'Un libro de 500 páginas', goal: 500, unit: 'páginas' },
  { id: 'antologia', group: 'Escritura', title: '6 piezas para la antología', goal: 6, unit: 'piezas' },
  { id: 'resenas', group: 'Escritura', title: '5 reseñas', goal: 5, unit: 'reseñas' },
  { id: 'cartas', group: 'Escritura', title: '4 cartas entre miembros', goal: 4, unit: 'cartas' },
  { id: 'citas', group: 'Conversación', title: '10 citas subrayadas', goal: 10, unit: 'citas' },
  { id: 'debate', group: 'Conversación', title: 'Debate sobre {tema}', goal: 8, unit: 'intervenciones' },
]

/** The form a preset fills in. `goal: null` means one per member. */
export function presetForm(preset, { topic = '', members = 1 } = {}) {
  return { title: preset.title.replace('{tema}', topic), goal: String(preset.goal ?? Math.max(1, members)), unit: preset.unit }
}
