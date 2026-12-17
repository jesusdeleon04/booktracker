// Nuestro Libro: fixed interface labels. Short on purpose — every word of the book itself is written by the couple.
// `photo`: the real object that opens each space (public/tertulia, 900×900). `plate`: its brass plate.
export const SPACES = [
  { key: 'entrada', to: '', label: 'La Entrada', photo: '/tertulia/entrada.webp', plate: ['Entrada', 'La puerta de casa'] },
  { key: 'libro', to: 'libro', label: 'Nuestro Libro', photo: '/tertulia/libro.webp', plate: ['Nuestro Libro', 'Lo que guardamos juntos'] },
  { key: 'carta', to: 'carta', label: 'La Carta Abierta', photo: '/tertulia/carta.webp', plate: ['Carta', 'Lo que nos escribimos'] },
  { key: 'laboratorio', to: 'laboratorio', label: 'El Laboratorio de Citas', photo: '/tertulia/citas.webp', plate: ['Citas', 'Lo que imaginamos juntos'] },
  { key: 'archivo', to: 'archivo', label: 'El Archivo', photo: '/tertulia/archivo.webp', plate: ['Archivo', 'Lo que conservamos siempre'] },
]

export const SHORT = { entrada: 'Entrada', libro: 'Libro', carta: 'Carta', laboratorio: 'Citas', archivo: 'Archivo' }

export const T = {
  universe: 'Nuestro Libro',
  back: 'Tertulia',
  loading: 'Abriendo el cielo…',
  none: { kicker: 'Un universo para dos', title: 'Nuestro Libro', pick: 'Invita a una persona de tu Tertulia', empty: 'Aún no tienes amigos aceptados a quienes invitar.', invite: 'Invitar' },
  ask: { action: 'Pedir ser pareja', to: 'Para', write: 'Escribe tú lo que quieras decirle (opcional)', send: 'Enviar', back: 'Volver', open: 'Romper el sello', yes: 'Sí', notNow: 'Ahora no', from: 'De' },
  out: { kicker: 'Invitación enviada', wait: 'Esperando a', cancel: 'Retirar la invitación' },
  inn: { kicker: 'Te han invitado', accept: 'Entrar al universo', decline: 'Ahora no' },
  closed: { badge: 'Libro cerrado', again: 'Empezar otro universo', close: 'Cerrar el libro', confirm: 'Cerrar Nuestro Libro', confirmMsg: 'El libro seguirá ahí, solo para leerlo, para los dos. Cada quien podrá retirar lo que escribió.', keep: 'Seguir escribiendo', back: 'Volver al libro' },
  farewell: { title: 'Fue bonito mientras duró', lead: 'Lo que escribisteis es de quien lo escribió. Llévate tu copia: las cartas, las fotos y las piezas, en un solo archivo.', download: 'Descargar mi copia', preparing: 'Preparando…', downloaded: 'Tu copia está descargada.', erase: 'Ya la tengo: borrar de la web', eraseTitle: 'Borrar Nuestro Libro de la web', eraseMsg: 'Se borrará del todo: cartas, fotos y piezas, para las dos personas. No se puede deshacer. Asegúrate de haber guardado tu copia.', eraseYes: 'Borrar', waiting: 'Ya confirmaste. Se borrará cuando la otra persona confirme', or: 'o el', read: 'Leer el libro una última vez', deleteOn: 'Se borra solo el', theyDone: 'La otra persona ya confirmó.', again: 'Empezar otro universo' },
  entrada: { care: 'Cuidar el libro', last: 'La última carta', unread: 'sin abrir', drafts: 'borradores', pieces: 'piezas', letters: 'cartas', plans: 'citas por vivir', since: 'Desde', setDate: 'Fecha vuestra', save: 'Guardar' },
  carta: { new: 'Escribir una carta', received: 'Recibidas', sent: 'Enviadas', drafts: 'Borradores', all: 'Todas', empty: 'Aquí aparecerán vuestras cartas.', subject: 'Asunto', dedication: 'Dedicatoria', body: 'Escribe aquí', paper: 'Papel', seal: 'Sello', save: 'Guardar borrador', send: 'Enviar', saved: 'Guardado', sending: 'Enviando…', discard: 'Tirar borrador', open: 'Romper el sello', hide: 'Quitar de mi vista', withdraw: 'Retirar mi carta', chapter: 'Capítulo', noChapter: 'Sin capítulo' },
  libro: { cover: 'Nuestro Libro', open: 'Abrir', prev: 'Página anterior', next: 'Página siguiente', empty: 'El libro empieza en blanco. Cada carta enviada y cada pieza que guardéis será una página.', addPiece: 'Añadir una pieza', newChapter: 'Nuevo capítulo', chapterName: 'Nombre del capítulo', create: 'Crear', page: 'Página', of: 'de' },
  archivo: { title: 'El Archivo', add: 'Guardar una pieza', empty: 'Vuestras fotos, canciones, vídeos y fragmentos aparecerán aquí como piezas.', all: 'Todo' },
  lab: { title: 'El Laboratorio de Citas', add: 'Imaginar una cita', empty: 'El tablero empieza vacío: las ideas son vuestras.', cols: { idea: 'Ideas', proposed: 'Propuestas', planned: 'Por vivir', done: 'Vividas' }, propose: 'Proponer', accept: 'Aceptar', decline: 'Devolver a ideas', done: 'La vivimos', remember: 'Escribe cómo fue', withdraw: 'Retirar' },
  music: { search: 'Busca una canción o un artista', pick: 'Elige la canción', dedication: 'Tu dedicatoria', link: 'Prefiero pegar un enlace', catalog: 'Buscar en el catálogo', none: 'Sin resultados', play: 'Escuchar 30 s', pause: 'Pausa', open: 'Abrir en Apple Music', change: 'Cambiar', down: 'El catálogo no responde ahora.' },
  piece: {
    kinds: { memory: 'Recuerdo', quote: 'Cita', milestone: 'Hito', photo: 'Foto', song: 'Canción', video: 'Vídeo' },
    title: 'Título', body: 'Texto', source: 'De quién / artista', url: 'Enlace', date: 'Fecha', chapter: 'Capítulo', save: 'Guardar', cancel: 'Cancelar', pickPhoto: 'Elegir foto', withdraw: 'Retirar',
  },
  mine: 'Tuya',
  errors: { generic: 'Algo no salió bien. Inténtalo otra vez.' },
}
