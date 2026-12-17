// Las zonas de la escena (public/eros/escena.webp, 1344×756): contorno de cada objeto, dónde va su placa y adónde lleva.
export const SCENE = { src: '/eros/escena.webp', w: 1344, h: 756, album: 682 }

const BASE = '/tertulia/pareja'

export const SPOTS = [
  { id: 'libro', to: `${BASE}/libro`, label: 'El álbum: abrir Nuestro Libro', plate: 'Álbum', at: [690, 682],
    poly: [[345, 415], [520, 385], [612, 380], [650, 400], [868, 346], [950, 440], [1055, 566], [900, 615], [735, 642], [700, 662], [410, 712], [368, 650], [320, 520]] },
  { id: 'carta', to: `${BASE}/carta`, label: 'Las cartas atadas: la correspondencia', plate: 'Cartas', at: [262, 728], news: 'unreadLetters',
    poly: [[194, 645], [280, 612], [300, 600], [345, 622], [346, 688], [268, 718], [196, 672]] },
  { id: 'laboratorio', to: `${BASE}/laboratorio`, label: 'La cesta de picnic: el Laboratorio de Citas', plate: 'Citas', at: [236, 436], news: 'proposals',
    poly: [[36, 318], [150, 300], [160, 248], [196, 230], [236, 236], [256, 296], [336, 306], [334, 436], [226, 466], [110, 470], [30, 462], [56, 400]] },
  { id: 'archivo', to: `${BASE}/archivo`, label: 'El cofrecito: el Archivo', plate: 'Archivo', at: [1048, 540],
    poly: [[972, 455], [1002, 448], [1004, 384], [1122, 396], [1130, 440], [1118, 482], [1086, 524], [974, 482]] },
  { id: 'pluma', to: `${BASE}/carta/nueva`, label: 'La pluma: escribir una carta', plate: 'Escribir', at: [985, 704], writes: true,
    poly: [[878, 622], [920, 618], [1074, 652], [1068, 690], [990, 684], [878, 654]] },
  { id: 'lampara', label: 'La linterna: atenuar la luz', plate: 'Luz', at: [952, 414], toggle: true,
    poly: [[942, 284], [968, 284], [984, 318], [978, 384], [954, 396], [928, 382], [926, 320]] },
]

/** Las luces de la escena: [x, y, radio] en píxeles de la imagen. */
export const LIGHTS = [[953, 350, 70], [386, 372, 70], [238, 525, 56], [1243, 488, 60], [431, 283, 34], [459, 286, 24], [441, 350, 30], [684, 309, 22], [897, 331, 22]]

export const pct = (x, total) => `${((x / total) * 100).toFixed(2)}%`
export const clip = (poly) => `polygon(${poly.map(([x, y]) => `${pct(x, SCENE.w)} ${pct(y, SCENE.h)}`).join(', ')})`
export const centre = (poly) => [0, 1].map((i) => (Math.min(...poly.map((p) => p[i])) + Math.max(...poly.map((p) => p[i]))) / 2)
