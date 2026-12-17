/**
 * Catálogo central de textos de la interfaz.
 *
 * Aquí viven los textos que se repiten o que definen la voz de cada sección:
 * marca, acceso a la cuenta, encabezados, estados vacíos y avisos. El resto de
 * cadenas (etiquetas de formulario, atributos de accesibilidad…) se quedan
 * junto al componente que las usa porque no se reutilizan.
 *
 * Reglas de voz (resumen; la guía completa está en docs/identidad-verbal.md):
 *  - Cada sección habla con su propia voz, pero siempre en español natural.
 *  - Los controles (botones, enlaces) son claros primero y con personalidad después.
 *  - Nunca se afirma nada que los datos no respalden: nombres, autores, gustos y
 *    procedencias salen siempre de datos reales.
 *
 * El nombre de la aplicación (Lectio) se cambia solo aquí (y en los
 * recursos estáticos) cuando se elija el definitivo.
 */

export const brand = {
  name: 'Lectio',
  /** Texto que se lee en voz alta para el enlace del logotipo. */
  homeLabel: 'Lectio, inicio',
}

/* ------------------------------------------------------------------ */
/* Acceso a la cuenta                                                  */
/* ------------------------------------------------------------------ */

export const auth = {
  login: {
    title: ['Tu mesa sigue', 'como la dejaste'], // [texto, énfasis]
    subtitle: 'Tu biblioteca, tus escritos y tu poesía te esperan. Si es tu primera vez, preparamos una mesa nueva. Lo tuyo es solo tuyo, salvo lo que decidas compartir.',
    google: 'Continuar con Google',
    withEmail: 'Entrar con correo y contraseña',
    footnote: 'Solo guardamos tu correo y tu nombre para reconocerte. Puedes borrar tus datos desde tu perfil.',
  },
  dialog: {
    titles: { in: 'Vuelve a tu mesa', up: 'Prepara tu mesa', reset: 'Recuperar el acceso' },
    intro: {
      in: 'Tu biblioteca, tus escritos y tu poesía viven en tu cuenta y te siguen a cualquier dispositivo.',
      up: 'Con una cuenta, tu biblioteca, tus escritos y tu poesía te siguen a cualquier dispositivo. Solo tú los ves, salvo lo que decidas compartir.',
      reset: 'Escribe el correo de tu cuenta y te enviamos un enlace para elegir otra contraseña.',
    },
    or: 'o con tu correo',
    email: 'Correo electrónico',
    password: 'Contraseña',
    passwordHint: 'Al menos 6 caracteres.',
    submit: { in: 'Entrar', up: 'Crear cuenta', reset: 'Enviar enlace' },
    switchToIn: 'Ya tengo cuenta',
    switchToUp: 'Aún no tengo cuenta',
    forgot: 'No recuerdo mi contraseña',
    sentTitle: 'Te hemos escrito',
    sentConfirm: (email) => `Hemos enviado un enlace a ${email}. Ábrelo para confirmar tu cuenta y vuelve aquí a entrar.`,
    sentReset: (email) => `Si hay una cuenta con ${email}, le llegará un enlace para elegir otra contraseña. Si no lo ves, mira también en el spam.`,
    back: 'Volver a entrar',
  },
  newPassword: {
    title: 'Una contraseña nueva',
    label: 'Contraseña nueva',
    save: 'Guardar contraseña',
    done: 'Contraseña cambiada.',
  },
  account: {
    unavailable: 'Las cuentas no están configuradas: tu colección se guarda solo en este navegador.',
    checking: 'Comprobando tu sesión…',
    synced: (email) => `Sincronizada con tu cuenta (${email}).`,
    guest: 'Estás de invitado: tu colección vive solo en este navegador. Entra con tu cuenta para llevarla a todos tus dispositivos.',
    signIn: 'Entrar',
    signOut: 'Salir',
    menu: 'Tu cuenta y tu perfil',
    title: 'Tu cuenta',
    profile: 'Tu perfil lector',
    signedInAs: (email) => `Has entrado como ${email}.`,
    switchAccount: 'Cambiar de cuenta',
    logOut: 'Cerrar sesión',
    moved: (n) => `${n} ${n === 1 ? 'poema guardado' : 'poemas guardados'} en tu cuenta.`,
    moveFailed: (msg) => `No hemos podido pasarlos: ${msg}`,
  },
  /** Traducción de los fallos del servicio de cuentas. */
  errors: {
    credentials: 'El correo o la contraseña no coinciden.',
    unconfirmed: 'Falta confirmar tu correo: al registrarte te enviamos un enlace.',
    exists: 'Ese correo ya tiene una cuenta. Prueba a entrar con él.',
    weak: 'La contraseña es muy corta: necesita al menos 6 caracteres.',
    rateLimit: 'Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.',
    offline: 'No hemos podido conectar con el servicio de cuentas. Revisa tu conexión.',
    generic: 'Algo ha fallado y no hemos podido completarlo. Inténtalo de nuevo.',
  },
}

/* ------------------------------------------------------------------ */
/* Mis libros (inicio, biblioteca, ficha)                              */
/* ------------------------------------------------------------------ */

export const books = {
  home: {
    reading: { kicker: 'En la mesilla', title: 'Lo que tienes abierto' },
    next: { kicker: 'Para seguir leyendo', title: 'Quizá este sea el siguiente', more: 'Ver más sugerencias' },
    wantKicker: (n) => `${n} esperando turno`,
    recent: { kicker: 'Diario de lectura', title: 'Lo último que terminaste' },
    firstEmpty: {
      title: 'Todavía no hay libros en tus estantes',
      body: 'Busca por título, autor o ISBN y traemos la portada, la sinopsis y los datos. Tú decides en qué estante se queda.',
      add: 'Añadir mi primer libro',
      discover: 'Ver sugerencias',
    },
    nothingOpen: '¿Hay algo en la mesilla? Márcalo como «Leyendo» y aquí seguirás su progreso.',
    challenge: {
      done: (n) => `Meta cumplida: ${n} ${n === 1 ? 'libro' : 'libros'} este año.`,
      left: (n) => `${n === 1 ? 'Falta 1 libro' : `Faltan ${n} libros`} para tu meta del año.`,
    },
    headline: {
      reading: (n) => ({ lead: 'Tienes', em: n === 1 ? 'un libro' : `${n} libros`, tail: n === 1 ? 'abierto.' : 'abiertos.' }),
      shelved: { lead: '¿Qué', em: 'empezamos', tail: 'hoy?' },
      empty: { lead: 'Tu', em: 'biblioteca', tail: 'empieza hoy.' },
    },
  },
  library: {
    title: ['Tus', 'libros'],
    sub: 'Hay libros que terminan en la última página. Otros se quedan contigo.',
    kicker: (c) => `${c.all} ${c.all === 1 ? 'libro' : 'libros'} · ${c.read} ${c.read === 1 ? 'leído' : 'leídos'} · ${c.reading} leyendo · ${c.want} esperando turno`,
    empty: {
      all: ['Tu biblioteca está esperando', 'Añade el libro que tienes en la mesilla, o el que te cambió la vida. Nosotros traemos la portada y los datos.'],
      reading: ['Ahora mismo no lees nada', 'Cuando empieces un libro, márcalo como «Leyendo» y seguiremos tu progreso página a página.'],
      read: ['Todavía no has cerrado ningún libro', 'Los que termines aparecerán aquí, con tu valoración y tu reseña.'],
      want: ['Nada esperando turno', 'Guarda aquí lo que quieras leer algún día. En Descubrir hay por dónde empezar.'],
    },
  },
  detail: {
    finished: 'Terminado. Cuéntanos qué te pareció cuando quieras.',
    rating: 'Tu valoración',
  },
  toasts: {
    finished: (title) => `Terminaste «${title}».`,
    ratingSaved: 'Valoración guardada.',
    dismissed: 'Entendido: no volveremos a sugerirlo.',
    added: (title, shelf) => `«${title}» añadido a ${shelf}.`,
  },
  stats: {
    empty: { title: 'Todavía no hay nada que contar', body: 'Cuando termines algún libro, aquí verás cómo lees: géneros, autores, páginas, ritmo y récords.' },
    sinceYouStarted: 'desde que llevas la cuenta',
  },
  profile: {
    title: ['Tu manera de', 'leer'],
    genresHead: ['Géneros favoritos', 'Lo que más te llama'],
    basedOn: (signals, n) => `A partir de ${signals} señales y ${n} ${n === 1 ? 'libro' : 'libros'} de tu biblioteca`,
    learning: {
      label: 'Aprender de mi actividad',
      hint: 'Lo que abres, lees, guardas y buscas ajusta las sugerencias. Si lo apagas, no se anota nada nuevo y no se usa lo anotado.',
    },
  },
}

