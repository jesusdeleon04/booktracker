# Booktracker

Tu vida como lector en un solo lugar: biblioteca personal, descubrimiento de libros con recomendaciones explicadas y estadísticas de lectura. No es un lector de ebooks: es un cuaderno de lectura visual y editorial.

## Puesta en marcha

Requisitos: **Node 18+** y **Python 3.10+** (probado con Node 24 y Python 3.11).

```bash
npm run setup      # instala dependencias del frontend, de la raíz y de Python
npm run dev        # API en :5000 + interfaz en http://localhost:5173
```

Abre **http://localhost:5173**. La primera vez verás el onboarding.

Otros comandos:

```bash
npm start          # compila el frontend y lo sirve desde Flask en http://127.0.0.1:5000 (un solo proceso)
npm test           # tests del backend (no necesitan red)
```

### Configuración opcional (`backend/.env`)

Copia `backend/.env.example` a `backend/.env`. Todo funciona sin configurar nada.

| Variable | Para qué |
| --- | --- |
| `GOOGLE_BOOKS_API_KEY` | Clave gratuita de Google Books. Sin ella, la cuota anónima de Google suele estar agotada y la app usa Open Library (que funciona perfectamente, pero tiene menos sinopsis en español). La clave solo la usa el backend; nunca llega al navegador. |
| `BOOKTRACKER_CONTACT` | Email o URL que se añade al User-Agent hacia Open Library y Wikimedia (Wikisource, Wikidata, Wikipedia). **Muy recomendable para la poesía**: Wikimedia limita a unas 10 consultas por minuto a los clientes sin contacto y a unas 200 a los identificados. |
| `BOOKTRACKER_DATA_DIR` | Carpeta de la base de datos y la caché (por defecto `backend/data`). |

## Qué incluye

- **Onboarding tipo TikTok**: mosaico de portadas reales, selección visual de 18 géneros, preguntas «esto o aquello», un mazo de libros reales para deslizar (me atrae / paso / ya lo leí), autores y libros favoritos con búsqueda en vivo y la revelación de un **perfil literario** con arquetipo, géneros, temas y propósitos.
- **Biblioteca**: Leídos, Leyendo, Quiero leer y listas personalizadas (se crean tres de ejemplo). Vista de portadas o de lista, filtros por género y autor, orden por fecha, valoración, título, autor o año.
- **Ficha del libro**: portada, título, autores, sinopsis, géneros, temas, editorial, fecha, páginas, ISBN, idioma, estado, calificación por medias estrellas, fechas de inicio y fin, progreso por página, reseña y notas (se guardan solas), listas, edición manual, «Completar datos» desde las fuentes, eliminar con opción de deshacer y libros similares.
- **Añadir libros sin teclear datos**: `Ctrl K`, `/` o el botón «Añadir libro». Escribe título, autor o ISBN y elige un resultado; se importan portada, sinopsis, editorial, fecha, páginas, ISBN y categorías. La app detecta duplicados (por id, ISBN o título y autor normalizados, aunque cambie la traducción del título). Si un libro no existe en ningún catálogo, puedes añadirlo a mano.
- **Descubrir**: estanterías «Pensando en ti», «Porque te gustó…», «Si te interesa [autor]», «Un paso al lado», «Clásicos que quizá te hablen» y «Lejos de lo habitual». Cada libro trae portada, autor, sinopsis y **por qué podría gustarte**. Además: exploración por estado de ánimo, género y tema, un **modo inmersivo** a pantalla completa y «No me interesa» para afinar.
- **Estadísticas**: libros y páginas por año, progreso del reto anual, leídos, en curso y pendientes, valoración media, la evolución mensual dibujada como una estantería, la evolución anual, los géneros y autores más leídos, la distribución de calificaciones y los récords del año.
- **Writer's Studio**: tu estudio de escritura con editor de máquina de escribir; se describe más abajo.
- **Biblioteca de poesía**: antología digital con poemas de fuentes reales, lector editorial, colección personal en Supabase y PDF; se describe más abajo.
- **Sala de lectura**: sube tus EPUB y PDF y léelos en una sala de biblioteca con ediciones, subrayados con nota y posición recordada; se describe más abajo.
- **Perfil**: arquetipo, afinidades, preferencias editables, géneros y autores favoritos, reto anual, tema **Noche** (oscuro) o **Papel** (claro), exportar e importar en JSON, repetir el onboarding y borrar los datos.
- Diseño responsive con barra de navegación inferior en móvil, transiciones entre pantallas, estados vacíos y notificaciones con «Deshacer».

## Writer's Studio (Estudio de escritura)

Una sección propia, en `/estudio`, para escribir tus textos: poemas, relatos, cartas, diario e ideas.

