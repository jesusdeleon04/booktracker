/**
 * La cueva: la portada de cada sociedad. Una imagen (public/sociedades/cueva.jpg, 1344×756) con una zona
 * sobre cada objeto; cada objeto es la puerta a una pantalla. Una sola lista alimenta la escena (escritorio),
 * las tarjetas (móvil) y las pruebas.
 *
 * polys: contornos del objeto en coordenadas de la imagen. Los objetos que se solapan van después en la lista:
 * el último gana el clic. screen: ruta dentro de la sociedad (vacía = el corrillo).
 */
export const CAVE_IMG = { src: '/sociedades/cueva.jpg', w: 1344, h: 756 }

export const CAVE_OBJECTS = [
  { id: 'shelf-right', label: 'Antología', hint: 'El libro colectivo de la sociedad', screen: 'antologia', group: 'write',
    polys: [[[1098,145], [1344,112], [1344,505], [1222,505], [1205,485], [1170,478], [1150,540], [1098,540]]] },
  { id: 'shelf-center', label: 'Biblioteca compartida', hint: 'Los libros que la sociedad lee', screen: 'biblioteca', group: 'read',
    polys: [[[588,192], [612,180], [725,180], [745,195], [745,455], [706,458], [704,420], [640,420], [600,455], [590,440]]] },
  { id: 'chalkboard', label: 'Temas y debates', hint: 'Las mesas de discusión de la casa', screen: 'temas', group: 'talk',
    polys: [[[797,198], [1040,183], [1040,384], [803,377]]] },
  { id: 'rack', label: 'Ajustes', hint: 'Tu seudónimo, tu cargo y la salida', screen: 'ajustes', group: 'house',
    polys: [[[373,229], [511,232], [512,245], [531,262], [533,360], [510,368], [484,360], [482,330], [440,330], [437,396], [398,402], [378,395], [380,262], [392,245], [373,245]]] },
  { id: 'backpack', label: 'Ajustes', hint: 'Tu seudónimo, tu cargo y la salida', screen: 'ajustes', group: 'house', hidden: true,
    polys: [[[1212,540], [1235,515], [1275,510], [1300,525], [1340,535], [1344,600], [1318,632], [1280,620], [1275,630], [1220,618], [1208,585]]] },
  { id: 'bench', label: 'Desafíos', hint: 'Retos que la sociedad cumple junta', screen: 'desafios', group: 'read',
    polys: [[[22,545], [70,537], [82,485], [104,482], [108,502], [138,505], [204,505], [208,535], [215,552], [150,575], [150,660], [134,662], [130,580], [105,585], [108,670], [90,668], [85,585], [30,566]]] },
  { id: 'trunk', label: 'Cuaderno de actas', hint: 'La memoria de la sociedad', screen: 'actas', group: 'house',
    polys: [[[312,438], [325,425], [355,418], [385,412], [420,416], [422,430], [440,440], [438,470], [418,492], [380,495], [350,510], [312,505]]] },
  { id: 'chairs', label: 'Miembros', hint: 'Quién se sienta a la mesa', screen: 'miembros', group: 'house',
    polys: [[[197,560], [212,553], [285,590], [345,650], [398,636], [402,655], [350,690], [352,756], [330,756], [325,700], [285,690], [285,756], [262,756], [240,680], [228,756], [215,756], [210,640]], [[203,478], [290,456], [298,470], [310,560], [345,568], [340,600], [318,612], [322,700], [306,702], [300,620], [262,628], [260,600], [232,555], [215,555]], [[421,431], [505,427], [508,466], [428,480]], [[704,418], [793,420], [793,462], [778,462], [750,455], [705,456]], [[953,431], [1047,444], [1040,525], [1030,528], [1010,505], [998,490], [970,470], [952,470]], [[1170,478], [1212,510], [1192,620], [1190,700], [1176,700], [1170,640], [1140,630], [1132,690], [1118,690], [1122,600], [1092,590], [1095,565], [1150,570]], [[963,596], [985,592], [990,610], [1090,560], [1104,566], [1095,660], [1085,756], [1065,756], [1062,700], [1000,730], [995,756], [975,756], [970,710], [950,756], [935,756], [945,690]]] },
  { id: 'table', label: 'El corrillo', hint: 'Conversar con la sociedad', screen: '', group: 'talk', primary: true,
    polys: [[[315,535], [345,500], [420,478], [520,462], [680,455], [830,465], [960,490], [1020,512], [1035,540], [1025,580], [975,615], [890,645], [790,662], [765,668], [770,720], [830,748], [560,748], [610,720], [610,668], [520,655], [420,628], [345,590], [318,560]]] },
  { id: 'candles', label: 'Himno', hint: 'Elegir la canción de la sociedad', screen: 'himno', group: 'vote',
    polys: [[[503,372], [512,366], [520,386], [537,368], [548,372], [548,390], [567,368], [580,368], [582,390], [578,430], [560,440], [552,455], [550,505], [568,515], [560,524], [528,524], [520,515], [540,505], [537,455], [508,425], [505,420]], [[794,365], [804,362], [808,378], [820,350], [832,350], [834,372], [846,365], [856,367], [857,412], [862,428], [845,445], [832,448], [830,480], [845,495], [835,500], [808,498], [805,492], [820,482], [820,448], [796,430], [793,400]], [[596,462], [606,455], [620,450], [622,442], [645,448], [648,480], [665,490], [660,502], [610,505], [578,498], [582,488], [596,480]]] },
  { id: 'scroll', label: 'Juramento e invitaciones', hint: 'El juramento y las cartas lacradas', screen: 'juramento', group: 'house',
    polys: [[[390,534], [400,529], [455,524], [490,510], [512,510], [520,522], [514,535], [470,548], [430,556], [396,560], [390,550]]] },
  { id: 'shield', label: 'Escudo', hint: 'Elegir el escudo o la bandera', screen: 'escudo', group: 'vote',
    polys: [[[718,465], [728,458], [752,455], [778,462], [778,485], [768,505], [750,515], [728,505], [718,485]]] },
  { id: 'typewriter', label: 'Cartas entre miembros', hint: 'Escribirle a alguien de la sociedad', screen: 'cartas', group: 'write',
    polys: [[[826,452], [838,446], [898,446], [912,465], [925,467], [928,478], [968,480], [972,500], [1005,530], [1002,545], [935,558], [890,550], [830,528], [828,505], [836,495], [836,478]]] },
  { id: 'book', label: 'Mesa de lecturas', hint: 'Poemas, citas y libros compartidos', screen: 'lecturas', group: 'read',
    polys: [[[428,578], [470,548], [500,535], [545,535], [575,540], [610,538], [668,562], [672,572], [625,605], [575,600], [520,590], [505,590], [430,585]]] },
  { id: 'ink', label: 'Escribir algo nuevo', hint: 'Compartir un poema, una cita o un libro', screen: 'escribir', group: 'write',
    polys: [[[668,518], [680,515], [694,518], [696,528], [703,535], [704,550], [694,556], [672,556], [665,548], [667,534], [676,528]], [[714,558], [790,550], [862,590], [760,602], [735,595]]] },
  { id: 'pipe', label: 'Debate rápido', hint: 'Abrir una tesis y tomar partido', screen: 'temas', group: 'talk', soon: false,
    polys: [[[722,528], [736,515], [752,514], [760,525], [778,512], [800,504], [808,507], [785,520], [790,536], [778,548], [740,550], [725,542]]] },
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