/* ------------------------------------------------------------------ */
/* Recomendaciones y descubrimiento                                    */
/* ------------------------------------------------------------------ */

export const plans = {
  kicker: 'Planes lectores',
  title: 'Recorridos para leer en orden',
  sub: 'Un tema, unas cuantas obras bien elegidas y un orden pensado. Agrega el plan entero a tu biblioteca y ve a tu ritmo.',
  mine: { title: 'Hechos a tu medida', sub: 'Planes que armamos con tu perfil: tus géneros, tus temas y lo que ya has leído, del libro más breve al más extenso.' },
  forYou: { title: 'Recorridos que también te encajan', sub: 'De nuestra curaduría, elegidos por tus géneros, tus autores y lo que dijiste que buscas en un libro.' },
  others: { title: 'Otros recorridos', sub: 'Fuera de lo que sueles leer, por si quieres cambiar de aires.' },
  startHere: 'Empieza por aquí',
  progress: (have, total) => (have === 0 ? `${total} libros` : `${have} de ${total} ya en tu biblioteca`),
  back: 'Descubrir',
  add: 'Agregar el plan completo',
  adding: 'Agregando…',
  complete: 'Ya tienes todo el plan',
  seeList: 'Ver mi lista',
  addedToast: (title, added, kept) =>
    kept
      ? `«${title}» está en tu biblioteca: ${added} ${added === 1 ? 'libro nuevo' : 'libros nuevos'} y ${kept} que ya tenías.`
      : `«${title}» está en tu biblioteca: ${added} libros por leer.`,
  hint: 'Se crea una lista con el nombre del plan y cada libro entra como «Quiero leerlo». Lo que ya tienes no se toca.',
  loadFailed: 'No hemos podido cargar este plan ahora. Prueba de nuevo en un rato.',
  status: { read: 'Leído', reading: 'Leyendo', want: 'En tu biblioteca' },
  year: (y) => (y < 0 ? `${-y} a. C.` : String(y)),
}

export const challenges = {
  kicker: 'Retos de lectura',
  title: ['Retos', 'para leer con calma'], // [texto, énfasis]
  sub: 'Pequeñas empresas con sello. Sin puntos ni rachas que se rompan: puedes pausar, retomar o empezar de nuevo cuando quieras, y los sellos ganados se quedan contigo.',
  back: 'Descubrir',
  link: 'Retos de lectura',
  linkHint: 'Pequeñas empresas con sello, a tu ritmo.',
  blocks: {
    active: { title: 'En curso', empty: '' },
    available: { title: 'Por empezar' },
    paused: { title: 'En pausa' },
    done: { title: 'Sellados' },
  },
  empty: 'Todavía no hay nada aquí. Acepta un reto de «Por empezar» cuando te apetezca.',
  loadFailed: 'No hemos podido cargar los retos ahora. Prueba de nuevo en un rato.',
  kind: { auto: 'Se cuenta solo', manual: 'Lo marcas tú' },
  progress: (n, goal) => `${n} de ${goal}`,
  cycles: (n) => (n === 1 ? 'Sellado una vez' : `Sellado ${n} veces`),
  sealedOn: (d) => `Sellado el ${d}`,
  accept: 'Aceptar',
  pause: 'Pausar',
  resume: 'Retomar',
  reset: 'Empezar de nuevo',
  replay: 'Jugarlo otra vez',
  mark: 'Marcar',
  cancel: 'Ahora no',
  sinceTitle: '¿Desde cuándo cuenta?',
  sinceToday: 'Desde hoy',
  sinceHistory: (n) => (n > 0 ? `Contar mi historial (${n} ya)` : 'Contar mi historial'),
  sinceHint: 'Desde hoy solo suma lo que leas a partir de ahora. Con tu historial también cuenta lo que ya tienes en la biblioteca.',
  noteLabel: 'Una nota (opcional)',
  bookLabel: 'Un libro de tu biblioteca (opcional)',
  bookNone: 'Sin libro',
  bookRequired: 'Elige el libro',
  save: 'Guardar la marca',
  removeMark: 'Quitar esta marca',
  marksTitle: 'Tus marcas',
  evidenceTitle: 'Cuentan',
  resetConfirm: 'Se borran las marcas y el avance de este intento. Los sellos que ya ganaste se quedan.',
  resetConfirmYes: 'Sí, empezar de nuevo',
  stamp: 'Sello',
  toast: {
    started: (t) => `Aceptaste «${t}».`,
    sealed: (t) => `Sellaste «${t}».`,
    paused: (t) => `«${t}» queda en pausa. No pierdes nada.`,
    resumed: (t) => `Retomaste «${t}».`,
    reset: (t) => `«${t}» empieza de nuevo. Tus sellos siguen contigo.`,
    marked: 'Marca guardada.',
    unmarked: 'Marca quitada.',
  },
}

export const discover = {
  kicker: 'Entre lectores',
  profileKicker: (archetype) => `Según tu perfil · ${archetype}`,
  title: ['Quizá', 'te interese'],
  subWithSignals: 'Salen de catálogos reales y cada uno trae su porqué: tus géneros, tus autores, lo que has valorado y lo que lees estos días.',
  subNoSignals: 'Cuando añadas libros o completes tu perfil, estas sugerencias empezarán a parecerse a ti.',
  topPick: 'el que más encaja contigo',
  another: 'Otras ideas',
  anotherHint: 'Pedir otra tanda de sugerencias',
  sectionFailed: (err) => `Esta estantería no ha podido cargar ahora (${err}). Prueba de nuevo en un rato.`,
  moods: {
    kicker: 'Por ánimo',
    title: '¿Qué ánimo traes hoy?',
    sub: 'Elige uno y buscamos libros reales que le vayan, ajustados a tus gustos.',
  },
  immersive: {
    loading: 'Preparando tus sugerencias…',
    loadingSub: 'Buscando en catálogos reales según tu perfil.',
    end: 'Has llegado al final… por ahora.',
    endSub: 'Valora lo que leas y vuelve: las sugerencias se ajustarán.',
  },
}

/* ------------------------------------------------------------------ */
/* Poesía                                                              */
/* ------------------------------------------------------------------ */

export const poetry = {
  kicker: 'Biblioteca de poesía',
  title: ['Versos para', 'leer despacio'],
  sub: 'Algunos versos encuentran su lugar mucho después de haber sido escritos.',
  forYouSub: 'Salen de Wikisource y PoetryDB, según tus libros y los poemas que guardas.',
  becauseSub: 'Cerca de ese poema, por tema o por autor.',
  booksSub: 'Libros digitalizados por Project Gutenberg, de autores cuya obra es libre en Colombia. El texto se trae al abrir cada libro.',
  anthologiesSub: 'Reunidas a partir de poetas y libros de las fuentes.',
  collection: { title: ['Lo que has', 'guardado'], emptyTitle: 'Tu antología personal empieza aquí' },
}

/* ------------------------------------------------------------------ */
/* Writer's Studio                                                     */
/* ------------------------------------------------------------------ */

export const studio = {
  kicker: "Writer's Studio",
  title: ['Tu estudio, a', 'puerta cerrada'],
  subEmpty: 'Para lo que aún no tiene destino: poemas, relatos, cartas, ideas sueltas.',
  empty: {
    title: 'No hace falta saber cómo empieza.',
    body: 'Basta con escribir la primera línea. Poemas, relatos, cartas que nunca enviarás, ideas de medianoche: todo se guarda solo mientras escribes, y vuelves exactamente donde lo dejaste.',
    cta: 'Empezar a escribir',
  },
  loose: 'Sueltos',
  looseHint: 'Escritos que aún no están en ningún libro.',
  /** What deleting a writing says: which books it leaves, and that published copies do not change. */
  deleteMessage: (title, books = []) => {
    const names = books.map((b) => `«${b.name}»${b.guest ? ' (invitado)' : ''}`)
    const where = names.length === 0 ? 'No está en ningún libro.' : `Desaparecerá también de ${names.length === 1 ? 'este libro' : 'estos libros'}: ${names.join(', ')}.`
    return `«${title}» irá a la papelera. ${where} Las copias ya publicadas o enviadas no cambian. Podrás recuperarlo durante 30 días.`
  },
}

