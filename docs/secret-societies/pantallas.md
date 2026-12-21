# Secret Societies — pantallas, portada interactiva y chat

Solo diseño. Estética Lectio: madera, papel, tinta, velas; pantalla completa fuera del marco. Todo texto lo escriben las personas (cero prosa de IA).

## A. La portada («La cueva») y sus botones
La imagen enviada es la pantalla 3. Cada objeto es un botón con hover (brillo cálido + etiqueta de papel con su nombre) y foco de teclado; en móvil, toque con la etiqueta visible un instante. Zonas de toque como porcentajes del cuadro para que escalen.

| Objeto de la imagen | Botón | Lleva a la pantalla |
|---|---|---|
| Mesa redonda (centro) | «El corrillo» (chat) | 4 |
| Libro abierto | Mesa de lecturas | 5 |
| Pizarra | Temas y debates | 6 |
| Máquina de escribir | Cartas entre miembros | 7 |
| Tintero y pluma | Escribir algo nuevo | 8 |
| Pergamino con sello | Juramento e invitaciones | 9 |
| Escudo sobre la mesa | Escudo o bandera (votación) | 10 |
| Candelabros (dos) | Himno (votación) | 11 |
| Linterna colgante | Sesiones nocturnas | 12 |
| Estantería derecha | Antología de la sociedad | 13 |
| Estantería central | Biblioteca compartida | 14 |
| Cofre bajo la repisa | Cuaderno de actas | 15 |
| Banco con velas (izquierda) | Desafíos de la sociedad | 16 |
| Sillas | Miembros (una silla por miembro; una vacía = poeta del mes) | 17 |
| Abrigos y mochila | Ajustes, rol, salir | 18 |
| Pipa | Debate rápido (atajo a un hilo con tesis) | 6 |

Detalles vivos: el escudo de la mesa se cambia por el escudo elegido por la sociedad; las velas se encienden según miembros conectados; el sobre/pergamino brilla si hay invitaciones pendientes; la pizarra muestra la tesis o el verso del día escritos con tiza; una nota sobre el libro marca lecturas sin leer. Cabecera fija pequeña: nombre de la sociedad, lema, botón «Volver a Tertulia».

## B. Lista de pantallas
1. **Mis sociedades**: sellos de cera con escudo y nombre; «Fundar una sociedad» y «Tengo una invitación». Vacío: puerta entreabierta con texto «Aún no perteneces a ninguna».
2. **Fundar una sociedad** (3 pasos en una sola hoja): nombre y lema → temas de la casa (3 a 6 del catálogo o propios) → juramento (por defecto editable) y primer escudo. Al terminar genera el primer enlace de invitación.
3. **La cueva** (portada de cada sociedad): la imagen con botones de la sección A.
4. **El corrillo (chat)**: ver sección C.
5. **Mesa de lecturas**: tarjetas de poemas, reseñas, libros y fragmentos compartidos, ordenadas por reciente; filtro por tema; «Compartir» abre la pantalla 8. Cada tarjeta: sellos de reacción y «Responder en el corrillo».
6. **Temas y debates**: pizarra a la izquierda con los temas de la casa; a la derecha, debates abiertos y cerrados. Detalle de debate: tesis arriba, dos columnas de bandos (a favor / en contra) con turnos de réplica, barra de postura, botón «cambié de opinión», cierre por Guardián con resultado.
7. **Cartas entre miembros**: escoger destinatario, escribir en la máquina (reutiliza el mecanógrafo de Tertulia), bandeja de recibidas con sobres.
8. **Escribir algo nuevo**: hoja con selector de tipo (poema, texto, cita de libro, reseña corta), tema opcional, vista previa; publica en la mesa o en el corrillo.
9. **Juramento e invitaciones**: arriba el juramento; abajo los sobres de invitación con código, caducidad y usos; crear/revocar (solo Guardianes). Pantalla de aceptación para el invitado: carta lacrada que se rompe, juramento y su línea de presentación.
10. **Escudo o bandera**: escudo vigente grande; propuestas debajo con conteo; «Proponer» (subir imagen o componer con formas, colores y lema); plazo y cierre; historial de escudos.
11. **Himno**: reproductor con el himno vigente (vista previa de 30 s por iTunes); propuestas con carátula y botón de votar; plazo; historial de himnos.
12. **Sesiones nocturnas**: calendario de la linterna con próxima sesión y cuenta atrás; crear sesión (fecha, hora, tema, lema); durante la sesión, turno de lectura y lista de lectores; al cerrar se guarda un acta.
13. **Antología**: libro colectivo con índice por tema, vista de páginas y botón «Descargar» (PDF/Imprenta de Lectio). Los Guardianes eligen qué entra.
14. **Biblioteca compartida**: estante con los libros que los miembros proponen; cada libro con quién lo lee y notas; «Proponer lectura del mes».
15. **Cuaderno de actas**: línea de tiempo (himnos, escudos, debates, sesiones, nuevos miembros), con búsqueda por fecha.
16. **Desafíos**: banco con retos cooperativos y progreso común (sin rachas ni presión).
17. **Miembros**: sillas alrededor de la mesa con nombre o seudónimo, rol (Capitán, Guardián, Miembro), sello de antigüedad; Guardianes: ascender, silenciar, expulsar. Silla vacía: poeta del mes de Lectio con su ficha.
18. **Ajustes y salida**: notificaciones, seudónimo, ceder capitanía, salir, disolver (con descarga previa de la antología y el cuaderno).
19. **Moderación y reportes** (Guardianes): cola de reportes con acción rápida.

