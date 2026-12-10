# Retos de lectura (diseño, 10-12-2026)

Siguiente paso de «Libros y Descubrir» tras los planes lectores (`docs/planes-lectores.md`).
Estado: diseño + base neutral. **Pendiente de decidir por el usuario:** la sensación de juego (exploración y misterio vs progresión y coleccionismo). La base sirve a ambas.

## Principios
- La lectura queda limpia: nada de barras, luces ni avisos en `reading/` ni en la Sala de lectura. El juego vive en el tablero («Retos», dentro de Descubrir) y, más adelante, en una tarjeta sobria al cerrar la lectura.
- Sin presión: todo reto se puede pausar, retomar o reiniciar sin perder nada. No hay puntos, multiplicadores, ranking ni rachas que se rompan. (Los «escudos» sobran: una racha que no se rompe no necesita escudo.)
- Estética: sellos tipográficos y tarjetas de archivo, en los tokens que ya usa la app (`card`, `kicker`, serif). Sin emojis ni confeti.
- Los retos son datos escritos a mano (`backend/services/reading_challenges.py`). Sin IA comercial ni texto generado.
- Privacidad: nada que dependa de lo que subrayan otros lectores (se descartan «El detalle que nadie vio» y «Ruinas olvidadas»).

## Qué registra hoy el app (y por tanto qué se puede verificar)
`books`: estado, `started_at`/`finished_at` (solo fecha, sin hora), páginas, año, géneros, valoración, notas, reseña. `BookHighlight`: subrayados con nota (solo libros subidos y leídos en la Sala). `shelves`: los planes lectores son listas con el nombre del plan. `reader_events`: aperturas y tiempo de lectura (solo si «Aprender de mi actividad» está activo). `shared_books`/`book_gifts`: recomendaciones y regalos. Perfil: géneros declarados.
No registra: hora del día, país del autor, popularidad, relecturas, a quién se lee junto.

## Dos tipos de verificación
- **auto**: el servidor calcula el progreso desde esos datos; el lector solo acepta el reto. Lleva la evidencia (qué libros cuentan).
- **manual**: el lector marca con una nota opcional y, si quiere, un libro de su biblioteca. Con contador cuando el reto pide varias marcas.

## Catálogo inicial (rama · reto · verificación)
Constancia: Prólogo (terminar el primer libro) auto · Siete noches (7 días seguidos con lectura) auto si hay actividad, si no manual con 7 marcas · Fogata (terminar un libro empezado hace ≥7 días) auto · Un solo aliento (libro de ≤150 pág. empezado y terminado el mismo día) auto · Texto largo (libro de ≥500 pág.) auto · Doble o nada (en un mes, uno ligero <200 pág. y uno denso ≥400) auto · El café de la mañana (5 minutos antes del teléfono) manual.
Exploración: Tres reinos (3 géneros distintos terminados) auto · Fuera de tu zona (terminar un género que no declaraste en el perfil) auto · Clásico y actual (dos lecturas terminadas del mismo género, una anterior a 1950 y otra posterior a 2000; el app propone, el lector confirma) auto · Despejar la niebla (3 libros de un mismo plan lector) auto · A ciegas por el título manual · Voces de otra latitud manual · El hallazgo del archivo manual.
Mirada atenta: Cazador de motivos (3 marcas con nota) · El giro o la fisura · Voces y silencios · Mapa de lugares (varias marcas) · Eco entre mundos (dos libros de la biblioteca): todos manual.
Cuaderno: La frase que se queda (un subrayado con nota) auto · Forjador de citas (5 subrayados en ≥3 libros) auto · Grimorio (nota o reseña en 5 libros distintos) auto · Micro-reflexión (reseña de 1 a 5 líneas al terminar) auto · Nueva partida+ (releer y comparar) manual.
Compartir: El mensajero (recomendar o regalar un libro terminado) auto · Duelo amistoso manual · Lectura en voz alta manual.
(27 retos listados arriba, no 26 como decía el primer borrador; los dos borradores traían ~40 y varios se solapaban. Descartados: multiplicadores y «modo enfoque» que no existe, expedición/alba por falta de hora registrada, «Lectura entre líneas» porque exigiría un cuestionario escrito por texto.)