/** Personalising the cover of a book: colour, image and ink of its spine. */
export const look = {
  open: 'Personalizar',
  title: (name) => `Personalizar la portada de «${name}»`,
  bookName: 'Nombre del libro',
  nameEmpty: 'El libro necesita un nombre.',
  color: 'Color del lomo',
  colorCustom: 'Elegir otro color',
  colorName: (hex) => `Color ${hex}`,
  ink: 'Texto del lomo',
  inks: { auto: 'Automático', light: 'Claro', dark: 'Oscuro' },
  inkNote: (ink, ratio) => `Texto ${ink === 'dark' ? 'oscuro' : ink === 'gold' ? 'dorado' : 'claro'} · contraste ${String(ratio).replace('.', ',')} a 1`,
  inkOnImage: 'Sobre la imagen se añade un degradado detrás del título para que se lea.',
  inkWarn: (ratio) => `Con este color el texto se lee mal (contraste ${String(ratio).replace('.', ',')} a 1).`,
  inkUse: (ink) => `Usar texto ${ink === 'dark' ? 'oscuro' : 'claro'}`,
  image: 'Imagen de portada',
  upload: 'Subir imagen',
  library: 'Mis imágenes',
  libraryEmpty: 'Aún no has subido imágenes. Las que subas quedarán aquí para reutilizarlas.',
  remove: 'Quitar imagen',
  useImage: 'Usar esta imagen',
  frameX: 'Encuadre horizontal',
  frameY: 'Encuadre vertical',
  reset: 'Restablecer',
  save: 'Guardar',
  cancel: 'Cancelar',
  saved: 'Portada actualizada.',
  hint: 'Tu portada se copia al publicar o enviar el libro; el color del lomo solo se ve en tu estantería.',
  preview: 'Así se verá',
}

/** The shelf of «Mis libros» in the Studio. */
export const shelf = {
  title: 'Mis libros',
  all: 'Todos',
  loose: 'Sueltos',
  looseHint: 'Escritos que aún no están en ningún libro.',
  newBook: 'Nuevo libro',
  newBookName: 'Nombre del libro',
  create: 'Crear libro',
  cancel: 'Cancelar',
  slot: 'Un hueco en la balda para un libro nuevo',
  slotLabel: 'Añadir',
  empty: 'Tu estantería está vacía. Crea tu primer libro y empieza a llenarla.',
  chapters: (n) => `${n} ${n === 1 ? 'capítulo' : 'capítulos'}`,
  frontCover: (name) => `Portada de «${name}»`,
  spineLabel: (name, kind, n) => `${name}, ${kind || 'libro'}, ${n} ${n === 1 ? 'capítulo' : 'capítulos'}`,
  open: 'Abrir libro',
  openHint: 'Abre el libro: su orden, su portada y su vista de lectura.',
  words: (n) => `${Number(n || 0).toLocaleString('es-ES')} palabras`,
  statuses: { draft: 'Borrador', revised: 'Revisado', final: 'Terminado' },
  guest: 'invitado',
  excluded: 'fuera del libro',
  noChapters: 'Este libro aún no tiene capítulos. Escribe un escrito nuevo o muévelo aquí desde sus ajustes.',
  chaptersOf: (name) => `Capítulos de «${name}»`,
  views: { label: 'Ver el libro como', cards: 'Tarjetas', list: 'Lista' },
  editions: { antigua: 'Antigua', clasica: 'Clásica', moderna: 'Moderna', mecanografiada: 'Mecanografiada', horaAzul: 'Hora azul' },
  selected: (name, kind, n, edition) => [name, kind, `${n} ${n === 1 ? 'capítulo' : 'capítulos'}`, edition && `edición ${edition}`].filter(Boolean).join(' · '),
}

/* ------------------------------------------------------------------ */
/* Correspondencia y tertulia                                          */
/* ------------------------------------------------------------------ */

export const letters = {
  kicker: 'Correspondencia',
  title: ['Hay cosas que merecen llegar', 'en un sobre'],
  sub: 'Lo que te escriben tus amigos llega cerrado con lacre. Ábrelo cuando tengas un momento para leerlo con calma.',
}

export const publish = {
  action: 'Publicar en Tertulia',
  manage: 'Publicado en Tertulia',
  title: 'Publicar en Tertulia',
  intro: 'Esto es lo que verán. Tu escrito se publica tal cual: con su título, su libro, sus saltos de línea y su portada.',
  titleLabel: 'Título',
  introLabel: 'Unas palabras de presentación (opcional)',
  introPlaceholder: 'Puedes dejarlo vacío: el escrito habla solo.',
  audience: '¿Quién puede leerlo?',
  audienceNote: 'La audiencia no se cambia sola: puedes modificarla o retirar la publicación cuando quieras.',
  confirm: 'Publicar',
  confirmFor: (label) => `Publicar para: ${label.toLowerCase()}`,
  publishing: 'Publicando…',
  empty: 'La hoja está en blanco: escribe algo antes de publicarla.',
  done: 'Ya está publicado',
  doneFriends: 'Tus amigos de la Tertulia ya pueden leerlo.',
  donePrivate: 'Queda guardado solo para ti. Puedes abrirlo a tus amigos cuando quieras.',
  view: 'Ver publicación',
  pending: 'Has cambiado el escrito desde que lo publicaste. Lo que leen tus amigos sigue siendo la versión anterior.',
  update: 'Actualizar publicación',
  updated: 'Publicación actualizada. Quien la lea verá que se ha actualizado.',
  withdraw: 'Retirar',
  withdrawn: 'Publicación retirada: ya nadie más puede leerla.',
  upToDate: 'La publicación está al día con tu escrito.',
  saveAudience: 'Guardar audiencia',
  isPoem: 'Es un poema',
  isPoemHint: 'Se publica como poema: con sus versos y saltos de línea tal cual.',
  publicPoem: 'Hacerlo público en la Tertulia',
  publicHint: 'Cualquier lector con cuenta podrá leerlo y verlo en los feeds. Puedes retirarlo cuando quieras.',
  publicPoemHint: 'Cualquier lector con cuenta podrá leerlo y tu nombre aparecerá junto a los poetas, con el sello «Poeta de Lectio». Puedes retirarlo cuando quieras.',
  publicPoemOn: 'En la selección de poesía: cualquier lector puede leerlo.',
  donePublic: 'Ya es público: lo verán los lectores en la Tertulia.',
}

export const writings = {
  kicker: 'Escritos',
  title: ['Lo que escriben', 'tus amigos'],
  sub: 'Textos que han salido del estudio de cada uno, tal como los escribieron. Solo los ves tú y quien su autor haya elegido.',
  emptyFeed: ['Aún no hay escritos', 'Cuando un amigo publique algo desde su Writer’s Studio, lo encontrarás aquí.'],
  emptyMine: ['Todavía no has publicado nada', 'Abre un escrito en el estudio y pulsa «Publicar en Tertulia». Tú decides quién puede leerlo.'],
  reactions: 'Una reacción discreta',
  replies: 'Respuestas',
  replyHint: 'Tu respuesta solo la leen el autor y tú.',
  replyPlaceholder: 'Escribe unas líneas al autor…',
  authorHint: 'Las respuestas de tus lectores son privadas: cada conversación es solo entre esa persona y tú.',
}

export const tertulia = {
  notices: { kicker: 'Avisos', title: 'Lo que ha llegado' },
  shareBook: {
    label: 'Compartir libro',
    title: 'Compartir libro',
    to: '¿Con quién?',
    note: 'Unas palabras (opcional)',
    notePlaceholder: 'Creo que te gustaría porque…',
    includeRating: (r) => `Incluir mi valoración (${r}★)`,
    send: 'Enviar',
    sending: 'Enviando…',
    cancel: 'Cancelar',
    notInLibrary: 'No está en tu biblioteca: tus amigos recibirán la ficha, sin que se añada a tus estantes.',
    sent: (title, names) => `«${title}» va de camino a ${names}.`,
    doneTitle: 'Enviado',
    doneBody: (names) => `Le llegará a ${names} entre sus obsequios.`,
    close: 'Listo',
  },
  shelf: {
    kicker: 'Mi estantería',
    title: 'Libros que me acompañan',
    sub: 'Elige hasta ocho de tu biblioteca, ponlos en el orden que quieras y decide quién ve la estantería. Nada se muestra si tú no lo eliges.',
    hiddenNote: 'La estantería está oculta: tus libros siguen en tu biblioteca y esta selección se guarda por si la vuelves a mostrar.',
    empty: 'Aún no has elegido ningún libro para tu estantería.',
    show: 'Mostrar mi estantería en mi ficha',
    pickFrom: 'Elige de tu biblioteca',
    favoritesFirst: 'Primero, los de tu lista de Favoritos',
    search: 'Buscar en tu biblioteca',
    moveLeft: (t) => `Mover «${t}» antes`,
    moveRight: (t) => `Mover «${t}» después`,
    remove: (t) => `Quitar «${t}» de la estantería`,
    full: 'Ya tienes ocho: quita uno para añadir otro.',
  },
}

