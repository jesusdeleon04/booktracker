/**
 * La habitación de inicio: un estudio ilustrado (public/room/estudio.jpg, imagen propia del usuario)
 * con zonas interactivas exactas sobre cada objeto. Cada objeto es la puerta a una sección real.
 * Una sola lista alimenta la escena (escritorio), las tarjetas (móvil) y las pruebas.
 */

export const ROOM_IMG = { src: '/room/estudio.jpg', w: 2000, h: 1125 }

export const roomCopy = {
  kicker: 'Tu estudio',
  title: ['¿Por dónde', 'empezamos hoy?'],
  sub: 'Cada objeto del estudio es una puerta: toca el que quieras.',
  sceneLabel: 'Estudio de inicio: cada objeto abre una sección',
  groups: { read: 'Leer', write: 'Escribir', discover: 'Descubrir', share: 'Compartir' },
}

/**
 * poly: contorno del objeto (con su placa) en coordenadas de la imagen 2000×1125.
 * Los objetos que se solapan van después en la lista: el último gana el clic.
 * to: ruta real. social: solo con cuentas. group: bloque en móvil.
 */
export const ROOM_OBJECTS = [
  { id: 'shelf', label: 'Biblioteca', hint: 'Tus libros, listas y lecturas', to: '/biblioteca', group: 'read',
    poly: [[0, 170], [950, 215], [950, 810], [0, 810]] },
  { id: 'armchair', label: 'Mi lectura', hint: 'Lo que lees ahora y lo que sigue', to: '/lectura', group: 'read',
    poly: [[70, 660], [210, 630], [355, 640], [545, 780], [545, 950], [530, 1035], [345, 1040], [300, 1010], [140, 965], [85, 880], [80, 760]] },
  { id: 'cork', label: 'Atlas', hint: 'Personajes, lugares y relaciones de tu obra', to: '/estudio', group: 'write', atlas: true,
    poly: [[1138, 455], [1232, 455], [1232, 368], [1775, 285], [1775, 728], [1240, 640], [1232, 492], [1138, 492]] },
  { id: 'typewriter', label: 'Estudio', hint: 'Escribe en la máquina: escritos y libros', to: '/estudio', group: 'write',
    poly: [[1065, 690], [1180, 665], [1215, 630], [1390, 625], [1420, 700], [1415, 800], [1360, 850], [1260, 870], [1200, 885], [1195, 925], [1055, 925], [1060, 870], [1065, 800]] },
  { id: 'lamp', label: 'Descubrir', hint: 'Libros y planes a tu medida', to: '/descubrir', group: 'discover',
    poly: [[880, 630], [1005, 630], [1005, 570], [1070, 540], [1165, 545], [1170, 600], [1105, 640], [1090, 720], [1128, 745], [1125, 765], [1025, 762], [1020, 735], [1060, 718], [1045, 672], [880, 672]] },
  { id: 'inkwell', label: 'Poesía', hint: 'Poemas, poetas y antologías', to: '/poesia', group: 'discover',
    poly: [[1480, 640], [1640, 640], [1640, 880], [1590, 880], [1580, 940], [1300, 940], [1300, 850], [1480, 850]] },
  { id: 'letters', label: 'Tertulia', hint: 'Cartas, obsequios y amigos', to: '/tertulia', group: 'share', social: true,
    poly: [[1625, 820], [1915, 820], [1915, 905], [1870, 985], [1760, 1010], [1590, 1005], [1575, 915], [1625, 900]] },
  { id: 'portrait', label: 'Perfil', hint: 'Tu perfil lector', to: '/perfil', group: 'share',
    poly: [[1325, 112], [1440, 112], [1442, 275], [1435, 325], [1335, 325], [1332, 275]] },
  { id: 'chart', label: 'Estadísticas', hint: 'Tu lectura en números', to: '/estadisticas', group: 'read',
    poly: [[1530, 95], [1675, 95], [1675, 230], [1730, 240], [1728, 295], [1500, 295], [1502, 240], [1530, 235]] },
  { id: 'rosette', label: 'Retos', hint: 'Sellos y desafíos de lectura', to: '/descubrir/retos', group: 'read',
    poly: [[1828, 305], [1938, 305], [1945, 455], [1950, 475], [1950, 515], [1815, 515], [1815, 475], [1840, 455]] },
]