## Modelo de datos
Una tabla nueva `reader_challenges` (migración `supabase/migrations/20261219120000_reader_challenges.sql`, escrita pero **sin aplicar**): `user_id`, `challenge_key`, `state` (active|paused|done), `since` (fecha desde la que cuentan los retos auto; nulo = todo el historial), `marks` (JSON: `[{at, bookId?, note?}]`), `cycles` (veces completado, para volver a jugarlo), `started_at`, `paused_at`, `completed_at`, únicos por (usuario, reto). Mismo patrón de seguridad que `reader_events`: RLS activado, sin permisos para anon/authenticated.
El catálogo no se guarda en la base: vive en código. El progreso auto se calcula al leer, no se almacena; solo se estampa `completed_at` la primera vez que se cumple.
Campos del catálogo pensados para ambas sensaciones: `branch` (rama), `requires` (retos previos: sirve para la niebla), `kind`, `goal`.

## API
`GET /api/challenges` · `POST /api/challenges/<key>/start|pause|resume|reset|mark` · `DELETE /api/challenges/<key>/marks/<n>`.

## Pantalla
`/descubrir/retos`: cuatro bloques (En curso · Por empezar · En pausa · Sellados) agrupados por rama. Tarjeta de archivo por reto: título, una línea, progreso («2 de 3» o evidencia) y botones discretos (Aceptar, Pausar, Reiniciar, Marcar). Aceptar pregunta «contar desde hoy» o «contar mi historial». Enlace desde Descubrir. Fuera de la base: tarjeta al cerrar la lectura, árbol de ramas con rangos, niebla.

## Las dos sensaciones
- **Coleccionismo y progresión**: ramas con sellos en un archivador, rango por rama (Resistencia, Explorador, Ojo clínico, Cronista), reliquias como tarjetas de archivo. Todo ya cabe en el modelo.
- **Exploración y misterio**: tablero como mapa de rutas punteadas, retos velados hasta cumplir `requires`, pistas. Solo añade `requires` en el catálogo y otra vista.
- **Recomendación**: coleccionismo sobrio (ramas y sellos, que casa con la estética de archivo y con datos verificables) con niebla solo en la rama Exploración, que es donde el misterio tiene sentido. Se puede cambiar sin tocar datos.

## Estado (10-12-2026, base neutral construida en local)
**Hecho**
- Modelo `ReaderChallenge` (`backend/models.py`) y migración `supabase/migrations/20261219120000_reader_challenges.sql` (escrita, **sin aplicar** a Supabase). `supabase/expected_schema.json` regenerado con `dump_migration_steps.mjs` + `check_schema.py --build-expected`.
- `backend/services/reading_challenges.py`: catálogo de **27** retos (el doc decía 26; la lista suma 27) con evaluadores auto para 15 de ellos; el resto son manuales. «Siete noches» es auto solo con «Aprender de mi actividad» activo; si no, 7 marcas manuales. `since` se respeta; `completed_at` y un ciclo más se estampan solo la primera vez que se cumple.
- `backend/routes/challenges.py`: `GET /api/challenges`, `POST …/<key>/start|pause|resume|reset|mark`, `DELETE …/<key>/marks/<n>`. `start` y `reset` aceptan `{"since": "today"|"history"}` (por defecto hoy). Pausar o reiniciar nunca borra `cycles`.
- Frontend: `/descubrir/retos` (`pages/Challenges.jsx`, `components/challenges/`, `lib/challenges.js`, copy en `lib/copy.js`), enlace discreto bajo los planes en Descubrir. Nada en `frontend/src/reading/`.

**Pruebas**
- `pytest backend/tests/test_reading_challenges.py backend/tests/test_check_schema.py`: 21 pasaron. Backend completo: 598 pasaron, 6 omitidas.
- `vitest challenges`: 9 pasaron. Suite completa de vitest: 441 de 442; el fallo (`workshop.test.jsx`, un `await import` lento) pasó al repetirlo solo, 11/11.
- Pantalla probada en un servidor aparte (puerto 5176 con API en 5055 y base temporal) en escritorio y 375 px: aceptar con «desde hoy / mi historial», marca manual, sello, sin desborde horizontal.

**Límites conocidos / pendiente**
- `mensajero`: los regalos (`BookGift`) son libros del Estudio, no de la biblioteca, así que solo las recomendaciones (`SharedBook`) de un libro leído cuentan en la práctica.
- `grimorio` usa `updated_at` del libro como fecha cuando hay `since` (las notas no tienen fecha propia).
- `clasico-y-actual` propone y el lector confirma: el texto lo dice, pero no hay paso de confirmación aún.
- `requires` está vacío en todo el catálogo (lo usará la «niebla»); sin árbol de ramas ni rangos, sin tarjeta al cerrar la lectura.
- Para que exista la tabla en producción hay que aplicar la migración (decisión del usuario). En SQLite local `create_all` la crea al arrancar.
- Los servidores de desarrollo del usuario (5000/5173) no se tocaron; hay que reiniciar el de 5000 para que cargue las rutas nuevas.