/* ------------------------------------------------------------------ */
/* Errores de conexión comunes                                         */
/* ------------------------------------------------------------------ */

export const errors = {
  server: `No hemos podido conectar con el servidor de ${brand.name}.`,
}

/* ------------------------------------------------------------------ */
/* Libros subidos y Sala de lectura                                    */
/* ------------------------------------------------------------------ */

export const upload = {
  // What a failed upload says when the server did not answer in JSON (a proxy or an old server).
  failure: (status, limitMb) =>
    status === 404 || status === 405
      ? 'El servidor no reconoce la subida de libros: lo que está en marcha es una versión anterior. Reinícialo o vuelve a desplegarlo.'
      : status === 413
        ? limitMb
          ? `El archivo supera el máximo de ${limitMb} MB que admite el servidor.`
          : 'El archivo supera el límite que admite el servidor.'
        : status === 502 || status === 503 || status === 504
          ? `El servidor no respondió a tiempo (código ${status}). Si el archivo es grande, inténtalo otra vez; si se repite, avisa a quien administra el servidor.`
          : `El servidor respondió con un error (${status}).`,
  tab: 'Cargados',
  button: 'Subir libro',
  title: 'Subir libros',
  drop: 'Suelta aquí tus libros',
  hint: (mb) => `EPUB, PDF, MOBI/AZW3 o FB2, hasta ${mb} MB cada uno. Puedes soltar varios a la vez.`,
  choose: 'Elegir archivos',
  privacy: 'Tus archivos son copias personales: no se comparten por la Tertulia ni van en la exportación (la copia de seguridad lleva solo los datos de cada libro).',
  queued: 'En cola…',
  reading: 'Leyendo sus datos…',
  uploading: 'Subiendo',
  done: 'Listo: ya está en tu biblioteca.',
  attached: 'Ya lo tenías en la biblioteca: le hemos añadido el archivo.',
  duplicate: 'Este archivo ya estaba subido.',
  failed: 'No se pudo subir. Inténtalo de nuevo.',
  open: 'Abrir ficha',
  dismiss: 'Quitar de la lista',
  close: 'Listo',
  empty: ['Aún no has subido ningún libro', 'Suelta un EPUB o un PDF y lo leerás aquí mismo, con una lámpara encendida y el sitio donde lo dejaste.'],
  dropAnywhere: 'Suelta para subir',
  complete: 'Completar datos',
  completeHint: 'Hemos leído el archivo. ¿Traemos portada, sinopsis y géneros del catálogo?',
}

export const room = {
  read: 'Leer',
  resume: 'Seguir leyendo',
  open: 'Abrir en la Sala de lectura',
  loading: 'Encendiendo la lámpara…',
  notFound: 'No encontramos ese libro. Quizá ya no está en tu biblioteca.',
  noFile: 'Este libro no tiene archivo subido.',
  failed: 'No se pudo abrir el libro.',
  retry: 'Reintentar',
  back: 'Volver a la ficha',
  contents: 'Índice',
  search: 'Buscar en el libro',
  searchPlaceholder: 'Una palabra o una frase…',
  noResults: 'No aparece en este libro.',
  settings: 'Ajustes de lectura',
  highlights: 'Subrayados',
  noHighlights: 'Aún no has subrayado nada. Selecciona un pasaje para marcarlo.',
  bookmark: 'Marcar página',
  bookmarks: 'Marcapáginas',
  focus: 'Modo foco',
  exitFocus: 'Salir del modo foco',
  finishedAsk: 'Llegaste al final.',
  finishedCta: 'Marcar como leído',
  finishedLater: 'Todavía no',
  finishedDone: (t) => `Terminaste «${t}». Que descanse en la estantería.`,
  progress: (p) => `${p} %`,
}

// Imágenes y audios pegados en la hoja del Estudio.
export const studioMedia = {
  insertBreak: 'Salto de página',
  insertBreakHint: 'Lo que sigue empieza en una página nueva del libro impreso, el PDF, el DOCX y el EPUB. Se ve como [[salto]] en la hoja.',
  insert: 'Insertar',
  insertAria: 'Insertar una imagen, un audio o un salto de página en la línea actual',
  insertImage: 'Imagen',
  insertAudio: 'Audio',
  offline: 'Para añadir imágenes o audios hace falta conexión. Lo que escribes sigue guardándose en este dispositivo.',
  // imagen
  imageTitle: 'Pegar una imagen',
  captionLabel: 'Pie de foto (opcional)',
  captionPlaceholder: 'Mi abuela en el patio, 1984',
  upload: 'Subir imagen',
  library: 'Tus imágenes',
  preparing: 'Preparando la imagen…',
  dropImage: 'Suelta una imagen o elige una de tu dispositivo',
  imageHint: 'JPG, PNG, WebP o GIF. Las fotos grandes se reducen solas para que tu estudio siga ligero.',
  noImages: 'Aún no tienes imágenes. Las que subas quedarán aquí para usarlas en otros escritos.',
  useImage: 'Pegar esta imagen',
  imageNoToken: 'Esta imagen es antigua y no se puede pegar en el texto. Súbela de nuevo.',
  // audio
  audioTitle: 'Añadir un audio',
  audioUpload: 'Subir archivo',
  audioRecord: 'Grabar',
  audioLibrary: 'Míos',
  audioTitleLabel: 'Título (opcional)',
  audioTitlePlaceholder: 'Una nana, una voz, la lluvia',
  audioHint: (mb, min) => `MP3, M4A, OGG o WebM, hasta ${mb} MB y ${min} minutos.`,
  chooseAudio: 'Elegir un archivo de audio',
  noAudios: 'Aún no tienes audios. Los que subas o grabes quedarán aquí para usarlos en otros escritos.',
  uploadingAudio: 'Subiendo el audio…',
  recordIntro: 'Se graba con el micrófono de este dispositivo. El navegador te pedirá permiso y no empieza hasta que lo pulses.',
  allowMic: 'Permitir el micrófono y grabar',
  recording: 'Grabando',
  stopRecording: 'Detener',
  recordAgain: 'Grabar de nuevo',
  useRecording: 'Pegar esta grabación',
  limitReached: (min) => `Llegaste a los ${min} minutos, que es el máximo: la grabación se detuvo.`,
  recordUnsupported: 'Este navegador no puede grabar. Sube un archivo de audio.',
  placeAudio: 'Pegar en el texto',
  // pegatinas
  editCaption: 'Cambiar el pie',
  editTitle: 'Cambiar el título',
  saveLabel: 'Guardar',
  removeFromPage: 'Quitar de la hoja',
  play: 'Reproducir',
  pause: 'Pausar',
  missingImage: 'Esta imagen ya no está en tu estudio.',
  missingAudio: 'Este audio ya no está en tu estudio.',
  untitledAudio: 'Audio',
  playFailed: 'No se pudo reproducir el audio.',
  // al compartir
  notShared: 'Las imágenes y los audios todavía no viajan en una publicación o una carta: se envía solo el texto.',
  // copia de seguridad
  backupWithMedia: 'Incluir imágenes y audios',
  backupMediaSize: (mb, over) => `Pesan unos ${mb} MB en la copia.${over ? ' Es más de lo que se puede restaurar de una vez (32 MB): guárdala solo como archivo.' : ''}`,
}