## C. Diseño del chat: «El corrillo»
Idea: no es un chat de burbujas, es un cuaderno compartido sobre la mesa. Madera oscura de fondo, hoja de papel central, tinta sepia.

Escritorio (3 zonas):
```
┌──────────────┬───────────────────────────────┬───────────────┐
│ MARCAPÁGINAS │ [Tema: Muerte ▾]  Verso del día │ EN LA MESA    │
│ (temas)      │  « … »                         │ (miembros)    │
│ ▸ General    │ ───────────────────────────────│ • Capitán ●   │
│ ▸ Muerte  3 │  Inés · 21:04                   │ • Marco ●     │
│ ▸ Amor       │   Máquina de escribir:          │ • Luz ○       │
│ ▸ Pecado  1 │   «…el tiempo es un animal…»    │ Silla vacía:  │
│ + Tema nuevo │   sellos: 🕯2  ✒1               │ poeta del mes │
│              │  Marco · 21:06  ↩ a Inés        │ ───────────── │
│              │   Libro: «Rayuela» · p.112      │ Anclado:      │
│              │  ───────────────────────────────│ tesis actual  │
│              │ [✒ escribir…] [📎] [🎤] [Enviar] │               │
└──────────────┴───────────────────────────────┴───────────────┘
```
Móvil: una columna; los temas son pestañas tipo marcapáginas arriba, miembros en un cajón lateral, compositor fijo abajo.

Reglas visuales
- Cada mensaje es una nota en papel con el nombre en tinta y la hora en tipografía pequeña; sin burbujas. Mensajes propios alineados a la derecha con papel más cálido.
- Los versos y poemas se muestran con tipografía mecanografiada y saltos de línea respetados; las citas de libros, con portada pequeña y página.
- Reacciones con **sellos** (vela = me conmovió, pluma = bien escrito, ancla = gran argumento, interrogación = quiero debatir). Sin «me gusta» ni contadores de popularidad por persona.
- «Escribiendo…» se muestra como una máquina de escribir que teclea.
- Responder a un mensaje (↩), mencionar con @, fijar mensaje (Guardianes), borrar el propio; los Guardianes pueden ocultar.
- Pestañas de tema como marcapáginas con punto de no leídos; el hilo «General» siempre existe.
- Compositor: botón de tipo (texto, verso, cita de libro de mi biblioteca, poema de la mesa, audio corto en fase posterior).
- Mensaje de sistema como acta breve («Luz se unió», «Nuevo himno elegido») en una nota tenue.
- Vacío: hoja en blanco con «Sé quien rompa el silencio».
- Tiempo real: Supabase Realtime por sociedad y tema; tabla `society_messages` (id, society_id, topic_id, author_id, kind, body, reply_to, pinned, created_at, deleted_at) y `society_message_reactions`. RLS solo miembros. Sin envíos si el miembro fue silenciado o expulsado.
- Accesibilidad: contraste de tinta sobre papel, navegación por teclado, botones de la portada con etiqueta oculta para lectores de pantalla.

## D. Lo que queda por confirmar
1. ¿Qué hace la **pipa**? Propongo atajo a «debate rápido»; podría ser un guiño solamente.
2. ¿Hilos por tema en el corrillo (como arriba) o un solo chat con filtros? Recomiendo hilos por tema con «General».
3. Las seis decisiones del documento anterior (tamaño, cuántas sociedades, votos, seudónimos, audio, quién invita).
