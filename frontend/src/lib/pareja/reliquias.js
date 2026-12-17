// Eros · reliquias: what each kind asks for. Labels only — every word inside is written by the two.
const F = (name, label, type = 'text', more = {}) => ({ name, label, type, ...more })
const title = (label = 'Título') => F('title', label)
const body = (label = 'Texto') => F('body', label, 'area')

export const SKIES = [['sol', '☀️', 'Sol'], ['nubes', '☁️', 'Nubes'], ['lluvia', '🌧️', 'Lluvia'], ['tormenta', '⛈️', 'Tormenta'], ['niebla', '🌫️', 'Niebla'], ['arcoiris', '🌈', 'Arcoíris']]

// `extra: true` fields travel inside `extra`
export const KINDS = [
  { key: 'music', label: 'Canciones', add: 'Dedicar una canción', fields: [F('style', 'Objeto', 'choice', { extra: true, options: [['casete', 'Casete'], ['vinilo', 'Vinilo'], ['tarjeta', 'Tarjeta musical']] }), title('Etiqueta'), body('Dedicatoria'), F('lyric', 'Fragmento de la letra', 'area', { extra: true }), F('note', 'Nota', 'area', { extra: true }), F('mode', 'Sonido', 'mode')] },
  { key: 'dedicated', label: 'Sobres', add: 'Cerrar un sobre', fields: [title('Para…'), body('Poema o carta'), F('envelope', 'Sobre', 'choice', { extra: true, options: [['kraft', 'Kraft'], ['lacre', 'Lacre'], ['azul', 'Azul'], ['verde', 'Verde']] }), F('paper', 'Papel', 'paper'), F('audio', 'Nota de voz', 'audio')] },
  { key: 'photo', label: 'Polaroids y postales', add: 'Pegar una foto', fields: [F('photo', 'Foto', 'photo'), F('format', 'Formato', 'choice', { extra: true, options: [['polaroid', 'Polaroid'], ['postal', 'Postal']] }), title('Delante'), F('back', 'Reverso', 'area', { extra: true }), F('audio', 'Nota de voz', 'audio')] },
  { key: 'capsule', label: 'Ábrelo cuando…', add: 'Sellar una cápsula', fields: [title('Ábrelo cuando…'), body(), F('openAt', 'No antes del (opcional)', 'date'), F('paper', 'Papel', 'paper'), F('audio', 'Nota de voz', 'audio')] },
  { key: 'weather', label: 'El clima de nuestros días', add: 'Anotar el clima', fields: [F('sky', 'Cielo', 'choice', { extra: true, options: SKIES.map(([k, i, l]) => [k, `${i} ${l}`]) }), F('day', 'Día', 'date', { extra: true }), body('Una línea')] },
  { key: 'slip', label: 'Bolsillo de papelitos', add: 'Guardar un papelito', fields: [body('Papelito')] },
  { key: 'word', label: 'Diccionario privado', add: 'Anotar una palabra', fields: [title('Palabra'), body('Para nosotros significa')] },
  { key: 'story', label: 'A cuatro manos', add: 'Empezar un texto', fields: [title(), body('Primeras líneas')] },
  { key: 'voucher', label: 'Vales', add: 'Hacer un vale', fields: [title('Vale por'), body('Condiciones')] },
  { key: 'place', label: 'Mapa de lugares', add: 'Clavar un alfiler', fields: [title('Lugar'), body(), F('day', 'Día', 'date', { extra: true })] },
  { key: 'film', label: 'Cartelera', add: 'Poner en cartelera', fields: [title('Película'), body('Lo que pensamos'), F('day', 'Función', 'date', { extra: true }), F('seen', 'Vista juntos', 'check', { extra: true })] },
]
export const kindOf = (key) => KINDS.find((k) => k.key === key)
export const R = {
  ownSong: 'Canción con audio propio',
  tab: 'Reliquias', pieces: 'Piezas', off: 'Las reliquias aún no están activadas en este servidor.', empty: 'Aquí todavía no hay nada.',
  save: 'Guardar', withdraw: 'Retirar', lock: 'Fijar', unlock: 'Soltar', edit: 'Cambiar', open: 'Abrir', sealed: 'Sellado', from: 'De',
  notYet: 'Se podrá abrir el', flip: 'Dar la vuelta', record: 'Grabar voz', stop: 'Terminar', file: 'Subir audio', own: 'Audio propio', spotify: 'Enlace de Spotify',
  spotifyHint: 'https://open.spotify.com/track/…', showSpotify: 'Desplegar Spotify', hideSpotify: 'Plegar', draw: 'Sacar un papelito', turn: 'Tu turno', addTurn: 'Añadir',
  wait: 'Le toca a la otra persona', redeem: 'Canjear', redeemed: 'Canjeado el', pin: 'Toca el pliego donde va el alfiler', pickPhoto: 'Elegir foto', seen: 'Vista juntos', want: 'Por ver',
}