/** La ficha de un libro del Estudio (un libro hecho de tus escritos: cada escrito es un capítulo). */
export const studioBook = {
  publish: 'Publicar en la Tertulia',
  sendToFriends: 'Enviar a amigos',
  open: 'Abrir libro',
  openHint: 'Ordena sus capítulos, elige portada y edición, y léelo como un libro.',
  kicker: 'Tu libro',
  back: 'Volver al estudio',
  saved: 'Guardado',
  saving: 'Guardando…',
  conflict: 'Este libro cambió en otra pestaña. Recarga para ver la última versión.',
  titleLabel: 'Título',
  subtitleLabel: 'Subtítulo',
  authorLabel: 'Autor',
  dedicationLabel: 'Dedicatoria',
  dedicationHint: 'Una línea para alguien, si quieres.',
  epigraphLabel: 'Epígrafe',
  epigraphHint: 'Unas palabras que abren el libro.',
  prefaceLabel: 'Prólogo',
  prefaceHint: 'Lo que le dirías al lector antes de que empiece.',
  coverLabel: 'Portada',
  coverAuto: 'Sin imagen: se usa una portada mecanografiada con el título.',
  coverChoose: 'Elegir imagen',
  coverChange: 'Cambiar',
  coverRemove: 'Quitar',
  editionLabel: 'Edición',
  chaptersLabel: 'Capítulos',
  chaptersHint: 'Cada escrito del libro es un capítulo. Arrastra para ordenar; desmarca los que no entran.',
  noChapters: 'Este libro aún no tiene escritos. Escribe uno y volverá aquí como capítulo.',
  allExcluded: 'Ningún capítulo entra todavía. Marca al menos uno para poder leer o descargar el libro.',
  words: (n) => `${n.toLocaleString('es-ES')} palabras`,
  untitled: 'Sin título',
  up: 'Subir',
  down: 'Bajar',
  include: 'Incluir en el libro',
  previewLabel: 'Así se ve',
  readInRoom: 'Leer en la Sala de lectura',
  downloadPdf: 'Descargar PDF',
  downloadEpub: 'Descargar EPUB',
  preparing: 'Preparando…',
  downloadDone: 'Tu libro está descargado.',
  emptyBook: 'Este libro todavía no tiene capítulos.',
  failedLoad: 'No pudimos abrir la ficha de este libro.',

  // ── el taller del libro (E3/E4) ──
  myBooks: 'Mis libros',
  read: 'Leer',
  shareMenu: 'Publicar y compartir',
  tabs: { outline: 'Índice', sheet: 'Ficha', preview: 'Vista' },
  tabsLabel: 'Partes del taller',
  outline: 'Índice',
  board: 'Fichas',
  list: 'Lista',
  viewLabel: 'Cómo ver el índice',
  levels: { part: 'Parte', chapter: 'Capítulo', scene: 'Escena', matter: 'Pieza' },
  addPart: 'Añadir parte',
  addChapterIn: 'Añadir capítulo dentro',
  newPart: (n) => `Parte ${n}`,
  newChapter: 'Capítulo nuevo',
  partWithChapter: (t) => `Parte añadida, con «${t}» dentro para escribir.`,
  rename: 'Renombrar',
  renameLabel: (t) => `Nombre de «${t}»`,
  remove: 'Quitar del índice',
  removeHint: 'El escrito no se borra: queda en «Sin colocar».',
  removeGuest: 'Quitar de este libro',
  openWriting: 'Abrir en la máquina de escribir',
  includeOf: (t) => `Incluir «${t}» en el libro`,
  fold: (t) => `Plegar «${t}»`,
  unfold: (t) => `Desplegar «${t}»`,
  moreFor: (t) => `Más acciones para «${t}»`,
  moveHandle: (t) => `Mover «${t}». Espacio para coger, flechas para mover, Espacio para soltar, Escape para cancelar.`,
  indent: 'Meter en la sección de arriba',
  outdent: 'Sacar de su sección',
  upOf: (t) => `Subir «${t}»`,
  downOf: (t) => `Bajar «${t}»`,
  indentOf: (t) => `Meter «${t}» en la sección de arriba`,
  outdentOf: (t) => `Sacar «${t}» de su sección`,
  grabbed: (t) => `Cogido «${t}». Flechas arriba y abajo para cambiar el orden, derecha e izquierda para cambiar de nivel.`,
  moving: (t, pos, count, parent) => `Moviendo «${t}»: posición ${pos} de ${count}${parent != null ? `, dentro de «${parent || 'Sin nombre'}»` : ', en el primer nivel'}.`,
  dropped: (t, pos, count, parent) => `«${t}» queda en la posición ${pos} de ${count}${parent != null ? `, dentro de «${parent || 'Sin nombre'}»` : ''}.`,
  cancelled: (t) => `Movimiento cancelado. «${t}» vuelve a su sitio.`,
  cannot: 'Ahí no puede ir: un libro tiene como máximo tres niveles (parte, capítulo, escena).',
  unplacedTitle: 'Sin colocar',
  unplacedHint: 'Escritos de este libro que aún no tienen sitio en el índice. Mientras tanto se leen al final.',
  addToBook: 'Añadir al libro',
  addToBookOf: (t) => `Añadir «${t}» al libro`,
  outOfParts: 'Fuera de partes',
  moveTo: 'Mover a…',
  moveToOf: (t) => `Mover «${t}» a…`,
  chooseColumn: 'Parte que ves',
  emptyColumn: 'Nada aquí todavía.',
  emptyOutline: 'Este libro aún no tiene escritos. Escribe uno y aparecerá aquí.',
  summary: 'Resumen',
  summaryHint: 'Una o dos líneas para ti: aparece en las fichas. Sin resumen se ve el principio del texto.',
  summaryOf: (t) => `Resumen de «${t}»`,
  status: { draft: 'Borrador', revised: 'Revisado', final: 'Final' },
  selected: 'Elemento elegido',
  pickSomething: 'Elige un capítulo o una parte en el índice para ver aquí su resumen.',
  sections: { cover: 'Portada y lomo', edition: 'Diseño', front: 'Preliminares', state: 'Estado y tipo', meta: 'Datos del libro', editions: 'Ediciones', progress: 'Progreso', notebook: 'Notas, ideas y fuentes' },
  // Etapa C · piezas editoriales
  addPiece: 'Añadir pieza',
  matter: { credits: 'Créditos', dedication: 'Dedicatoria', epigraph: 'Epígrafe', preface: 'Prólogo', acknowledgements: 'Agradecimientos', afterword: 'Epílogo', about: 'Sobre quien escribe', other: 'Otras obras', custom: 'Pieza libre' },
  matterZone: 'Dónde va',
  zones: { front: 'Delante del índice', back: 'Al final del libro' },
  matterTitle: 'Título (opcional)',
  matterBody: 'Texto',
  matterEmpty: 'Sin texto todavía: no sale en el libro hasta que escribas algo.',
  creditsHint: '© año y nombre, edición, ISBN si lo tienes, derechos.',
  // Etapa C · diseño
  design: {
    base: 'Estilo base', trim: 'Tamaño de página', margins: 'Márgenes', bodyFont: 'Letra del texto', titleFont: 'Letra de títulos',
    size: 'Tamaño de letra', leading: 'Interlineado', justify: 'Texto justificado', indent: 'Sangría al empezar párrafo',
    dropcap: 'Capitular al abrir capítulo', separator: 'Separador de escenas', cover: 'Portada sin imagen',
    backText: 'Texto de contraportada', aboutText: 'Sobre quien escribe', reset: 'Restablecer el estilo',
    columns: 'Columnas del texto', oneColumn: 'Una', twoColumns: 'Dos', headerText: 'Encabezado de página (opcional)', footerText: 'Pie de página, junto al número (opcional)',
    note: 'El tamaño, los márgenes, las columnas y el encabezado y pie valen para el PDF y el DOCX; en el EPUB los decide cada lector. La vista de al lado muestra una columna.',
    separators: { asterism: '* * *', ornament: '✦', rule: 'Filete', space: 'En blanco' },
    covers: { classic: 'Clásica', modern: 'Moderna', typed: 'Mecanografiada' },
    failed: 'No se pudo guardar el diseño. Prueba de nuevo.',
  },
  // Etapa D
  docx: 'Descargar DOCX (Word)',
  manuscript: 'Manuscrito para editorial',
  meta: {
    description: 'Descripción', tags: 'Etiquetas del libro', addTag: 'Nueva etiqueta', removeTag: (t) => `Quitar «${t}»`,
    people: 'Colaboradores', addPerson: 'Añadir colaborador', personName: 'Nombre', personRole: 'Papel', removePerson: (n) => `Quitar a ${n || 'colaborador'}`,
    roles: { illustration: 'Ilustración', translation: 'Traducción', editing: 'Edición', foreword: 'Prólogo', proofreading: 'Corrección', other: 'Colaboración' },
    note: 'Salen en el EPUB, el PDF, el DOCX y en lo que publiques o envíes.',
  },
  editions: {
    intro: 'Una edición es una foto fija del libro: no cambia aunque sigas escribiendo. Puedes leerla y descargarla cuando quieras.',
    save: 'Guardar esta versión como edición', note: 'Nota (opcional): corregida, para el concurso…',
    name: (n) => `${n}.ª edición`, facts: (d, c, w) => `${d} · ${c} ${c === 1 ? 'capítulo' : 'capítulos'} · ${w.toLocaleString('es-ES')} palabras`,
    read: 'Leer', epub: 'EPUB', pdf: 'PDF', docx: 'DOCX', remove: 'Borrar',
    removeTitle: 'Borrar esta edición', removeMessage: (n) => `Se borra la ${n}.ª edición guardada. Tu libro y tus escritos no cambian.`,
    saved: (n) => `Guardada la ${n}.ª edición.`, none: 'Todavía no has guardado ninguna.', failed: 'No se pudo completar. Prueba de nuevo.',
  },
  progress: {
    words: 'Palabras', chapters: 'Capítulos', byStatus: 'Por estado', goal: 'Meta de palabras (solo para ti)', pages: 'Páginas en imprenta',
    chars: 'Caracteres', charsHint: (n) => `${n.toLocaleString('es-ES')} con espacios`, dailyGoal: 'Meta diaria de palabras (solo para ti)',
    today: (w, g) => (g ? `Hoy: ${Math.max(0, w).toLocaleString('es-ES')} de ${g.toLocaleString('es-ES')} palabras` : `Hoy: ${Math.max(0, w).toLocaleString('es-ES')} palabras`), todayDone: 'Meta de hoy cumplida.',
    count: 'Contar páginas', counting: 'Contando…', of: (w, g) => `${w.toLocaleString('es-ES')} de ${g.toLocaleString('es-ES')} (${Math.min(100, Math.round((w / g) * 100))} %)`,
  },
  chapterGoal: 'Meta de palabras del capítulo (solo para ti)', chapterNotes: 'Notas del capítulo', chapterNotesHint: 'Ideas, fuentes, pendientes. Solo las ves tú; nunca se imprimen. Las tienes a la vista al escribir, en «Consultar al lado».',
  moreDesign: 'Más diseño', goals: 'Metas',
  centerLabel: 'Qué ver en el centro', center: { view: 'Vista', front: 'Preliminares', notebook: 'Notas', meta: 'Datos' },
  previewPage: (p, n) => `Página ${p} de ${n}`, previewFailed: 'No se pudo dibujar la vista del libro.',
  tagsLabel: 'Etiquetas del escrito', addWritingTag: 'Nueva etiqueta', filterBy: 'Filtrar por etiqueta', filterAll: 'Todas', tagFailed: 'No se pudo guardar la etiqueta.',
  // Etapa C · imprenta
  print: {
    menu: 'PDF para imprenta…',
    title: 'Preparar para imprenta',
    intro: 'Solo el interior: tamaño de corte, márgenes enfrentados, folios y cabeceras. La portada se sube aparte.',
    checking: 'Maquetando y comprobando…',
    summary: (pages, trim, gutter) => `${pages} páginas · ${trim} · medianil de ${gutter} mm`,
    ok: 'No encontramos problemas.',
    download: 'Descargar PDF',
    view: 'Ver el PDF',
    close: 'Cerrar',
    failed: 'No se pudo preparar el PDF.',
    levels: { error: 'Hay que corregirlo', warn: 'Conviene revisarlo', info: 'Para que lo sepas' },
    emptyChapter: (t) => `«${t}» no tiene texto.`,
    untitled: (n) => `El capítulo ${n} no tiene título.`,
    lowImage: (t, ppi) => `Una imagen de «${t}» quedaría a ${ppi} puntos por pulgada; para imprimir se piden 300.`,
    missingImage: (n) => `${n === 1 ? 'Una imagen no se pudo' : `${n} imágenes no se pudieron`} cargar.`,
    tooShort: (n) => `El libro tiene ${n} páginas; Amazon KDP pide al menos 24.`,
    tooLong: (n) => `El libro tiene ${n} páginas; Amazon KDP admite hasta 828.`,
    review: (n) => `La revisión por reglas señala ${n} ${n === 1 ? 'posible error' : 'posibles errores'} de puntuación u ortografía.`,
    audio: (n) => `${n === 1 ? 'Un audio aparece' : `${n} audios aparecen`} solo como una nota: en papel no suenan.`,
    noCredits: 'No hay página de créditos. Puedes añadirla en el Índice.',
  },
  bookState: 'Estado del libro',
  bookKind: 'Tipo de libro',
  bookKindHint: 'Novela, poemario, ensayo…',
  noType: 'Sin elegir', typeHint: 'Al elegir uno se ajusta el diseño; después puedes cambiar lo que quieras.', addTypePieces: 'Añadir sus piezas habituales',
  typeApplied: (t) => `Diseño ajustado para ${t.toLowerCase()}.`, piecesAdded: (n) => (n ? `${n} ${n === 1 ? 'pieza añadida' : 'piezas añadidas'} al índice.` : 'El libro ya tiene esas piezas.'),
  notebook: { notes: 'Notas del libro', ideas: 'Ideas', sources: 'Fuentes y referencias', perLine: 'Una por línea.', private: 'Solo las ves tú; nunca se imprimen.', printSources: 'Imprimir las fuentes al final del libro' },
  states: { '': 'Sin indicar', idea: 'Idea', escribiendo: 'Escribiendo', revisando: 'Revisando', terminado: 'Terminado' },
  widen: 'Ampliar vista',
  narrow: 'Volver a los tres paneles',
  showOutline: 'Mostrar índice',
  showSheet: 'Mostrar ficha',
  prevPage: 'Página anterior',
  nextPage: 'Página siguiente',
  dirty: 'Cambios sin guardar',
  offline: 'Sin conexión: tus cambios están a salvo en este dispositivo',
  changedElsewhere: 'Este libro cambió en otro sitio',
  retry: 'Reintentar',
  conflictTitle: 'Este libro cambió en otro sitio',
  conflictBody: 'Mientras editabas aquí, el libro se guardó desde otra pestaña u otro dispositivo. Elige con qué versión te quedas: no se descarta nada hasta que decidas.',
  conflictRestored: 'En este dispositivo quedaron cambios sin enviar, y el libro cambió después en otro sitio. Elige con qué versión te quedas.',
  seeChanges: 'Ver cambios',
  hideChanges: 'Ocultar cambios',
  keepMine: 'Quedarme con la mía',
  keepTheirs: 'Quedarme con la del libro',
  mineLabel: 'En este dispositivo',
  theirsLabel: 'En el libro',
  untitledPart: 'Sin nombre',
  guest: 'invitado',
  shareShort: 'Compartir',
  indentShort: 'Meter',
  // E5 · la biblioteca dentro del libro
  bring: 'Traer de tu biblioteca',
  bringTitle: 'Traer escritos a este libro',
  bringIntro: 'Entran como invitados: no se copian. Siguen viviendo en su libro y, si los corriges, cambian en los dos. Las copias ya publicadas o enviadas no cambian.',
  bringSearch: 'Buscar por título',
  bringAll: 'Todos',
  bringLoose: 'Sueltos',
  bringWhere: 'Dónde',
  bringEnd: 'Al final del libro',
  bringEndOf: (t) => `Al final de «${t}»`,
  bringHere: 'ya está en este libro',
  bringNone: 'No hay escritos que coincidan.',
  bringCancel: 'Cancelar',
  bringGo: (n) => (n === 0 ? 'Traer' : n === 1 ? 'Traer 1 escrito' : `Traer ${n} escritos`),
  bringDone: (n) => (n === 1 ? 'Un escrito entra como invitado.' : `${n} escritos entran como invitados.`),
  bringFailed: 'No pudimos abrir tu biblioteca. Prueba de nuevo.',
  guestHint: 'lo que cambies en su texto cambia en todos sus libros.',
  // E6 · escribir dentro del libro
  stripLabel: (t) => `Capítulos de «${t || 'este libro'}»`,
  backToIndex: 'Índice',
  backToBook: 'Libro',
  chapterOf: (i, n) => `Capítulo ${i} de ${n}`,
  jumpTo: 'Ir a un capítulo',
  prevChapter: (t) => `Capítulo anterior: «${t}»`,
  nextChapter: (t) => `Capítulo siguiente: «${t}»`,
  noPrev: 'Es el primer capítulo',
  noNext: 'Es el último capítulo',
  newChapterHere: 'Nuevo capítulo aquí',
  seeInBook: 'Ver en la vista del libro',
  guestBandHere: (home) => `Este escrito es invitado en este libro: vive en ${home ? `«${home}»` : 'tus sueltos'}. Lo que cambies aquí cambia también allí.`,
  guestBandMany: (names) => `Este escrito está en ${names.length} libros: ${names.map((n) => `«${n}»`).join(', ')}. Lo que cambies aquí cambia en todos.`,
  guestBandNote: 'Las copias ya publicadas o enviadas no cambian.',
  guestFrom: (b) => (b ? `invitado de «${b}»` : 'invitado, suelto'),
  outdentShort: 'Sacar',
}


