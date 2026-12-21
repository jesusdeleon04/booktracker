/**
 * La cueva: la portada de cada sociedad. Una imagen (public/sociedades/cueva.jpg, 1344×756) con una zona
 * sobre cada objeto; cada objeto es la puerta a una pantalla. Una sola lista alimenta la escena (escritorio),
 * las tarjetas (móvil) y las pruebas.
 *
 * polys: contornos del objeto en coordenadas de la imagen. Los objetos que se solapan van después en la lista:
 * el último gana el clic. screen: ruta dentro de la sociedad (vacía = el corrillo). soon: aún sin construir.
 */
export const CAVE_IMG = { src: '/sociedades/cueva.jpg', w: 1344, h: 756 }

export const CAVE_OBJECTS = [
  { id: 'shelf-right', label: 'Antología', hint: 'El libro colectivo de la sociedad', screen: 'antologia', soon: true, group: 'write',
    polys: [[[1100, 135], [1344, 135], [1344, 490], [1100, 490]]] },
  { id: 'shelf-center', label: 'Biblioteca compartida', hint: 'Los libros que la sociedad lee', screen: 'biblioteca', soon: true, group: 'read',
    polys: [[[585, 185], [745, 185], [745, 455], [585, 455]]] },
  { id: 'chalkboard', label: 'Temas y debates', hint: 'Las mesas de discusión de la casa', screen: 'temas', group: 'talk',
    polys: [[[800, 185], [1040, 185], [1036, 382], [802, 382]]] },
  { id: 'lantern', label: 'Sesiones nocturnas', hint: 'Citas para leer en voz alta', screen: 'sesiones', soon: true, group: 'talk',
    polys: [[[640, 40], [702, 40], [708, 182], [642, 182]]] },
  { id: 'rack', label: 'Ajustes', hint: 'Tu seudónimo, tu cargo y la salida', screen: 'ajustes', group: 'house',
    polys: [[[372, 228], [510, 228], [505, 400], [378, 400]]] },
  { id: 'backpack', label: 'Ajustes', hint: 'Tu seudónimo, tu cargo y la salida', screen: 'ajustes', group: 'house', hidden: true,
    polys: [[[1200, 540], [1295, 540], [1295, 650], [1200, 650]]] },
  { id: 'bench', label: 'Desafíos', hint: 'Retos que la sociedad cumple junta', screen: 'desafios', soon: true, group: 'read',
    polys: [[[22, 480], [200, 480], [200, 670], [22, 670]]] },
  { id: 'trunk', label: 'Cuaderno de actas', hint: 'La memoria de la sociedad', screen: 'actas', group: 'house',
    polys: [[[318, 428], [440, 428], [440, 492], [318, 492]]] },
  { id: 'chairs', label: 'Miembros', hint: 'Quién se sienta a la mesa', screen: 'miembros', group: 'house',
    polys: [[[205, 470], [300, 455], [325, 560], [335, 610], [290, 756], [198, 756], [198, 560]], [[420, 430], [505, 430], [505, 472], [425, 482]],
      [[705, 420], [795, 420], [795, 460], [708, 462]], [[950, 435], [1045, 440], [1040, 522], [955, 542]], [[950, 566], [1100, 566], [1085, 725], [952, 756], [948, 690]]] },
  { id: 'table', label: 'El corrillo', hint: 'Conversar con la sociedad', screen: '', group: 'talk', primary: true,
    polys: [[[320, 555], [420, 490], [650, 462], [900, 475], [1030, 535], [1000, 640], [800, 690], [560, 690], [400, 640]]] },
  { id: 'candles', label: 'Himno', hint: 'Elegir la canción de la sociedad', screen: 'himno', group: 'vote',
    polys: [[[505, 368], [587, 368], [582, 522], [510, 522]], [[790, 362], [862, 362], [860, 500], [795, 500]]] },
  { id: 'scroll', label: 'Juramento e invitaciones', hint: 'El juramento y las cartas lacradas', screen: 'juramento', group: 'house',
    polys: [[[392, 520], [514, 508], [520, 536], [432, 562], [392, 556]]] },
  { id: 'shield', label: 'Escudo', hint: 'Elegir el escudo o la bandera', screen: 'escudo', group: 'vote',
    polys: [[[712, 454], [782, 456], [782, 512], [748, 528], [716, 508]]] },
  { id: 'typewriter', label: 'Cartas entre miembros', hint: 'Escribirle a alguien de la sociedad', screen: 'cartas', soon: true, group: 'write',
    polys: [[[826, 445], [922, 445], [1006, 520], [1006, 556], [830, 548]]] },
  { id: 'book', label: 'Mesa de lecturas', hint: 'Poemas, citas y libros compartidos', screen: 'lecturas', group: 'read',
    polys: [[[432, 578], [482, 534], [560, 532], [670, 553], [642, 606], [490, 606]]] },
  { id: 'ink', label: 'Escribir algo nuevo', hint: 'Compartir un poema, una cita o un libro', screen: 'escribir', group: 'write',
    polys: [[[652, 528], [716, 528], [716, 592], [648, 592]]] },
  { id: 'pipe', label: 'Debate rápido', hint: 'Abrir una tesis y tomar partido', screen: 'temas', group: 'talk', soon: false,
    polys: [[[724, 526], [796, 526], [802, 556], [730, 556]]] },
]

export const CAVE_GROUPS = { talk: 'Conversar', read: 'Leer', write: 'Escribir', vote: 'Votar', house: 'La casa' }

export const cavePath = (id, screen) => `/tertulia/sociedades/${id}${screen ? `/${screen}` : ''}`

export function polyBox(polys) {
  const pts = polys.flat()
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }
}

/** What the mobile cards show: every object that is a door of its own (no duplicates, no hidden ones). */
export function caveCards() {
  const seen = new Set()
  const ordered = [...CAVE_OBJECTS].sort((a, b) => Number(!!b.primary) - Number(!!a.primary))
  return ordered.filter((o) => !o.hidden).filter((o) => {
    const key = `${o.screen}:${o.label}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export const SEALS = [
  { id: 'candle', label: 'Vela', hint: 'Me conmovió', glyph: '🕯' },
  { id: 'quill', label: 'Pluma', hint: 'Bien escrito', glyph: '✒' },
  { id: 'anchor', label: 'Ancla', hint: 'Gran argumento', glyph: '⚓' },
  { id: 'question', label: 'Interrogación', hint: 'Quiero debatir', glyph: '❓' },
]

export const KINDS = [
  { id: 'text', label: 'Mensaje' },
  { id: 'verse', label: 'Verso' },
  { id: 'poem', label: 'Poema' },
  { id: 'quote', label: 'Cita' },
  { id: 'book', label: 'Libro o reseña' },
]

export const HOUSE_TOPICS_FALLBACK = ['Muerte', 'Amor', 'Moral', 'Pecado', 'Libertad', 'Soledad', 'Tiempo', 'Dios', 'Locura', 'Belleza', 'Guerra', 'Exilio', 'Memoria', 'Poder', 'Naturaleza', 'Rebeldía']

export const ROLE_LABEL = { captain: 'Capitán', guardian: 'Guardián', member: 'Miembro' }

/** What somebody pastes as an invitation: the code itself, or the whole link it came in. */
export const inviteCode = (value) => value.trim().replace(/^.*\/invitacion\//, '').replace(/[?#].*$/, '')