- **Biblioteca de escritos**: cada texto aparece como una pieza editorial con su portada, título, categoría, fechas de creación y de modificación, y descripción. Puedes buscar por título, filtrar por categoría y ordenar por última modificación, por fecha de creación (recientes o antiguos), por título o en un **orden personal** arrastrando las portadas. Un bloque «Continúa donde lo dejaste» muestra las últimas líneas que escribiste.
- **Editor de máquina de escribir**: una hoja crema que sale del rodillo, en letra mecanografiada (Courier Prime), con el cursor en tinta roja y una línea guía suave. Opcionalmente, la línea activa se mantiene a la altura de los ojos y suena la máquina (teclas, espacio, retorno de carro y campanilla), con sonido sintetizado que viene **desactivado** por defecto. Tiene contador de palabras, de caracteres y tiempo de lectura, y un **modo enfoque** a pantalla completa que oculta la interfaz (`Ctrl+Mayús+F`; `Esc` para salir). También ofrece tres tamaños de letra y descarga en `.txt`.
- **Guardado sin pérdidas**: cada cambio se copia al instante en el navegador y se guarda en el servidor poco después de dejar de escribir (`Ctrl+S` lo fuerza), con un indicador de estado. Si cierras la pestaña o te quedas sin conexión, al volver se recupera lo que no llegó a guardarse y se sincroniza. El cursor vuelve exactamente donde lo dejaste. Si el mismo escrito cambia en otra pestaña, se te pregunta qué versión conservar en lugar de sobrescribir. Crear un escrito es idempotente, de modo que un borrador nunca se duplica.
- **Categorías**: diez iniciales (Poesía, Pensamientos, Reflexiones, Relatos, Cuentos, Ensayos, Cartas, Diario, Ideas, Otros) que puedes crear, renombrar, recolorear y eliminar. Al eliminar una, eliges adónde se mudan sus escritos.
- **Portadas**: subes una imagen desde el dispositivo (en el móvil, desde la galería; las fotos grandes se reducen en el navegador), reutilizas una de tu biblioteca de imágenes del estudio o dejas el escrito sin imagen. En ese caso su portada es la primera página mecanografiada, con su título y sus primeras líneas.
- **Imágenes y audios en los escritos**: el botón «Insertar» de la barra del editor pega una imagen (con pie opcional) o un audio (con título opcional) en la línea del cursor. Siguen siendo texto: cada medio es una línea propia `[[imagen:<token>|Pie]]` o `[[audio:<token>|Título]]` (el `token` son 32 hex; pie y título son opcionales y no llevan `]`). El `<textarea>` sigue siendo el único editor: sobre esa línea y las líneas en blanco que se reservan debajo se dibuja la fotografía con esquinas de papel o la cinta con gramófono (`MediaBlocks.jsx`), y el cursor nunca se queda dentro del marcador. El mismo analizador vive en `frontend/src/lib/studioBlocks.js` y `backend/services/studio_blocks.py` y produce los bloques `{type: 'text'|'image'|'audio'}` que ya lee `StudioBookAdapter`. Los escritos antiguos son válidos tal cual; palabras, caracteres, extractos y tiempo de lectura cuentan solo el texto.
  - **Audio**: MP3, M4A, OGG o WebM, hasta 15 MB (`STUDIO_AUDIO_MAX_MB`) y 10 minutos; el formato se comprueba por los bytes del archivo, no por la extensión. También se puede grabar con el micrófono (solo tras pulsar «Permitir micrófono»; MediaRecorder elige webm/opus en Chrome y Firefox, mp4 en Safari; se corta a los 10 min). Nunca se guarda en la base de datos: en local en `backend/data/uploads/studio/audio/<usuario>/<sha>.<ext>`; hospedado en el bucket privado `studio-audio` de Supabase, con carpeta por usuario y el JWT del propio lector (sin `service_role`). Se reproduce con la sesión (el navegador lo descarga con su cabecera y lo reproduce como blob); el audio de otra cuenta responde 404. Subir el mismo archivo dos veces no lo duplica.
  - **Biblioteca y borrados**: los medios no se borran solos al borrar un escrito (el «Deshacer» los necesita); se quitan desde la biblioteca, que avisa (409) si un escrito aún los usa.
  - **Publicaciones y cartas**: por ahora congelan solo el texto (los marcadores se quitan en el servidor) y los diálogos lo avisan. Los medios viajarán con los libros.
  - **`.txt` y PDF**: el `.txt` escribe `[Imagen: pie]` / `[Audio: título]`; el PDF incrusta las imágenes (con su pie) y deja el audio como línea `[Audio: título]`.
  - **Copia de seguridad**: la exportación del perfil incluye las imágenes y los audios (casilla «Incluir imágenes y audios», con el peso estimado desde `/api/studio/media-size`); al importar se remapean los tokens dentro de los escritos. El límite de importación es de 32 MB: una copia mayor se guarda como archivo y la importación responde con un aviso claro.
  - **Migración**: `supabase/migrations/20261207120000_studio_audio.sql` (tabla `studio_audios` con RLS y sin políticas, y bucket `studio-audio`). Está escrita pero **no aplicada** en producción hasta que se pida.
- **Categorías como libros**: al elegir una categoría en el Estudio aparece «Abrir como libro» (`/estudio/libro/:categoryId`). La **ficha** (tabla `studio_books`, una por categoría; sin ficha rigen los valores por defecto) guarda título (por defecto, el nombre de la categoría), subtítulo, autor (tu nombre visible), dedicatoria, epígrafe, prólogo, portada (de la biblioteca de imágenes o una portada mecanografiada automática), la **edición** (Antigua, Clásica, Moderna, Mecanografiada, Hora azul) y los capítulos: cada escrito de la categoría es uno, en el orden personal del estudio, que se puede reordenar arrastrando y excluir. Los escritos nuevos de la categoría entran al final. Una vista previa en vivo usa el mismo `StudioBookAdapter` que la sala; «Leer en la Sala de lectura» abre `/leer/estudio/:categoryId` en el `<ReadingRoom>` único, con portada, dedicatoria, epígrafe, índice automático, prólogo y numeración según la edición (romana en la Antigua). Las imágenes se ven y los audios suenan (con la sesión) dentro del libro. Borrar la categoría borra su ficha, nunca los escritos.
  - **Descargas**: el **PDF** lo genera el navegador (`lib/bookPdf.js`, con las fuentes y el papel de la edición, portada, portadilla, índice con páginas y un capítulo por página). El **EPUB 3** lo genera el servidor bajo demanda (`services/epub_builder.py`, solo biblioteca estándar): portada, portadilla, dedicatoria, epígrafe, índice (`nav.xhtml` + `toc.ncx`), prólogo, una página por capítulo, imágenes incrustadas, audios con `<audio>` y un enlace de respaldo al archivo empaquetado, el CSS de la edición (`services/epub_css.py`, port de `toEpubCss.js`) y solo las fuentes con licencia libre de esa edición (OFL, en `backend/assets/fonts/`). Las ediciones viven en `reading/editions/index.js`; `node frontend/scripts/export-editions.mjs` regenera `backend/assets/editions.json` para el servidor (un test comprueba que esté al día).
  - **Caché**: el EPUB se guarda en `backend/data/cache/books/<usuario>/<categoría>/<hash>.epub` hasta que el libro cambia (el hash incluye la ficha, los textos y los medios); nunca en la base de datos. Límite de 60 MB de medios por libro.
  - **Copia de seguridad**: la exportación JSON incluye `books`; al importar se remapean categorías, escritos y portadas.
  - **Validación**: los EPUB de las cinco ediciones pasan **epubcheck 4.2.6** sin errores ni advertencias.
  - **Migración**: `supabase/migrations/20261208120000_studio_books.sql` (tabla `studio_books`, RLS activada y sin políticas). Escrita, **no aplicada** en producción hasta que se pida.
- **Datos**: los textos se guardan en la misma base SQLite (`studio_writings`, `studio_categories` y `studio_images`) y las imágenes en `backend/data/uploads/studio/`. La exportación JSON del perfil incluye los escritos y las categorías. «Borrar todos mis datos» no toca el estudio.