/* ------------------------------------------------------------------ */
/* Libros en la Tertulia (publicar y enviar un libro del Estudio)       */
/* ------------------------------------------------------------------ */
export const tertuliaBooks = {
  publishTitle: 'Publicar el libro en la Tertulia',
  manageTitle: 'Tu libro en la Tertulia',
  publishIntro: 'Se publica una copia congelada: capítulos, portada, imágenes y audios tal como están ahora. Lo que cambies después en tu estudio no la toca.',
  manageIntro: 'Lo que ven tus amigos es la copia de la última vez. Cuando quieras que vean los cambios, actualiza la publicación.',
  audienceLabel: 'Quién puede leerlo',
  chooseAudience: 'Elige quién puede leerlo: no se publica nada hasta que lo decidas.',
  downloadLabel: 'Permitir que descarguen el libro (PDF y EPUB)',
  downloadHint: 'Apagado por defecto. Quien pueda leerlo lo lee siempre en la sala; esto solo decide si puede llevárselo.',
  publish: 'Publicar',
  save: 'Guardar cambios',
  refresh: 'Actualizar publicación',
  withdraw: 'Retirar',
  cancel: 'Cancelar',
  close: 'Cerrar',
  loading: 'Abriendo el libro…',
  published: 'Libro publicado.',
  saved: 'Cambios guardados.',
  refreshed: 'Publicación actualizada.',
  withdrawn: 'Retirado: ahora solo lo ves tú.',
  seeIt: 'Ver cómo lo ven',
  updatedAt: (when) => `Actualizado ${when}.`,
  sendTitle: 'Enviar el libro a tus amigos',
  sentTitle: 'Libro en camino',
  sendIntro: 'Es un obsequio privado: cada amigo lo recibe en su sala, con una copia congelada del libro.',
  to: 'Para',
  noteLabel: 'Unas palabras para acompañarlo (opcional)',
  notePlaceholder: 'Para que lo leas con calma…',
  send: 'Enviar libro',
  sentBody: 'Lo recibirán en su sala de lectura, con un aviso. Puedes ver a quién lo enviaste.',
  seeSent: 'Ver enviados',
  feed: 'De tus amigos',
  mine: 'Los tuyos',
  received: 'Recibidos',
  sentBox: 'Enviados',
  emptyFeed: ['Aún no hay libros', 'Cuando un amigo publique un libro, aparecerá aquí.'],
  emptyMine: ['Todavía no has publicado ningún libro', 'Abre uno de tus libros del estudio y publícalo cuando esté listo.'],
  emptyReceived: ['Ningún libro en el buzón', 'Los libros que tus amigos te envíen llegarán aquí.'],
  emptySent: ['No has enviado ningún libro', 'Desde la ficha de un libro puedes enviárselo a tus amigos.'],
  read: 'Leer en la sala',
  downloadEpub: 'Descargar EPUB',
  downloadPdf: 'Descargar PDF',
  preparing: 'Preparando…',
  noDownload: 'Su autor no ha permitido descargarlo. Puedes leerlo aquí cuando quieras.',
  reactTitle: 'Reaccionar',
  reply: 'Responder en privado',
  replyPlaceholder: 'Unas palabras para el autor…',
  hide: 'Quitar de mi vista',
  by: (name) => `de ${name}`,
  chapters: (n) => `${n} ${n === 1 ? 'capítulo' : 'capítulos'}`,
}