/** Objects visible for this session. `atlasBookId` points the corkboard at the first book's Atlas when there is one. */
export function roomObjects({ social = false, atlasBookId = null } = {}) {
  return ROOM_OBJECTS.filter((o) => social || !o.social).map((o) =>
    o.atlas && atlasBookId != null ? { ...o, to: `/estudio/libro/${atlasBookId}/atlas` } : o,
  )
}

/** Mobile blocks, in reading order, without the empty ones. */
export function roomGroups(objects, groups = roomCopy.groups) {
  return Object.keys(groups)
    .map((key) => ({ key, title: groups[key], items: objects.filter((o) => o.group === key) }))
    .filter((g) => g.items.length)
}

/** La escena del estudio: imagen, textos y grupos de móvil (la Tertulia tiene la suya, en tertuliaRoom.js). */
export const ROOM_SCENE = {
  img: ROOM_IMG,
  copy: roomCopy,
  // dónde va la foto del usuario: el lienzo del retrato, que está en perspectiva (skew en grados) — coordenadas de la imagen
  photos: { portrait: { shape: 'rect', x: 1349, y: 151, w: 73, h: 109, skew: -14 } },
}

/** Bounding box of a polygon, in image pixels. */
export function polyBox(poly) {
  const xs = poly.map((p) => p[0])
  const ys = poly.map((p) => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** A 4:3 window of the picture around an object (clamped), as CSS for a thumbnail card. */
export function thumbStyle(poly, img = ROOM_IMG) {
  const b = polyBox(poly)
  const w = Math.min(img.w, Math.max(b.w, (b.h * 4) / 3) * 1.15)
  const h = (w * 3) / 4
  const cx = b.x + b.w / 2
  const cy = b.y + b.h / 2
  const x = Math.min(Math.max(cx - w / 2, 0), img.w - w)
  const y = Math.min(Math.max(cy - h / 2, 0), img.h - h)
  const px = img.w - w ? (x / (img.w - w)) * 100 : 0
  const py = img.h - h ? (y / (img.h - h)) * 100 : 0
  return {
    backgroundImage: `url(${img.src})`,
    backgroundSize: `${((img.w / w) * 100).toFixed(1)}% auto`,
    backgroundPosition: `${px.toFixed(1)}% ${py.toFixed(1)}%`,
  }
}

/**
 * Sparks around an object: points along its outline, pushed outwards, with a fixed (deterministic)
 * size, drift and delay so the effect looks alive but renders the same every time.
 */
export function sparkPoints(poly, count = 28) {
  const n = poly.length
  const edges = poly.map((p, i) => {
    const q = poly[(i + 1) % n]
    return { p, q, len: Math.hypot(q[0] - p[0], q[1] - p[1]) }
  })
  const total = edges.reduce((a, e) => a + e.len, 0)
  const b = polyBox(poly)
  const cx = b.x + b.w / 2
  const cy = b.y + b.h / 2
  const out = []
  for (let i = 0; i < count; i++) {
    let d = ((i + 0.5) / count) * total
    let e = edges[0]
    for (const edge of edges) {
      if (d <= edge.len) {
        e = edge
        break
      }
      d -= edge.len
    }
    const t = e.len ? d / e.len : 0
    const x = e.p[0] + (e.q[0] - e.p[0]) * t
    const y = e.p[1] + (e.q[1] - e.p[1]) * t
    const dist = Math.hypot(x - cx, y - cy) || 1
    const push = 8 + ((i * 37) % 34)
    const r = 4 + ((i * 53) % 5)
    out.push({
      x: Math.round(x + ((x - cx) / dist) * push),
      y: Math.round(y + ((y - cy) / dist) * push),
      r,
      dx: ((i * 29) % 40) - 20,
      dy: -(24 + ((i * 41) % 40)),
      delay: ((i * 0.37) % 1.6).toFixed(2),
      dur: (1.3 + ((i * 17) % 10) / 10).toFixed(2),
    })
  }
  return out
}
