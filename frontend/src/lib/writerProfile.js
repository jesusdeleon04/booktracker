// Perfil de escritor y curiosidad por las funciones de la app. Lo recoge el paso «Escribir y descubrir» del test de
// inicio, se guarda en preferences.writer y alimenta el cierre («Para empezar»). Los textos viven aquí junto a las claves
// porque el backend valida exactamente las mismas (backend/routes/profile.py: WRITER_*).

export const WRITES = [
  { key: 'no', label: 'Todavía no', desc: 'Leo, y a lo mejor algún día me atrevo.' },
  { key: 'sometimes', label: 'A ratos', desc: 'Notas, versos, cartas, lo que me salga.' },
  { key: 'yes', label: 'Es parte de mi vida', desc: 'Escribo con constancia o tengo un proyecto en marcha.' },
]

export const FORMS = [
  { key: 'poesia', label: 'Poesía', desc: 'Versos, ritmo, la palabra justa.' },
  { key: 'relato', label: 'Relato y novela', desc: 'Personajes, escenas, mundos.' },
  { key: 'cartas', label: 'Cartas y diario', desc: 'Lo íntimo, lo que no se envía.' },
  { key: 'ensayo', label: 'Ensayo y reflexión', desc: 'Ideas que se piensan escribiendo.' },
]

// Cada función de la app, con el gancho que despierta la curiosidad y a dónde lleva.
export const FUNCTIONS = [
  { key: 'estudio', label: 'El Estudio', hook: 'Una máquina de escribir donde todo se guarda solo, y libros que armas con tus escritos.', to: '/estudio', side: 'write' },
  { key: 'atlas', label: 'El Atlas', hook: 'Fichas, citas, cronología y grafo de tu propio libro: personajes, símbolos y cómo se responden.', to: '/estudio', side: 'write' },
  { key: 'poesia', label: 'Poesía', hook: 'Antologías, poetas y la métrica de tus versos: sílabas, rima y forma.', to: '/poesia', side: 'both' },
  { key: 'tertulia', label: 'Tertulia', hook: 'Cartas, obsequios y amigos lectores: leer también es conversar.', to: '/tertulia', side: 'both' },
  { key: 'planes', label: 'Planes lectores', hook: 'Rutas de lectura completas, de romance a fe, de misterio a ciencia, para agregar a tu biblioteca.', to: '/descubrir', side: 'read' },
  { key: 'retos', label: 'Retos de lectura', hook: 'Sellos que ganas leyendo; el juego vive aparte y tu lectura queda limpia.', to: '/descubrir/retos', side: 'read' },
  { key: 'estanteria', label: 'Tu estantería', hook: 'Tus libros y los que escribes, en una estantería con lomos y portadas propias.', to: '/biblioteca', side: 'both' },
  { key: 'estadisticas', label: 'Estadísticas', hook: 'Cuánto, cuándo y qué lees: tu año en números sin ruido.', to: '/estadisticas', side: 'read' },
]

export const WRITES_KEYS = WRITES.map((w) => w.key)
export const FORM_KEYS = FORMS.map((f) => f.key)
export const FUNCTION_KEYS = FUNCTIONS.map((f) => f.key)

const FORM_ARCHETYPES = {
  poesia: ['Escritor de versos', 'Cuentas las sílabas con el oído. Lo tuyo es la palabra justa, y la app tiene métrica, rima y antologías para acompañarla.'],
  relato: ['Narrador en ciernes', 'Piensas en escenas y personajes. El Atlas existe para que tu libro recuerde lo que tú ya sabes de él.'],
  cartas: ['Cronista íntimo', 'Escribes para alguien, aunque sea para ti. La Tertulia y el Estudio guardan cartas, diarios y lo que no se envía.'],
  ensayo: ['Pensador con pluma', 'Piensas escribiendo. Tu Estudio es un sitio tranquilo para que las ideas cuajen en capítulos.'],
}

/** Nombre y descripción del lado escritor, a partir de las respuestas. */
export function writerArchetype(writer) {
  const w = writer || {}
  const forms = (w.forms || []).filter((f) => FORM_ARCHETYPES[f])
  if (!w.writes || (w.writes === 'no' && !forms.length)) {
    return { name: 'Lector que aún no escribe', description: 'Hoy lees; la escritura es una puerta que puedes abrir cuando quieras. El Estudio no tiene prisa.' }
  }
  if (!forms.length) {
    return { name: 'Escritor sin género', description: 'Escribes sin etiquetas, lo que pida el día. Un Estudio sin reglas es justo lo que necesitas.' }
  }
  const [name, description] = FORM_ARCHETYPES[forms[0]]
  const plus = forms.length > 1 ? ` Y no te encierras: también te atraen ${forms.slice(1).map((f) => FORMS.find((x) => x.key === f).label.toLowerCase()).join(' y ')}.` : ''
  const level = w.writes === 'yes' ? ' Escribir ya es parte de tu vida.' : w.writes === 'sometimes' ? ' Escribes a ratos, y está bien así.' : ' Aún no escribes, pero algo te llama.'
  return { name, description: description + plus + level }
}

/** Hasta cuatro funciones para empezar: las que marcó, o unas por defecto según escribe o no. */
export function startSuggestions(writer, max = 4) {
  const w = writer || {}
  const chosen = (w.interests || []).filter((k) => FUNCTION_KEYS.includes(k))
  let keys = chosen
  if (!keys.length) {
    keys = w.writes && w.writes !== 'no' ? ['estudio', 'poesia', 'atlas', 'tertulia'] : ['planes', 'retos', 'estanteria', 'estadisticas']
  }
  return keys.slice(0, max).map((k) => FUNCTIONS.find((f) => f.key === k))
}

/** Qué funciones ofrecer: quien no escribe ve primero las de lectura, y a quien escribe se le muestran todas con las suyas primero. */
export function orderedFunctions(writer) {
  const writes = writer?.writes && writer.writes !== 'no'
  const rank = (f) => (writes ? (f.side === 'read' ? 1 : 0) : f.side === 'write' ? 1 : 0)
  return [...FUNCTIONS].sort((a, b) => rank(a) - rank(b))
}