/* ------------------------------------------------------------------ */
/* Revisar un escrito (E7): todo en este dispositivo                    */
/* Nunca decir que el sistema «entiende» el texto ni hablar de IA.      */
/* ------------------------------------------------------------------ */
export const proof = {
  open: 'Revisar',
  openLabel: 'Revisar ortografía, puntuación y estilo',
  title: 'Revisión',
  close: 'Cerrar la revisión',
  local: 'Se revisa en este dispositivo con reglas y un diccionario. El texto no sale de la app.',
  tabs: { verse: 'Verso', errors: 'Errores', style: 'Sugerencias' },
  alsoStyle: 'Sugerencias de estilo',
  loadingDictionary: 'Preparando el diccionario…',
  dictionaryFailed: 'No se pudo cargar el diccionario: solo se aplican las reglas.',
  updating: 'Revisando lo nuevo…',
  noErrors: 'No hay errores a la vista.',
  noStyle: 'Ninguna sugerencia de estilo.',
  method: (m, category) => `${m}: ${category}`,
  show: (t) => `Ver «${t}» en el texto`,
  replaceWith: (a, b) => `Cambiar «${a}» por «${b}»`,
  space: 'un espacio',
  insert: (s) => `Añadir «${s}»`,
  suggest: 'Ver sugerencias',
  ignore: 'Ignorar',
  dontSuggest: 'No volver a sugerir',
  addWord: 'Añadir a mi diccionario',
  applied: (a, b) => `Cambiado «${a}» por «${b}».`,
  ignored: (a) => `«${a}» no se volverá a señalar en este escrito.`,
  remembered: (a) => `«${a}» está ahora en tu diccionario.`,
  changedHere: 'El texto cambió ahí desde la revisión: no se ha tocado nada. Se revisa de nuevo en un momento.',
  footer: 'Nada se cambia sin que pulses una opción. Cada aviso dice cómo se encontró.',
}

/* ------------------------------------------------------------------ */
/* Etapa D · versiones de un escrito y panel de consulta                */
/* ------------------------------------------------------------------ */
export const versions = {
  open: 'Versiones',
  title: 'Versiones de este escrito',
  intro: 'Guarda una versión antes de reescribir. Volver a ella es una edición normal: nada se borra, y lo que tienes ahora se guarda también.',
  save: 'Guardar versión', label: 'Nombre (opcional)', auto: 'Automática', unnamed: 'Sin nombre',
  none: 'Todavía no hay versiones.', compare: 'Comparar', back: 'Volver a la lista', restore: 'Restaurar esta versión', remove: 'Borrar versión',
  legend: 'Tachado: estaba en la versión y ya no. Resaltado: nuevo desde entonces.', same: 'El texto es igual al de ahora.',
  saved: 'Versión guardada.', restored: 'Versión restaurada. Lo que tenías quedó guardado como versión.', failed: 'No se pudo completar. Prueba de nuevo.',
  facts: (d, w) => `${d} · ${w.toLocaleString('es-ES')} palabras`, close: 'Cerrar', needText: 'Escribe algo primero.',
}

export const reference = {
  open: 'Consultar al lado', title: 'Consulta', close: 'Cerrar la consulta', pick: 'Qué ver', chapters: 'Capítulos de este libro', notes: 'Tus notas',
  newNote: 'Nueva nota', noteTitle: 'Nota', empty: 'Elige un capítulo o una nota para tenerlo a la vista mientras escribes.', readonly: 'Solo lectura', edit: 'Abrir para escribir',
  failed: 'No se pudo abrir. Prueba de nuevo.',
  ownNotes: 'Notas de este capítulo', ownGoal: (n) => `Meta: ${n.toLocaleString('es-ES')} palabras`, editOwn: 'Editarlas en el índice del libro',
}


