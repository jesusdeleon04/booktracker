# Secret Societies (Sociedades Secretas) en Tertulia — propuesta de diseño

Solo diseño, sin código. Ortografía: el nombre correcto en inglés es «Secret Societies» (en español: «Sociedades Secretas»). Sugiero que la marca visible sea **Secret Societies** y el texto de la interfaz diga «sociedad».

## 1. Idea en una frase
Una sociedad es un cuarto cerrado dentro de Tertulia, solo por invitación, donde 2 o más personas leen, escriben y discuten juntas, con ritos propios (himno, escudo, juramento) inspirados en *La sociedad de los poetas muertos*.

## 2. Reglas base
- Dos o más miembros. Privada: no aparece en feed, búsqueda ni perfiles públicos. Solo se entra con invitación (enlace o código de un solo uso, caduca).
- Roles: **Capitán** (creador; puede nombrar más), **Guardianes** (administradores adicionales: invitan, moderan, cierran votaciones), **Miembros**. Siempre debe quedar un Capitán; si se va, el cargo pasa al miembro más antiguo.
- Un Guardián puede expulsar, silenciar un hilo o borrar un mensaje. Los miembros pueden reportar (reutiliza la tabla de reportes de Tertulia).
- Sin IA que escriba por ellos: todo texto lo ponen las personas.

## 3. Qué se hace dentro (el «cuarto»)
1. **Mesa de lecturas**: compartir un poema, una reseña, un libro de su biblioteca o un fragmento propio. Se reutilizan las tarjetas que ya existen en Tertulia.
2. **Temas (mesas de discusión)**: cada hilo pertenece a una temática. Catálogo inicial, a mano: Muerte, Amor, Moral, Pecado, Libertad, Soledad, Tiempo, Dios, Locura, Belleza, Guerra, Exilio, Memoria, Poder, Naturaleza, Rebeldía. La sociedad elige 3 a 6 «temas de la casa» y puede proponer los suyos (los aprueba un Guardián).
3. **Debates formales**: una tesis («¿El pecado existe sin Dios?»), dos bandos (a favor / en contra), turnos de réplica, y al cerrar se muestra el resultado de la votación de posturas. Los bandos pueden cambiarse y queda registrado quién cambió de opinión.
4. **Lecturas en voz alta**: un miembro sube un audio corto leyendo un poema; los demás reaccionan con sellos, no con «likes».

## 4. Votaciones (himno y escudo)
- **Himno**: cualquier miembro propone una canción (búsqueda de iTunes, sin clave, como en Nuestro Libro: portada, título, vista previa de 30 s). Votación con plazo (24 h a 7 días) elegido por el Guardián; gana la mayoría simple; empate lo decide el Capitán. Se puede reabrir cada vez que haya al menos 3 propuestas nuevas. Se guarda el historial de himnos anteriores («himnos antiguos»).
- **Escudo o bandera**: se sube una imagen (jpg/png/webp, límite de tamaño, recorte circular/heráldico en el cliente) o se compone con piezas simples (formas, un lema, colores de la paleta Lectio). Propuestas votadas igual que el himno. La imagen elegida aparece como sello de la sociedad en la app. Moderación: reportes y un Guardián puede retirar una imagen.
- Una persona, un voto, cambiable hasta que cierre. Voto visible solo como conteo, no por nombre (opción del Capitán: votos abiertos).