## Biblioteca de poesía y antología digital

Una sección propia, en `/poesia`, con la personalidad del jardín a la hora azul (cielo azul, guirnaldas de luces y papel bajo la luna) dentro de la misma identidad.

- **Explorar**: poema del día (el mismo para todos ese día, libre en todas las jurisdicciones), autores destacados con retrato, temas, épocas, movimientos (Siglo de Oro, Romanticismo, Simbolismo, Modernismo, Generación del 27, Vanguardias…), poesía clásica, latinoamericana, universal y contemporánea, y descubrimientos al azar.
- **Búsqueda** por autor, título, fragmento de verso, tema, movimiento, época o idioma. La app interpreta la consulta («poemas de amor», «romanticismo», «poesía del siglo XIX en francés», «Neruda») y consulta cada fuente por separado.
- **Lector editorial**: respeta versos, estrofas, sangrías y puntuación originales. Ajustes de tamaño, papel (crema, marfil, sepia, pergamino, hora azul), tipografía, ancho del texto y alineación, que se recuerdan, y **modo concentración** a pantalla completa.
- **Mi colección de poesía**: guardar con categoría (Amor, Melancolía, Existencialismo, Naturaleza, Espiritualidad, Soledad, Otros y las tuyas), favoritos, notas personales fechadas, portada opcional, fecha de guardado, búsqueda y orden. Separada por completo del Writer's Studio.
- **PDF**: edición A5 en tres estilos (Clásico, Moderno, Mecanografiado) con tipografías libres incrustadas, colofón con la fuente, la atribución y el estado de derechos. Solo para textos libres.
- **Relación con el estudio**: «Escribir una reflexión» (crea un escrito con el poema citado si es libre, o solo la referencia si no) y «Crear un escrito inspirado»; el escrito enlaza al poema. En el editor, el botón de la luna abre la **Antología** para consultar tus poemas guardados mientras escribes.

### Fuentes