export const find = {
  open: 'Buscar y reemplazar', openShort: 'Buscar', close: 'Cerrar la búsqueda',
  query: 'Buscar', replaceWith: 'Reemplazar por', placeholderQuery: 'Palabra o frase', placeholderReplace: 'Nuevo texto',
  matchCase: 'Distinguir mayúsculas', accents: 'Distinguir tildes', wholeWord: 'Solo palabras completas',
  prev: 'Anterior', next: 'Siguiente', replace: 'Reemplazar', replaceAll: 'Reemplazar todo',
  scopeChapter: 'Este capítulo', scopeBook: 'Todo el libro',
  count: (i, n) => (n ? `${i} de ${n}` : 'Sin resultados'),
  replacedAll: (n) => (n === 1 ? 'Se reemplazó 1 vez. Hay una versión guardada de antes.' : `Se reemplazó ${n} veces. Hay una versión guardada de antes.`),
  bookCount: (n, c) => (n ? `${n} ${n === 1 ? 'resultado' : 'resultados'} en ${c} ${c === 1 ? 'capítulo' : 'capítulos'}` : 'Sin resultados en el libro'),
  bookReplaced: (n, c) => `Se reemplazó ${n} ${n === 1 ? 'vez' : 'veces'} en ${c} ${c === 1 ? 'capítulo' : 'capítulos'}. Cada capítulo cambiado tiene una versión guardada de antes.`,
  bookConfirm: (n, c) => `¿Reemplazar ${n} ${n === 1 ? 'vez' : 'veces'} en ${c} ${c === 1 ? 'capítulo' : 'capítulos'}? Antes se guarda una versión de cada capítulo que cambie.`,
  guestSkipped: 'Los capítulos invitados de otros libros también cambian: son el mismo texto.',
  searching: 'Buscando…', failed: 'No se pudo buscar. Prueba de nuevo.', open_chapter: 'Ir',
}

export const rich = {
  toggle: 'Hoja con formato', toggleHint: 'Negrita, títulos, listas, tipografías y color en este escrito. La máquina de escribir sigue disponible.',
  tools: 'Fijar las herramientas de formato', toolbar: 'Formato del texto',
  offTitle: '¿Volver a la máquina de escribir?', offMessage: 'El texto se queda igual; se quita el formato. Antes se guarda una versión con el formato, por si quieres recuperarlo.', offConfirm: 'Quitar el formato',
  exportNote: 'El formato sale en el PDF, el DOCX y el EPUB del libro. La descarga de un escrito suelto va sin él.',
  bold: 'Negrita (Ctrl+B)', italic: 'Cursiva (Ctrl+I)', underline: 'Subrayado (Ctrl+U)', strike: 'Tachado', h2: 'Título', h3: 'Subtítulo', quote: 'Cita', bullets: 'Lista', numbers: 'Lista numerada', box: 'Recuadro', scene: 'Separador de escena',
  align: { left: 'Alinear a la izquierda', center: 'Centrar', right: 'Alinear a la derecha', justify: 'Justificar' }, indent: 'Sangría de primera línea', spaced: 'Espacio después del párrafo',
  font: 'Tipografía', sheetFont: 'La de la hoja', size: 'Tamaño de letra', sizeShort: 'Tam.', color: 'Color', colors: ['Tinta', 'Rojo', 'Azul', 'Verde', 'Ciruela', 'Sepia'], otherColor: 'Otro color', clear: 'Quitar formato',
}

export const rhymes = {
  title: (w) => (w ? `Rimas de «${w}»` : 'Rimas'),
  hint: 'De la última palabra del verso donde está el cursor.',
  consonant: 'Consonantes', consonantHint: 'Suenan igual desde la vocal acentuada.',
  assonant: 'Asonantes', assonantHint: 'Solo coinciden las vocales.',
  method: 'regla: rima · palabras del diccionario',
  empty: 'Escribe un verso y pon el cursor en él.', none: 'No encontramos rimas para esta palabra.', loading: 'Buscando rimas…', failed: 'No se pudieron buscar las rimas.',
  copy: (w) => `Copiar «${w}»`, copied: (w) => `«${w}» copiada: pégala donde quieras.`, more: 'Ver más',
}

export const trash = {
  open: 'Papelera', title: 'Papelera', close: 'Cerrar',
  intro: (d) => `Los escritos eliminados se guardan ${d} días. Después se borran solos.`,
  empty: 'La papelera está vacía.', loading: 'Mirando la papelera…', failed: 'No se pudo completar. Prueba de nuevo.',
  left: (n) => (n <= 1 ? 'Se borra hoy o mañana' : `Quedan ${n} días`),
  restore: 'Recuperar', restored: (t) => `«${t}» ha vuelto a tu estudio.`,
  erase: 'Borrar del todo', eraseTitle: '¿Borrar del todo?', eraseMessage: (t) => `«${t}» y sus versiones se borran para siempre. No se puede deshacer.`,
  emptyAll: 'Vaciar la papelera', emptyTitle: '¿Vaciar la papelera?', emptyMessage: (n) => `${n === 1 ? '1 escrito y sus versiones se borran' : `${n} escritos y sus versiones se borran`} para siempre. No se puede deshacer.`,
  untitled: 'Sin título',
}

export const elsewhere = {
  changed: 'Este escrito cambió en otro dispositivo o pestaña.',
  load: 'Traer los cambios', later: 'Seguir con lo mío',
  trashed: 'Este escrito se movió a la papelera desde otro dispositivo.', back: 'Recuperarlo',
}

export const synonyms = {
  title: (w) => (w ? `Sinónimos de «${w}»` : 'Sinónimos'),
  method: 'diccionario: sinónimos',
  select: 'Selecciona una palabra del poema para ver sus sinónimos.',
  hint: 'Al pulsar uno, reemplaza lo seleccionado. Cada grupo es un sentido distinto.',
  singular: (e) => `Son sinónimos de «${e}», en singular: ajusta el plural al elegir.`,
  none: 'El diccionario no tiene sinónimos para esto.', loading: 'Buscando sinónimos…', failed: 'No se pudieron buscar los sinónimos.',
  replace: (a, b) => `Reemplazar «${a}» por «${b}»`,
  credit: 'OpenThesaurus en español · licencia LGPL 2.1',
}

/* ------------------------------------------------------------------ */
/* P3 · pestaña «Verso»: medida, rima y forma del poema                 */
/* ------------------------------------------------------------------ */
export const verse = {
  summary: (n, name) => (n ? `${n} versos · dominan los ${name}s` : 'Aún no hay versos'),
  form: (f, pct) => `Forma probable: ${f} (${pct} %)`,
  freeVerse: (pct) => `Verso libre (${pct} %)`,
  formNote: 'Una estimación por reglas: la forma la decides tú.',
  scheme: 'Rima por estrofa',
  schemeNote: 'Mayúsculas: arte mayor. Minúsculas: arte menor. Guion: verso suelto.',
  accents: 'Acentos',
  detail: 'Verso a verso',
  syllables: (n) => `${n} ${n === 1 ? 'sílaba' : 'sílabas'}`,
  range: (a, b) => (a === b ? '' : `entre ${a} y ${b}`),
  fitted: (n) => `${n} con el metro dominante`,
  method: (m) => (m === 'heuristica' ? 'heurística' : m),
  ending: { aguda: 'final agudo +1', llana: 'final llano', 'esdrújula': 'final esdrújulo −1', sobresdrújula: 'final sobresdrújulo −2' },
  hemistichs: (a, b) => `hemistiquios ${a}+${b}`,
  alt: (r) => `${r.count}: ${r.how}`,
  margin: 'Cómputo al margen',
  marginKey: 'Ctrl+Mayús+M',
  marginOn: 'Mostrar el cómputo al margen',
  marginOff: 'Ocultar el cómputo al margen',
  sinalefa: 'El signo ‿ une dos sílabas por sinalefa.',
  busy: 'Midiendo…',
  local: 'Medida por reglas en este dispositivo. Nada cambia en tu texto.',
}

export const importDoc = {
  button: 'Importar documento',
  title: 'Importar documento',
  intro: 'Trae un .docx, .pdf o .epub como capítulos de un libro. Tu texto llega tal cual; nada se guarda hasta que pulses «Importar».',
  choose: 'Elegir archivo',
  another: 'Elegir otro',
  into: 'Dónde va',
  newBook: 'Un libro nuevo',
  name: 'Nombre del libro',
  split: 'Cómo dividirlo',
  modes: { titulos: 'Por títulos', paginas: 'Por saltos de página', uno: 'Todo en un capítulo' },
  lines: 'Líneas del PDF',
  prose: 'Prosa: unir en párrafos',
  verses: 'Verso: respetar cada línea',
  confirm: 'Importar',
  words: (n) => `${n} ${n === 1 ? 'palabra' : 'palabras'}`,
  total: (chapters, words) => `${chapters} ${chapters === 1 ? 'capítulo' : 'capítulos'} · ${words} palabras`,
  done: (n, book) => `${n === 1 ? 'Un capítulo importado' : `${n} capítulos importados`} en «${book}».`,
}