## 5. Funciones creativas (inspiradas en la película)
- **«La cueva»** (la sala): ambientación nocturna con velas; es el lugar de las sesiones en vivo.
- **Sesión nocturna**: encuentro programado (fecha y hora); se abre un hilo con cuenta atrás, se lee en turnos y al terminar se archiva un **acta** con lo leído y un lema de la noche.
- **Nombre de pluma**: cada miembro puede tener un seudónimo dentro de la sociedad (como los apodos de los chicos), opcional; solo el Capitán ve el nombre real si hay conflicto.
- **Iniciación**: al entrar, el nuevo miembro lee el juramento de la casa y escribe una línea de presentación (un verso suyo o ajeno). El Capitán redacta el juramento; hay uno por defecto.
- **Lema y carpe diem del día**: un verso cualquiera elegido a mano por un Guardián, fijado en la portada de la sociedad. «Verso del día» rotativo desde los poemas compartidos.
- **Sello de cera**: las invitaciones se ven como cartas lacradas que se rompen al abrirlas.
- **Silla vacía**: un lugar simbólico para el poeta del mes (un clásico, de la selección de poetas de Lectio); la sociedad lo estudia ese mes.
- **Antología de la sociedad**: los poemas y fragmentos más reaccionados se juntan en un libro colectivo, descargable (conecta con el libro del Studio y el PDF de imprenta).
- **Cuaderno de actas**: línea de tiempo de himnos, escudos, debates y sesiones. Es la memoria de la sociedad.
- **Desafío de la sociedad**: reto cooperativo (reutiliza retos de lectura): p. ej. «entre todos, 12 poemas sobre la muerte este trimestre».
- **Correo entre miembros**: cartas mecanografiadas entre dos miembros dentro de la sociedad (reutiliza la máquina de escribir).
- **Despedida / disolución**: si queda un solo miembro o el Capitán la cierra, se ofrece descargar la antología y el cuaderno antes de borrar (misma lógica que Nuestro Libro).
- **Rangos suaves por tiempo, no por puntos**: Aprendiz, Compañero, Guardián de la casa, sin rachas ni presión (misma decisión que los retos).

## 6. Dónde vive en la app
Sección **Tertulia**, nueva pestaña **Sociedades** (junto a Inicio, Descubrir, Lectores, Tertulia, Mi biblioteca). Lista de «Mis sociedades» como sellos de cera con su escudo; botón «Fundar una sociedad» y «Tengo una invitación». Estética Lectio, a pantalla completa fuera del marco como Nuestro Libro. Sin atmósfera de pareja: aquí, penumbra, madera y velas.

## 7. Modelo de datos (borrador, archivos nuevos para no chocar con otros hilos)
`societies` (id, nombre, lema, descripción, juramento, himno_actual, escudo_url, creado_por, creado_en), `society_members` (society_id, user_id, rol, seudónimo, entró_en), `society_invites` (código, society_id, creado_por, caduca, usos_máx, usos), `society_topics` (society_id, tema, propuesto_por, aprobado), `society_posts` (hilo, autor, tipo: poema/libro/texto/audio/mensaje, tema, contenido o referencia), `society_debates` (tesis, bandos, cierre) y `society_votes` (society_id, tipo: himno/escudo/postura, opción, user_id, plazo). RLS: solo miembros leen y escriben; escritura de roles solo por backend. Migración nueva con marca de tiempo posterior a las existentes. Backend: `societies_models.py`, `routes/societies.py`; frontend: `pages/societies/…`. Requiere cuentas Supabase (igual que Tertulia), así que probar en local pide dos cuentas simuladas.

## 8. Fases sugeridas
1. **Fundar e invitar**: crear sociedad, roles, enlace con código, miembros, mesa de lecturas y temas.
2. **Himno y escudo**: propuestas, votación con plazo, sello en la app.
3. **Debates y sesiones nocturnas**: tesis con bandos, actas.
4. **Ritos**: iniciación, seudónimos, silla vacía, verso del día.
5. **Antología y despedida**: libro colectivo, descarga, disolución.

## 9. Riesgos
- Contenido ofensivo o acoso en espacios privados: reportes obligatorios a Guardianes y vía de reporte al equipo de Lectio; expulsión rápida.
- Imágenes subidas: validar tipo, tamaño y retirar con reporte.
- Menores: fijar edad mínima y no permitir mensajes directos fuera de la sociedad.
- Spam de invitaciones: caducidad y límite de usos.

## 10. Decisiones pendientes (con mi recomendación)
1. ¿Tamaño máximo de la sociedad? Recomiendo 30 (se siente como un grupo, no como una red).
2. ¿Una persona en cuántas sociedades? Recomiendo 5.
3. ¿Votos secretos o abiertos? Recomiendo secretos por defecto, abiertos opcionales.
4. ¿Seudónimos desde el inicio? Recomiendo sí, opcionales.
5. ¿Audio en la fase 1? Recomiendo dejarlo para la fase 3.
6. ¿Quién puede invitar? Recomiendo solo Guardianes (el Capitán puede abrirlo a todos).