| Fuente | Qué aporta |
| --- | --- |
| [Wikisource](https://wikisource.org) (es, en, fr, de, pt, it, ca, la) | Textos de dominio público o con licencia libre, con su maquetación original. |
| [Project Gutenberg](https://www.gutenberg.org) | 1.754 poemarios (28 en español, 82 en portugués, 58 en italiano, 152 en francés, 96 en alemán, 7 en catalán y gallego, 1.331 en inglés), separados poema a poema. Los textos se traen del espejo oficial `gutenberg.pglaf.org` al abrir cada libro. |
| [PoetryDB](https://poetrydb.org) | Poesía clásica en inglés (textos del Proyecto Gutenberg). |
| [Wikidata](https://www.wikidata.org) | Autores: fechas de nacimiento y muerte, retratos (Wikimedia Commons), movimientos, obras y referencias bibliográficas. |
| [Wikipedia](https://es.wikipedia.org) | Biografías breves de los autores. |
| [Biblioteca Virtual Cervantes](https://www.cervantesvirtual.com) | Solo un enlace a la página del autor. No se consulta: bloquea el acceso automatizado y no declara una licencia abierta. |

### Poemarios, índice y formas

- **Poemarios** (`/poesia/libros`): índice de cada libro y poema anterior y siguiente. La división en poemas es automática y puede fallar.
- **Catálogo de Gutenberg**: viene con la app y solo incluye libros **utilizables desde Colombia** (vida + 80). Ante la duda, fuera. Se regenera con `python backend/scripts/build_gutenberg_catalog.py` (instrucciones dentro). No se usa Gutendex: no respondía y su autor pide alojarlo uno mismo.
- **Índice local** (`poetry_index.db` en la carpeta de datos): lo que ya se ha abierto se busca sin red, con filtros de forma, época, país e idioma, y un poema repetido entre fuentes aparece una vez. Solo guarda texto libre en todas las jurisdicciones. En Render se pierde al reiniciar (disco efímero); no se escribe en Supabase.
- **Forma** (soneto, romance, haiku, verso libre): una **estimación** por número de versos y métrica.
- **Colecciones**: Poesía colombiana, Sonetos del Siglo de Oro, Poetas del modernismo y lenguas cooficiales.
- **Pendiente de migración**: guardar un poema de Gutenberg en la nube necesita `supabase/migrations/20261205180000_poetry_gutenberg_source.sql`.

Las listas editoriales (destacados, secciones, movimientos) solo guardan identificadores de Wikidata verificados (`backend/services/poetry/curated.py`); fechas, retratos y derechos se consultan siempre en vivo y se guardan en caché.

### Derechos de autor

En las fuentes añadidas en la segunda fase (Gutenberg y Wikisource en pt, it, ca y la), un texto solo se muestra si es libre para quien lee **y además en Colombia**; en esas Wikisource tiene que constar también que el autor escribía en ese idioma.

`backend/services/poetry/rights.py` decide, para la jurisdicción elegida (Internacional prudente, España, México, Colombia, Argentina, Chile, Perú, Uruguay, Venezuela, UE o EE. UU.), si un texto es **dominio público**, **licencia abierta**, **protegido** o **sin verificar**. Comprueba la muerte del autor y, si es una traducción, también la del traductor. No da nada por libre solo porque esté en internet. La API **nunca envía el texto** de una obra protegida o dudosa: muestra la referencia, la explicación y el enlace a la fuente, y no permite el PDF ni copiar el poema. En la nube solo se guarda el texto de poemas libres en todas las jurisdicciones; del resto, solo la referencia.

### Datos en Supabase

Migración en `supabase/migrations/20261120120000_poetry_library.sql`.

- **Catálogo compartido, sin duplicados**: `poetry_authors` y `poetry_poems` (único por fuente e id). Los usuarios autenticados pueden leerlo y añadir filas, pero no modificarlas.
- **Datos privados**: `poetry_categories`, `poetry_collection` (favorito, categoría, portada) y `poetry_notes`. Cada usuario solo ve y edita lo suyo (RLS).
- **Portadas**: bucket privado `poetry-covers`, con una carpeta por usuario y URLs firmadas.
- **Funciones RPC**: `poetry_save_poem` y `poetry_ensure_default_categories`. Usan `security invoker`, así que respetan RLS.

Sin sesión, la colección funciona en **modo invitado** (en este navegador). Al iniciar sesión puedes pasarla a tu cuenta.

## La Sala de lectura (libros subidos)

Un único lector, `<ReadingRoom>` (`frontend/src/reading/`), para los EPUB y PDF que subes. Más adelante servirá también categorías del Estudio leídas como libro y libros enviados por amigos. Ruta: `/leer/libro/:id`, cargada bajo demanda. Se abre desde la ficha («Leer» / «Seguir leyendo») o desde la pestaña **Cargados** de la biblioteca.

### Cómo está hecha

- **La sala** (`ReadingRoom.jsx`) es dueña de la escena (estantes, mesa, lámpara, polvo; sin polvo ni animaciones con «reducir movimiento»), la barra, los ajustes, el índice, el progreso, los marcapáginas, los subrayados con nota, la búsqueda, el modo foco, los atajos y los gestos táctiles. No sabe qué formato lee.
- **Adaptadores** (`reading/adapters/`): `EpubAdapter` (foliate-js), `PdfAdapter` (pdf.js), `StudioBookAdapter` (contrato y versión sencilla; sin ruta todavía). Cumplen el contrato de `contract.js` y declaran `capabilities`; la sala oculta lo que un adaptador no puede hacer (p. ej. un PDF no reajusta el texto).
- **Ediciones** (`reading/editions/`): Antigua, Clásica, Moderna, Mecanografiada y Hora azul, definidas como datos. `editionToCss` las convierte en CSS plano (sin variables) para usarlas dentro del EPUB o en la hoja de un EPUB generado.
- **Permisos**: la sala nunca decide. Recibe el archivo de la ruta del servidor, que comprueba el dueño (a otra cuenta responde 404). No hay URLs permanentes.
- **Tema**: respeta Noche y Papel; con Papel la escena es luz de ventana, sin lámpara.

### Cómo añadir un adaptador

1. Crea `reading/adapters/MiAdaptador.js` con los métodos de `REQUIRED_METHODS` (`open`, `render`, `goTo`, `next`, `prev`, `position`, `search`, `applySettings`, `setHighlights`, `on`, `destroy`) y una propiedad `capabilities`. El comentario de `contract.js` documenta cada firma y los eventos (`relocate`, `select`, `highlight`, `input`, `error`).
2. El `locator` es opaco para la sala: devuelve el que quieras (CFI, página…) y acéptalo en `goTo`.
3. Elígelo en `pages/ReadPage.jsx` (importación dinámica según el formato) y pásalo a `<ReadingRoom adapter loadSource …>`.
4. Prueba el contrato con `reading/__tests__/fakeAdapter.js` como modelo.

### Cómo añadir una edición

Añade un objeto a `EDITIONS` en `reading/editions/index.js` (`paper`, `type`, `binding`, `dropcap`, `ornament`, `separator`, `numbering`). Aparece sola en los ajustes y se traduce a CSS con `editionToCss`. Si usa una fuente nueva, impórtala en `reading/adapters/fonts.js` para que llegue al marco del libro.

### Subida y almacenamiento

- Formatos: **EPUB y PDF** (probados). MOBI/AZW3/FB2 se aceptan en el servidor y foliate los lee, pero están **sin probar**.
- Límite: **50 MB** por archivo (`MAX_UPLOAD_MB`; en Cloud Run, 30). El navegador lo lee de `/api/config` y avisa antes de enviar. Se valida por contenido (no por extensión ni MIME): firma `%PDF-`, ZIP con `container.xml`, límites de entradas y de descompresión.
- Metadatos automáticos (EPUB: OPF; PDF: información y portada de la página 1), duplicados por SHA-256 y asociación al libro de la biblioteca si ya existe. Un libro tiene un solo archivo.
- Local: `backend/data/uploads/books/<usuario>/`. Multiusuario: bucket privado `book-files` de Supabase con tu propio token (sin `service_role`); el servidor valida primero y sirve las lecturas con soporte de `Range`.
- Los archivos no van en la exportación JSON ni se comparten por la Tertulia.
- Seguridad del contenido: los scripts del libro no se ejecutan (marcado saneado + CSP en cada sección); pdf.js se abre sin `eval` ni scripting.
- Posición, subrayados y notas se guardan en el servidor; los marcapáginas, por ahora, solo en el navegador.

### Pendientes

- Aplicar `supabase/migrations/20261206120000_book_files.sql` (no aplicada) y probar la ruta real de Supabase Storage (solo está probada con un almacén simulado).
- Marcapáginas sincronizados; exportar subrayados al Atlas (hoy solo el contrato de datos).
- `PoemView`, `WritingView` y `LetterView` no se han migrado a la sala.
- Libros del Estudio y de amigos: falta la ruta que alimente a `StudioBookAdapter`.
- MOBI/AZW3/FB2 sin probar.
- Desvíos respecto al plan aprobado: (1) el archivo se sube al servidor Flask, que valida y lo reenvía a Supabase con tu token, en lugar de subirse directo desde el navegador. Los marcos de foliate-js usan `sandbox="allow-same-origin"` (se quitó `allow-scripts` en `paginator.js` y `fixed-layout.js`, único cambio local al código vendorizado); además el saneado del marcado y una CSP en cada sección siguen activos.
- foliate-js está incluido en `frontend/vendor/foliate-js/` (commit fijado, licencia MIT); `pdf.js` y `comic-book.js` están sustituidos por stubs.

### Pruebas

`npm test` ejecuta pytest (`backend/tests/test_book_files.py`) y vitest (`frontend/src/reading/__tests__/`: contrato con un adaptador falso dentro de la sala, ediciones → CSS y saneado de contenido).

## Identidad visual

La estética nace de cuatro fotografías de referencia: un escritorio de nogal con un libro abierto, un cuaderno escrito a pluma y un café; un escritor ante su máquina de escribir, en sepia, rodeado de hojas manuscritas; una biblioteca en un ático bajo guirnaldas de luces, y un jardín a la hora azul. De ahí salen:

- **Luz de lámpara**: un foco ámbar cálido desde arriba, viñeta en los bordes y vetas de madera muy sutiles. El ámbar es el color de acción y de «Leyendo».
- **Papel y tinta**: hojas crema para el perfil y la revelación del arquetipo (con letra capital y versalitas), cuadernos con renglones y letra manuscrita para tu reseña y tus notas, y notas «pegadas con cinta» con el porqué de cada recomendación.
- **Tipografía de libro**: Cormorant Garamond y EB Garamond para títulos y textos, Courier Prime (máquina de escribir) para etiquetas y Caveat para las anotaciones manuscritas.
- **Guirnaldas de luces** colgando sobre la bienvenida, el inicio y Descubrir, y portadas en **sepia** en la bienvenida.
- **Hora azul** como color secundario («Quiero leer») y **musgo** para «Leído».

Todos los colores y fuentes están definidos como variables en `frontend/src/styles.css`.

## Arquitectura

```
backend/                     Flask + SQLAlchemy + SQLite
  app.py                     app factory; en producción sirve frontend/dist
  config.py                  configuración (.env opcional)
  models.py                  User, Book, Shelf/ShelfItem (listas), ReaderProfile, Interaction
  routes/                    library.py (libros y listas), profile.py (perfil, onboarding, feedback, export/import),
                             discover.py (catálogo, recomendaciones, exploración, salud de las fuentes),
                             studio.py (Writer's Studio), poetry.py (biblioteca de poesía, solo lectura)
  services/
    http_client.py           GET con caché en SQLite (TTL), límite de concurrencia por host y "circuit breaker"
    sources.py               clientes de Open Library y Google Books → un formato común de libro
    catalog.py               búsqueda combinada, ISBN, deduplicación, enriquecimiento (obra canónica, autores latinizados)
    taxonomy.py              géneros, temas transversales, estados de ánimo y propósitos (fuente única, servida en /api/meta)
    taste.py                 modelo de gustos del lector a partir de todas las señales
    recommender.py           planificación, obtención, puntuación, diversidad y explicación de las recomendaciones
    users.py                 current_user(): único punto a cambiar para añadir autenticación
    poetry/                  rights.py (derechos por jurisdicción), wikisource.py (búsqueda en lote y extracción de versos),
                             poetrydb.py, wikidata.py (autores, obras, Wikipedia), curated.py, catalog.py (orquestación)
  tests/                     tests offline de la lógica principal y de la API
frontend/                    React 19 + Vite + Tailwind 4 + Motion + Zustand
  src/pages/                 Home, Onboarding, Discover, Feed (inmersivo), Explore, Library, ListDetail, BookDetail, Stats, Profile,
                             studio/ (Studio, Editor), poetry/ (Poetry, PoetrySearch, PoemView, PoetAuthor, PoetList, PoetryCollection)
  src/lib/poemPdf.js         PDF editorial (pdf-lib, carga diferida)
  src/lib/poetryCloud.js     colección de poesía: Supabase (con sesión) o este navegador (invitado)
  src/components/            book/ (Cover, BookPreview, RecCard…), search/ (paleta global), layout/, ui/
  src/store/useStore.js      estado global con actualizaciones optimistas
  src/lib/                   cliente de la API, estadísticas, formato y emparejamiento con la biblioteca
```

### Fuentes de datos

Se consultan **Open Library** y **Google Books** en paralelo y se fusionan los resultados. Si una fuente falla o agota su cuota, el *circuit breaker* la desactiva unos minutos y la otra sigue respondiendo. Todas las respuestas se guardan en caché (`backend/data/api_cache.db`), así que repetir una búsqueda o volver a Descubrir es instantáneo y respetuoso con los límites de las APIs.

### Cómo recomienda

1. **Un solo perfil de lector** (`taste.py`). Libros y poemas comparten los mismos temas transversales y el mismo espacio vectorial: un poema melancólico guardado pesa en Descubrir, y una novela existencialista con 5★ pesa en las sugerencias de poesía. Parte del onboarding, la biblioteca (estado y valoración), los gestos del mazo, «No me interesa» y tu actividad.
2. **El tiempo cuenta**. Todo decae de forma exponencial y salen dos perfiles: el **gusto de fondo** (vida media de 180 días; lo valorado nunca desaparece) y el **interés del momento** (vida media de 3 días, con un extra para la última media hora). La puntuación mezcla ambos; el momento pesa como mucho un 35 % y solo si hay actividad reciente.
3. **Candidatos reales**. Cada estantería traduce su intención a consultas reales a las APIs. Nunca se inventan títulos. Los candidatos se guardan en caché; el **orden se recalcula en cada petición**, así que un gesto se nota al momento.
4. **Puntuación**. Género, tema, materias, similitud semántica, autor, preferencias y calidad, menos las señales negativas y un pequeño descuento a lo que se te enseñó varias veces y no abriste. `score_book(candidato, gustos)` sigue siendo una función pura.
5. **Variedad**. Reordenación MMR (*Maximal Marginal Relevance*) con los límites de siempre por autor y género.
6. **Exploración**. *Thompson sampling* sobre lo que abres y lo que ignoras decide el orden de las estanterías (la primera siempre es «Pensando en ti»), cuánto «Lejos de lo habitual» ves y qué géneros lejanos se consultan. Con pocos datos se mantiene el orden editorial. La semilla es lector + día + «Otras ideas», así que no salta durante la sesión.
7. **Explicación**. Cada sugerencia dice su porqué con datos reales («Comparte soledad con «Rima LIII», el poema que guardaste», «Lo has estado buscando estos días»).

En `/poesia`, **«Poemas para ti»** y **«Porque guardaste…»** salen de búsquedas reales en Wikisource (y PoetryDB si lees en inglés). Se ordenan por tema, autor y título, sin abrir cada poema, para respetar los límites de Wikimedia. El poema del día sigue siendo el mismo para todos.

### Gestos y privacidad

- El navegador envía los gestos en lotes (`POST /api/events`) cada 15 s, cada 20 eventos o al ocultar la página; si falla, reintenta en silencio. Lo que el servidor ya sabe (terminar, valorar, compartir, «Escribir una reflexión») lo anota él.
- Se guardan en `reader_events` (historial) y `reader_items` (título, autor, temas y vector de cada ítem), siempre por usuario. **No se guarda el texto de las notas ni el de los poemas.** Retención: un año y 5.000 filas.
- Perfil → **«Aprender de mi actividad»** lo apaga. Exportar, importar y «Borrar todos mis datos» incluyen el historial.
- **Entre amigos** (solo multiusuario, desactivado por defecto, en «Tu ficha»): los libros bien valorados de quienes lo activan pueden subir candidatos, sin nombres. Hacen falta 3 amigos aportando y 2 coincidiendo en el libro.
- Migración: `supabase/migrations/20261205120000_reader_signals.sql`. **Atención:** al arrancar, la app solo crea tablas y columnas que falten en bases **SQLite**. En Postgres no toca el esquema (avisa en el arranque): el esquema sale de `supabase/migrations`, y solo se sincroniza a propósito con `BOOKTRACKER_ALLOW_SCHEMA_SYNC=1`. Para comparar una base con las migraciones, solo lectura: `python backend/scripts/check_schema.py` (ver su cabecera).

### Similitud semántica

Por defecto los vectores son **léxicos**: Python puro, sin red ni modelo (temas y géneros con vocabulario es/en/fr/de, más raíces de palabras). Opcionalmente, `BOOKTRACKER_EMBEDDINGS=onnx` y `pip install -r backend/requirements-embeddings.txt` usan `multilingual-e5-small` cuantizado; se calcula en segundo plano y, si falta, se vuelve al léxico.

Medido en Windows con un hilo (orientativo):

| Proceso | RAM pico |
| --- | --- |
| App (léxico) | 69 MB |
| App con un lector intensivo (70 libros, 5.000 eventos) | 98 MB |
| FastEmbed + e5-small int8, **sin contar la app** | 535 MB, carga 1 s, 30–40 ms por texto |
| FastEmbed + MiniLM multilingüe, sin contar la app | 667 MB, carga 1,7 s, 75–100 ms por texto |

El plan gratis de Render tiene 512 MB y 0,1 CPU: **ningún modelo cabe**, así que allí debe quedarse el léxico.

### Ajustes

Todo está en `backend/services/rec_config.py`: `event_weights`, `background_half_life_days`, `moment_half_life_days`, `moment_mix_max`, `mmr_lambda`, `mmr_pool`, `bandit_min_observations`, `explore_share_min/max`, `score_weights`, `collab_min_friends`, `retention_days`…

### Evaluación

`python backend/scripts/evaluate_recs.py` compara el sistema anterior (cargado desde git) con el nuevo usando lectores sintéticos. Comprueba que los mecanismos hacen lo que dicen; no demuestra que a personas reales les guste más.

### Persistencia y autenticación

Los datos viven en `backend/data/booktracker.db` (SQLite) y persisten entre sesiones. Todas las tablas tienen `user_id` y todas las consultas pasan por `services/users.py::current_user()`. Para añadir cuentas reales (sesiones, JWT u OAuth) basta con cambiar esa función y añadir las rutas de login. La exportación e importación en JSON permite hacer copias de seguridad.

## Supabase

El frontend usa un cliente único de Supabase en `frontend/src/lib/supabase.js` (exporta `supabase`, `getSupabase()`, `supabaseConfig` y `checkSupabaseConnection()`). Hoy lo usa la **colección de poesía** (autenticación por email y contraseña, tablas con RLS y Storage). La biblioteca de libros y el estudio siguen en Flask + SQLite.

### Modo multiusuario (cuentas de Google o correo)

Por defecto la app es de un único usuario local, como siempre. Con `BOOKTRACKER_AUTH=supabase` (variables en `backend/.env.example`):

- El navegador inicia sesión con Supabase (Google o correo) y envía su token; el servidor lo valida con Supabase y crea el usuario la primera vez. Todas las rutas de datos exigen sesión y filtran por `user_id`, así que cada cuenta solo ve lo suyo.
- Los datos van a PostgreSQL de Supabase (`DATABASE_URL`, esquema en `supabase/migrations/20261121120000_app_data.sql`, con RLS activado y sin políticas: la API pública no puede leer esas tablas). Las portadas del estudio se guardan en la base de datos y se muestran con una URL impredecible.
- **Copia e importación**: «Exportar biblioteca» incluye libros, listas, perfil, escritos y portadas en un solo JSON. Al importar en una cuenta que ya tiene datos se pide confirmación antes de reemplazarlos.

- Configuración en `frontend/.env.local`, que está en `.gitignore`. La plantilla es `frontend/.env.example`. Solo admite la clave **publicable** (`sb_publishable_…`); el módulo se niega a arrancar si recibe una clave secreta.
- Servidor MCP de Supabase para Claude Code en `.mcp.json`, con alcance de proyecto y limitado a `project_ref=xoygqiwdvkpysiedeixr`. Hay que aprobarlo y autorizarlo una vez desde Claude Code (`/mcp`).

## Despliegue

Un solo contenedor (`Dockerfile`): el frontend se compila y Flask lo sirve con gunicorn (1 proceso, 8 hilos) en `$PORT`.

- **Hoy: Render** (plan gratis, desde la rama `main`): [`docs/publicar-en-render.md`](docs/publicar-en-render.md) y `render.yaml`.
- **En preparación: Google Cloud Run**, en paralelo y sin tocar Render: [`docs/migracion-cloud-run.md`](docs/migracion-cloud-run.md) (plan en 3 etapas, estado y variables). Los archivos `cloudbuild.yaml` y `.github/workflows/deploy-cloud-run.yml` existen pero están inactivos hasta la Etapa 2.
- Variables del contenedor que importan en Cloud Run: `CACHE_MAX_MB` (64 en la imagen), `MAX_UPLOAD_MB` (30 en Cloud Run, 50 por defecto), `STREAM_ABOVE_MB` (30) y `TRUST_PROXY_HOPS` (1). Detalle en `backend/.env.example`.

## La Tertulia (amigos, obsequios y cartas)

La parte social solo existe en modo multiusuario. En modo local la API responde 403 y la interfaz no la muestra. Es una comunidad privada, no una red social: no hay muro, ni seguidores, ni contadores públicos.

| Sección | Ruta | Qué es |
| --- | --- | --- |
| Correspondencia | `/tertulia` | Cartas recibidas y enviadas, con filtro de sin abrir y leídas. |
| Carta | `/tertulia/cartas/:id` | Vista inmersiva: el sobre con lacre se abre y la hoja sale. Queda fuera del marco de la app. |
| Escritos | `/tertulia/escritos` | Lo que tus amigos publican desde su Writer's Studio y tus propias publicaciones. Lectura completa en `/tertulia/escritos/:id`. |
| Obsequios | `/tertulia/obsequios` | Libros recomendados y poemas compartidos, recibidos y enviados. |
| Amigos | `/tertulia/amigos` | Solicitudes, amigos, buscador (nombre, @usuario o correo exacto) y bloqueos. |
| Avisos | `/tertulia/avisos` | Notificaciones. También se ven desde la campana de la barra superior. |
| Tu ficha | `/tertulia/ficha` | Nombre visible, @usuario, foto, presentación, libros favoritos y privacidad. |
| Ficha de lector | `/tertulia/lector/:usuario` | Lo que otra persona deja ver de sí, y las acciones de relación con ella. |

Puntos de entrada en la app:

- **Libros:** botón «Recomendar» en la ficha de un libro.
- **Poemas:** botón «Compartir» en el lector de poemas.
- **Cartas:** botón «Enviar carta» en el editor del Writer's Studio. Las cartas se escriben con el mismo editor de máquina de escribir; no hay un editor aparte.

### Tablas (`backend/social_models.py`, migración `supabase/migrations/20261121180000_tertulia.sql`)

- **`social_profiles`:** @usuario único, nombre visible, presentación, avatar y preferencias de privacidad.
  - Los datos de Google se guardan en campos aparte (`google_name`, `google_avatar_url`) y nunca pisan lo que el usuario escribió.
  - Privacidad: `discoverable`, `email_lookup` y `show_genres|authors|books|reading`, cada una con el nivel `everyone`, `friends` o `nobody`.
- **`friend_links`:** una fila por pareja.
  - Restricciones: `user_low < user_high` y la pareja es única, así que no puede haber dos relaciones contradictorias.
  - Estado `pending`, `accepted` o `declined`, más `requested_by`.
- **`user_blocks`:** bloqueos (quién bloquea a quién).
- **`shared_books`:** copia de la ficha del libro en el momento de recomendarlo, más la nota, la valoración, la reacción, la respuesta, si se guardó y la ocultación por cada parte.
- **`shared_poems`:** referencia del poema y metadatos de derechos.
  - El texto solo se guarda si el poema es libre en todas las jurisdicciones; una restricción `CHECK` lo impide en cualquier otro caso.
- **`letters`:** la carta enviada.
  - Es una copia congelada: contenido, asunto, papel, lacre y portada.
  - El trigger `letters_immutable` impide cambiar el contenido; solo se puede marcar como oculta para quien la envió.
- **`letter_recipients`:** un sobre por destinatario, con fecha de entrega, lectura y ocultación.
- **`notifications`** y **`social_lookups`** (límite de búsquedas por correo).

### Modelo de seguridad

- **Acceso a la base de datos:**
  - Todas las tablas sociales tienen RLS activado y ninguna política.
  - Se han retirado los permisos de `anon` y `authenticated`, así que la API pública de Supabase no puede leerlas ni escribirlas.
  - Solo el servidor Flask accede, conectado como propietario.
  - Se ha comprobado con la clave publicable: lectura e inserción devuelven `42501`.
- **Autorización:** cada regla se comprueba en el servidor (`backend/services/social.py`), nunca solo en el frontend:
  - Amistad aceptada para compartir o escribir.
  - Bloqueos en los dos sentidos.
  - Destinatario y remitente de cada obsequio y cada carta.
  - Visibilidad de cada campo de la ficha.
- **Correos:**
  - Nunca se muestran a otras personas; solo el propio usuario ve el suyo en su ficha.
  - La búsqueda por correo exige la dirección exacta y que la otra persona lo permita.
  - Ante cualquier fallo responde siempre el mismo 404, así que no sirve para averiguar si una cuenta existe.
  - Límite: 10 búsquedas por hora y 30 al día.
- **Límites diarios:**
  - 40 solicitudes de amistad.
  - 120 obsequios.
  - 60 cartas, con un máximo de 10 destinatarios por carta.
- **Envíos duplicados:**
  - Cada envío lleva una `clientKey` (única por remitente), así que pulsar dos veces no duplica nada.
  - Una segunda solicitud de amistad devuelve la que ya existe. Si la otra persona ya te había invitado, se acepta la suya.
- **Imágenes:**
  - Portadas de las cartas: se copian dentro de la carta y solo se sirven, con la sesión, a sus participantes.
  - Fotos de perfil personalizadas: se sirven con una URL impredecible.
  - No se usa `service_role` en ningún sitio del cliente.

### Decisiones sobre integridad

- **Quitar una amistad:**
  - Los obsequios entre esas dos personas dejan de estar disponibles para quien los recibió (404). No se borran, por si la amistad vuelve.
  - Las cartas ya entregadas siguen siendo correspondencia privada de cada uno.
  - No se puede escribir ni compartir nada nuevo.
- **Bloquear:**
  - Termina la amistad y cancela las solicitudes pendientes.
  - Esconde a cada uno de las búsquedas, fichas y avisos del otro.
  - La persona bloqueada no recibe ningún aviso.
- **Rechazar una solicitud:** quien la envió la sigue viendo como pendiente; no se le avisa del rechazo.
- **Borrar una carta u obsequio:**
  - Solo lo quita de la vista de quien lo borra.
  - La fila desaparece cuando ya nadie la conserva.
  - Nadie puede borrar la copia del otro.
- **Borrar una cuenta:** la clave foránea pone `sender_id` a NULL. La carta conserva el nombre del remitente tal como era al enviarla y el destinatario la sigue teniendo.
- **Contenido desaparecido:**
  - Si se borra el libro original, el obsequio conserva su copia.
  - Si se borra el borrador del estudio, la carta enviada sigue intacta.
- **Acceso por URL directa:** a una carta u obsequio ajeno se responde 404, sin contenido.
- **Avisos:** se consultan cada 60 segundos mientras la pestaña está visible y al volver a ella. No hay notificaciones push.

### Pruebas

- `backend/tests/test_social.py`: 14 escenarios con tres cuentas simuladas sobre SQLite temporal.
  - Privacidad y correos, solicitudes sin duplicados, reciprocidad, bloqueos y límites.
  - Obsequios y derechos de los poemas.
  - Cartas inmutables y por destinatario, accesos ajenos, quitar amistad y borrar cuenta.
- La prueba de extremo a extremo (dos navegadores, móvil y escritorio) usa un servidor aislado con tokens simulados y no toca Supabase.

## Notas

- La versión anterior del proyecto («Biblioteca Intelectual Personal», con escritorio, ideas y canvas) se conserva intacta en `old_app/bip_v2/`.
- Los datos de Open Library son colaborativos: a veces una edición tiene una portada equivocada o la sinopsis está en otro idioma (la ficha lo indica). Desde la ficha puedes editar cualquier dato o pulsar «Completar datos».

### Escritos publicados y estantería

- **Publicar en Tertulia** (editor y menú de cada escrito del estudio): vista previa, título, introducción opcional y audiencia obligatoria (**Privado** o **Amigos**; no hay audiencia pública porque la Tertulia no tiene espacio público). Nada se publica solo.
- La publicación es una **copia congelada** del escrito (texto, saltos de línea, categoría, portada). Editar el original no la cambia: el autor decide cuándo «Actualizar publicación», y los lectores ven que se actualizó. Retirar la deja privada; eliminarla no borra el escrito.
- Permisos en servidor (`services/social.py`, `can_read_publication`): autor, o amigo aceptado y sin bloqueo con audiencia «Amigos». Todo lo demás responde 404, también las portadas. Reacciones discretas (sin contadores) y respuestas privadas entre cada lector y el autor.
- **Mi estantería** (tu ficha): hasta ocho libros de tu biblioteca, con orden y visibilidad propios, independientes de tus favoritos privados. La sección «Lo que he escrito» de tu ficha se puede ocultar.
- **Compartir libro** aparece en tarjetas, filas de la biblioteca, ficha, vista previa y recomendaciones y usa el mismo envío de obsequios; también acepta libros del catálogo que aún no están en tu biblioteca.
- Migración: `supabase/migrations/20261121210000_tertulia_escritos.sql` (aditiva, con RLS sin políticas, como el resto de Tertulia).

### Libros en la Tertulia (publicar y enviar un libro del estudio)

- **Dónde**: ficha del libro (`/estudio/libro/:categoryId`) → «Publicar en la Tertulia» y «Enviar a amigos»; en la Tertulia, la pestaña **Libros** (`/tertulia/libros`: de tus amigos, los tuyos, recibidos, enviados) y la página de cada libro (`/tertulia/libros/publicado|obsequio/:id`). Se lee en el `<ReadingRoom>` único (`/leer/tertulia-libro/:id` y `/leer/obsequio-libro/:id`).
- **Copia congelada** (`services/book_copies.py`, tabla `book_copies` + `book_copy_media`): capítulos, bloques, ficha, edición, portada y los medios, con **tokens nuevos**. Editar el original nunca la cambia; el autor decide cuándo «Actualizar publicación» (una copia nueva sustituye a la vieja). Si el autor borra el original (categoría, escritos, imágenes, audios), la copia sigue intacta. Los audios de una copia se guardan en la base (límite total de 60 MB por libro): el bucket `studio-audio` es privado de su dueño y el servidor no usa `service_role`, así que la sesión de un lector no podría leer esa carpeta.
- **Publicar** (`/api/book-publications`): audiencia obligatoria **Privado** o **Amigos** (no hay pública), un libro por categoría, `clientKey` contra duplicados, límite de 10 al día. «Retirar» lo deja privado; eliminarlo no toca el estudio. Reacciones discretas (una por lector, solo las ve el autor) y respuestas privadas entre cada lector y el autor.
- **Enviar** (`/api/book-gifts`): es un **obsequio** (un sobre por destinatario, hasta 10 amigos) con una nota de dedicatoria opcional, no una carta: la carta es un texto inmutable y se mantiene aunque acabe la amistad; el libro lleva un permiso de descarga que el autor debe poder cortar, y el modelo de obsequios ya documenta justo eso. Solo amigos aceptados, bloqueos en los dos sentidos, límite de 30 al día, `clientKey` único por remitente.
- **Descarga** (PDF y EPUB): decide el autor, **apagada por defecto**, al publicar o al enviar (y se puede cambiar en lo publicado). El **EPUB** lo genera el servidor desde la copia y lo **rechaza (403)** a quien no tiene permiso; el autor siempre puede. El **PDF** lo dibuja el navegador a partir de lo que el lector ya puede leer, así que la interfaz lo oculta, pero no puede imponerse en el servidor: quien lee un texto siempre puede copiarlo.
- **Permisos** (`services/social.py`: `can_read_published_book`, `can_read_gift`): todo lo que el que pregunta no puede leer responde **404**, también la portada, cada medio y el EPUB; los medios y las portadas de una copia solo se sirven con sesión (sin URL pública).
- **Quitar una amistad o bloquear**: como en los obsequios, el libro publicado o enviado deja de estar disponible para el otro (404) pero no se borra, por si la amistad vuelve. Quien envió conserva su obsequio. **Ocultar** un obsequio solo lo quita de tu vista; la fila y su copia se borran cuando ya nadie la conserva. Al borrar la cuenta del autor, la copia de un obsequio ya enviado sigue con sus destinatarios.
- **Copia de seguridad / «Borrar mis datos»**: la exportación del estudio no incluye publicaciones ni envíos (son sociales, como `publications` y `letters`) y «Borrar mis datos» sigue sin tocar el estudio.
- **Borrar la cuenta del autor**: sus libros publicados se eliminan (con reacciones y respuestas) y también sus copias congeladas; las copias enviadas como obsequio se conservan con sus destinatarios y con el nombre del remitente. Lo hace un gancho del ORM y, en Postgres, el trigger de `supabase/migrations/20261210120000_libros_cuenta_borrada.sql` (escrita, **no aplicada**). La cuenta se borra a petición, no desde la app.
- **Texto legal**: `frontend/src/pages/Privacy.jsx` explica lo mismo a las personas usuarias: copias congeladas, qué se conserva al enviar, que la descarga la decide el autor y que el PDF no se puede impedir en el servidor, y qué borra y qué no «Borrar todos mis datos».
- **Migración**: `supabase/migrations/20261209120000_libros_tertulia.sql` (siete tablas aditivas, RLS activada y sin políticas). Escrita, **no aplicada** en producción hasta que se pida. Probada dos veces seguidas, en orden, junto con todas las anteriores, sobre una base Postgres temporal (idempotente, RLS activada y sin políticas ni permisos para `anon`/`authenticated`).
- **Pruebas**: `backend/tests/test_book_tertulia.py` (18 escenarios, incluido el borrado de la cuenta del autor: amigos, desconocidos, bloqueados, borrar el original, actualizar, descarga permitida o denegada, varios destinatarios, límites, ocultar, quitar la amistad y reacciones) y `frontend/src/lib/__tests__/tertuliaBooks.test.jsx`. Los 5 EPUB de las ediciones y uno generado desde una copia congelada se validaron con **epubcheck 4.2.6** (0 errores y 0 advertencias).
