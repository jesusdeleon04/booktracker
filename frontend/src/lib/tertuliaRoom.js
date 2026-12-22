/**
 * La oficina de correos de la Tertulia: la imagen propia del usuario (public/tertulia/oficina.jpg, 1344×756)
 * con una zona sobre cada objeto. Cada objeto es la puerta a una sección real de la Tertulia.
 * Reutiliza la escena del estudio (components/room/Room.jsx); aquí solo viven la imagen, los textos y las zonas.
 */

export const OFFICE_IMG = { src: '/tertulia/oficina.jpg', w: 1344, h: 756 }

export const officeCopy = {
  kicker: 'Tertulia',
  title: ['La oficina', 'de correos'],
  sub: 'Cada objeto de la oficina abre una sección: toca el que quieras.',
  sceneLabel: 'Oficina de correos de la Tertulia: cada objeto abre una sección',
  groups: { mail: 'Correo', people: 'Gente', read: 'Leer', me: 'Tú' },
}

export const OFFICE_SCENE = {
  img: OFFICE_IMG,
  copy: officeCopy,
  className: 'room-office',
  // la foto del usuario va en el óvalo del certificado
  photos: { certificate: { shape: 'ellipse', x: 918.5, y: 270, w: 19.5, h: 31, old: true } },
}

/**
 * poly: contorno del objeto (con su placa) en coordenadas de la imagen 1344×756.
 * Los objetos que se solapan van después en la lista: el último gana el clic.
 * «Escribir carta» abre la correspondencia con ?escribir=1, que arranca la carta (ver Correspondence.jsx).
 */
export const OFFICE_OBJECTS = [
  { id: 'counter', label: 'Correspondencia', hint: 'Cartas recibidas, enviadas y sobres sellados', to: '/tertulia/correspondencia', group: 'mail',
    poly: [[470, 545], [860, 545], [860, 756], [470, 756]] },
  { id: 'tray', label: 'Escribir carta', hint: 'Redacta y envía una carta', to: '/tertulia/correspondencia?escribir=1', group: 'mail',
    poly: [[472, 500], [585, 500], [600, 510], [835, 510], [835, 540], [585, 552], [472, 552]] },
  { id: 'parcels', label: 'Obsequios', hint: 'Detalles que das y recibes', to: '/tertulia/obsequios', group: 'mail',
    poly: [[0, 108], [415, 108], [415, 250], [320, 250], [320, 285], [168, 285], [168, 262], [0, 262]] },
  { id: 'corner', label: 'Eros', hint: 'El espacio de dos: su libro, cartas y archivo', to: '/tertulia/pareja', group: 'mail',
    poly: [[105, 315], [425, 315], [425, 520], [380, 555], [200, 590], [110, 585]] },
  { id: 'cabinet', label: 'Amigos', hint: 'Tus amigos y las solicitudes', to: '/tertulia/amigos', group: 'people',
    poly: [[0, 290], [105, 290], [105, 583], [320, 583], [320, 625], [0, 625]] },
  { id: 'drawers', label: 'Lectores', hint: 'Encuentra y sigue a otros lectores', to: '/lectores', group: 'people',
    poly: [[0, 625], [465, 625], [465, 756], [0, 756]] },
  { id: 'cork', label: 'Avisos', hint: 'Notificaciones, solicitudes y novedades', to: '/tertulia/avisos', group: 'people',
    poly: [[1187, 150], [1297, 150], [1297, 190], [1344, 190], [1344, 455], [1122, 455], [1122, 190], [1187, 190]] },
  { id: 'pigeonholes', label: 'Para ti', hint: 'Lo que publican los lectores que sigues', to: '/tertulia/feed', group: 'read',
    poly: [[572, 268], [640, 268], [640, 455], [572, 455]] },
  { id: 'papers', label: 'Escritos', hint: 'Escritos publicados y compartidos', to: '/tertulia/escritos', group: 'read',
    poly: [[945, 545], [1100, 545], [1100, 590], [1230, 590], [1230, 610], [1344, 610], [1344, 700], [1180, 700], [1130, 697], [1012, 665], [1012, 632], [945, 605]] },
  { id: 'books', label: 'Libros', hint: 'Libros compartidos en la Tertulia', to: '/tertulia/libros', group: 'read',
    poly: [[1145, 520], [1275, 505], [1275, 578], [1344, 578], [1344, 625], [1235, 625], [1235, 640], [1145, 640]] },
  { id: 'certificate', label: 'Mi perfil', hint: 'Tu perfil: publicaciones y números', to: '/tertulia/ficha', group: 'me',
    poly: [[900, 207], [1022, 207], [1022, 325], [1000, 325], [1000, 355], [922, 355], [922, 325], [900, 325]] },
  { id: 'keys', label: 'Editar perfil', hint: 'Tu ficha, privacidad y visibilidad', to: '/tertulia/ficha', group: 'me',
    poly: [[975, 380], [1052, 380], [1052, 500], [880, 500], [880, 400], [975, 400]] },
  // La entrada oculta a las Secret Societies: el hueco entreabierto del casillero (con su vela) y el lacre
  // del sobre. Sin placa pintada ni tarjeta en móvil (`secret`). Van al final: ganan a lo que tienen debajo.
  { id: 'niche', label: 'Secret Societies', hint: 'Tengo una invitación', secret: true,
    poly: [[640, 285], [708, 285], [708, 450], [640, 450]] },
  { id: 'seal', label: 'Secret Societies', hint: 'Tengo una invitación', secret: true,
    poly: [[664, 512], [700, 512], [700, 532], [664, 532]] },
]

/** Where the candle burns, in the coordinates of the picture. */
export const OFFICE_CANDLE = { x: 662, y: 381 }

/** Objects for this session. «Mi perfil» opens the reader's page once the username is known; until then, the card editor. */
export function officeObjects({ username = null, onSecret } = {}) {
  return OFFICE_OBJECTS.map((o) => {
    if (o.secret) return { ...o, onActivate: onSecret }
    return o.id === 'certificate' && username ? { ...o, to: `/tertulia/lector/${username}` } : o
  })
}
