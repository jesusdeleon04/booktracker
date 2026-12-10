# Atlas narrativo y análisis poético · progreso

Registro de la ejecución del plan técnico («Plan técnico del Atlas narrativo» y su anexo poético). Se actualiza al cerrar cada fase.

- **Rama:** `claude/project-thread-1mw0fg`, en el worktree `.claude/worktrees/atlas`. Sin push, sin merge a `main`, nada aplicado en Supabase ni en producción.
- **Orden:** 0, 1, 2, 3, 4, 5, 6, P1, P2, P3, 7, 8, 9, 10.
- **Pruebas:** durante cada fase, los tests del Atlas (`tests/test_atlas*.py`, `tests/test_check_schema.py`); al cerrarla, la suite completa de `pytest` (y `vitest` cuando se toque el frontend). Siempre con SQLite temporal; `DATABASE_URL` nunca apunta a Postgres.

## Estado

| Fase | Qué | Commit | pytest al cerrar |
|---|---|---|---|
| 0 | Laboratorio llevado a git tal cual | `184a01f` | 335 pasan, 6 omitidos |
| 1 | Esquema (11 tablas `atlas_*`), `vocab.json`, migración `20261218120000_atlas.sql` (sin aplicar), contrato §4–§5 | `c59941a` | 357 pasan, 6 omitidos |
| 2 | API de fichas, alias, relaciones, orden, historial y soberanía del autor (`services/atlas_store.py`, `routes/atlas.py`) | `8f230ce` | 383 pasan, 6 omitidos |
| 3 | Lectura del libro, menciones, cola por tramos, reconciliador, huella, cajón, bandeja de hallazgos | `c0915df` | 400 pasan, 6 omitidos (4 min 40 s) |
| 4 | Grafo y equivalencias: coaparición G², causales, posibles alias con union-find restringido, puentes, k-cores, desapariciones, Resonancias | `4eb2a2c` | 411 pasan, 6 omitidos (4 min 40 s) |
| 5 | Cronología dual: orden del relato y de la historia, STN, contradicciones explicadas, Hasse, capas y carriles | `b5e2bb1` | 428 pasan, 6 omitidos (5 min 49 s, junto con la Fase 6) |
| 6 | Sincronización de citas: reanclaje, papelera, huérfanos, fuera del libro, bandeja de huérfanos, impacto al borrar el libro | `47ed9a6` | la misma ejecución: 428 pasan, 6 omitidos |
| P1 | Motor métrico (frontend/src/lib/metrics) | `04aef94` | pytest: test_metrics_cases pasa (en las 428); vitest: 29 del motor |
| P2 | Rimas, estrofas y forma estimada | `2697c7e` | vitest: 9 de estrofas |
| P3 | Pestaña «Verso», cómputo al margen, worker | `4fddc76` | vitest completo: 271 de 272 en la ejecución con carga (1 tiempo agotado en workshop.test.jsx, que pasa 10/10 al repetirlo solo); build de Vite correcto |
| 7 | Base de la interfaz del Atlas: ruta, observatorio, portada celeste, buzón, fichas, bandejas | `4920fc8` | vitest completo: 278 de 278; build correcto; pytest sin cambios de backend (428) |
| 8 | Vistas gráficas: constelación, cronología dual, Resonancias | `0a8207a` | vitest completo: 285 de 285; build correcto; capturas a 1280 y 375 px revisadas |
| 9 | Máquina de escribir y taller: cajón del Atlas, saltos con vuelta, puntos por capítulo, avisos al exportar | `3c3c87a` | pytest: 428 pasan, 6 omitidos; vitest: 290 de 290; build correcto |
| 10 | ML opcional en un worker aparte (spaCy y ecos de FastEmbed), apagado por defecto | `e005dca` | pytest: 432 pasan, 6 omitidos (4 min 49 s); sin cambios de frontend desde la Fase 9 (vitest 290 de 290) |

**Estado:** todas las fases del plan (0–10 y P1–P3) están hechas y commiteadas en la rama. No queda ninguna pendiente; lo que sigue es la revisión del autor y la integración en `main` (abajo).

## Fase 3 · Lectura y menciones

Archivos nuevos:
- `backend/services/atlas/text.py` — puro: plegado carácter a carácter (offsets idénticos al texto guardado; conserva la ñ), líneas de imagen/audio/salto en blanco con la misma longitud, segmentación (escenas por `***` o líneas en blanco dobles, párrafos, frases; en poemas, versos), autómata de menciones (nombres y alias, plural -s/-es, tratamientos como «doña», «la tía», incluidos en el tramo), candidatos de nombres por mayúscula a mitad de frase.
- `backend/services/atlas/source.py` — lee el libro en su orden (árbol `book_items` o lista antigua, invitados, sin colocar al final; papelera aparte).
- `backend/services/atlas/reconcile.py` — propuestas de fichas y hallazgos a través de `apply_engine_update`; respeta `atlas_dismissals` por huella y por hash del pasaje.
- `backend/services/atlas_runner.py` — cola en `atlas_runs` por etapas (plan → candidatos → menciones → hallazgos), `step(run, presupuesto_ms=300)` reanudable por arrendamiento, solo relee los escritos cambiados (o todos si cambian los nombres), huella fichas × capítulos, cajón por escrito, hilo de segundo plano (cada 10 min; `ATLAS_BACKGROUND=0` lo apaga; nunca bajo pytest).
- `backend/tests/test_atlas_reading.py` (17 tests; el libro sintético de 300.000 palabras se analiza por tramos en unos 11–18 s).

Archivos cambiados:
- `backend/routes/atlas.py`: `POST /api/atlas/books/<id>/analyze`, `GET /api/atlas/runs/<id>` (sondear también avanza), `GET /api/atlas/books/<id>/footprint`, `GET /api/atlas/writings/<id>/drawer`, bandeja `GET /findings` y `POST /findings/<id>/{accept,postpone,dismiss}`.
- `backend/services/atlas_store.py`: plegado compartido con `text.py` (la ñ ya no se pliega a n), funciones de la bandeja de hallazgos, deshacer rechaza objetivos que no son ficha, relación u orden.
- `backend/tests/test_atlas_api.py`: dos expectativas de plegado («niña» conserva la ñ).

Desviaciones:
- Las propuestas de fichas nuevas son fichas `sin_asignar` en el buzón, `generated_unconfirmed`, método `heuristica` (no un hallazgo aparte): así se aceptan, mueven o descartan con la API de la Fase 2.
- El hilo de segundo plano solo encola libros que ya tienen algún análisis (la persona lo pidió alguna vez); no analiza libros por su cuenta.
- Un escrito en la papelera o fuera del libro pierde sus menciones automáticas (vuelven al restaurarlo); las citas (`atlas_evidence`) se tratan en la Fase 6.
- Descartar un hallazgo guarda el hash de sus citas: vuelve solo si cambia el pasaje.

## Fase 4 · Grafo y equivalencias

Archivos nuevos:
- `backend/services/atlas/network.py` — puro: puentes (Tarjan, iterativo), k-cores (Batagelj-Zaversnik), G² de Dunning, coaparición por unidades, union-find con prohibiciones (un par descartado no se une ni por transitividad), desapariciones prolongadas, concentración por entropía, Resonancias (arcos entre apariciones sucesivas no contiguas, con distancia en capítulos y en palabras, intensidad, tope por categoría).
- `backend/services/atlas/equivalence.py` — puro: reglas de nombres (inclusión de tokens, hipocorísticos de lista corta, diminutivos), aposiciones («apodado», «conocido como», «alias»…) y conectores causales dentro de una frase con su dirección. No resuelve pronombres.
- `backend/services/atlas_graph.py` — etapa `graph` del análisis: relaciones `coaparece` (método estadistica, peso G²), `causa`/`consecuencia`/`motivo` (heuristica, con hallazgo `posible_causa` y su cita), hallazgos `posible_alias`, `posible_relacion`, `desaparece`, `lugar_sin_base`; `graph_payload` y `resonances_payload` para la API.
- `backend/tests/test_atlas_graph.py` (11 tests: puentes y k-cores contra fuerza bruta en 300 grafos aleatorios, corpus causal con dirección, descartes que no vuelven, soberanía).

Archivos cambiados: `backend/services/atlas_runner.py` (etapa `graph`), `backend/routes/atlas.py` (`GET /graph`, `GET /resonances?color=categoria|distancia&kinds=&origin=`).

Desviaciones:
- Nunca se fusiona nada solo: las equivalencias son hallazgos `posible_alias`; la fusión la hace el autor con la API de la Fase 2.
- La regla de nombres por pares se salta en libros con más de 1.500 fichas de un mismo tipo (es cuadrática); la aposición sigue funcionando.
- `origin=mine` en Resonancias deja fuera lo no confirmado (para el filtro «Solo lo mío y confirmado»).

## Fase 5 · Cronología dual

Archivos nuevos:
- `backend/services/atlas/chronology.py` — puro: traduce antes/simultáneo/durante/solapa (subconjunto convexo de Allen) a la STN del laboratorio (`timeline._negative_cycle`, importada, sin tocar `timeline.py`); hipótesis débil «la historia sigue al relato»; reglas del texto («al día siguiente», «tres meses después», «años antes», «recordó», pluscuamperfecto, «en 1931»); contradicciones por ciclo negativo explicadas con la cita de cada restricción; nunca aparta sola una restricción del autor; `cycle_group` = bucle intencional; reducción transitiva (Hasse), capas por camino más largo y carriles. Las disyunciones no se representan y el resultado lo dice.
- `backend/services/atlas_timeline.py` — reúne hitos (posición en el relato por su primera mención o `attrs.relato`, fecha del autor en `attrs.fecha`) y restricciones (`atlas_order` + reglas del texto, calculadas al pedirlas, nunca guardadas); etapa `timeline` del análisis con hallazgos `contradiccion_temporal`.
- `backend/tests/test_atlas_timeline.py` (9 tests: ciclos explicados con citas, el autor nunca apartado solo en 150 casos aleatorios, reducción transitiva = definición en 200 DAG aleatorios, capas y carriles, analepsis y tiempo relativo en texto de prueba, endpoint).

Archivos cambiados: `backend/services/atlas_runner.py` (etapa `timeline`), `backend/routes/atlas.py` (`GET /timeline`).

Desviaciones:
- Las restricciones que salen de reglas del texto se muestran (con cita y método) pero no se guardan en `atlas_order`: el autor las hace suyas creando la restricción (o arrastrando en la vista de la Fase 8).
- Ante empate entre restricciones igual de débiles, se aparta la de identificador mayor: el resultado es el mismo en cada ejecución (la primera versión dependía del orden de un conjunto y falló una vez en la suite completa; corregido y probado con tres semillas de hash).

## Fase 6 · Sincronización

Archivos nuevos:
- `backend/services/atlas_sync.py` — reancla cada cita (búsqueda exacta más cercana a la posición anterior, luego `difflib` con ratio ≥ 0,8) y fija `sync_state`: `ok`, `ref_altered`, `ref_trashed` (papelera), `orphan` (escrito borrado: `writing_id` NULL, la cita conserva su texto), `out_of_book`. El estado de cada ficha, relación u orden es el peor de sus citas. Bandeja de huérfanos con `keep` (canon libre: la cita se queda sin pasaje), `reassign` y `unlink`; citas del autor (`POST /{entities|relations|order}/<id>/evidence`); impacto en el Atlas al borrar el libro.
- `backend/tests/test_atlas_sync.py` (7 tests: editar, papelera, restaurar, borrar, sacar del libro y volver como invitado, acciones de la bandeja, impacto).

Archivos cambiados: `backend/services/atlas_runner.py` (etapa `sync`), `backend/routes/atlas.py` (citas y huérfanos), `backend/routes/studio.py` (`/impact` añade la clave `atlas` sin tocar las demás: único cambio en un archivo del Estudio).

Desviaciones:
- `sync_state` se actualiza también en filas fijadas: es el estado del ancla, no contenido del autor (`apply_engine_update` sigue sin poder tocar nada más de esas filas).
- Una cita conservada como canon libre se distingue por no tener pasaje (`start_pos` NULL).

## P1–P3 · Análisis poético

P1 (`frontend/src/lib/metrics/syllables.js`, `verse.js`): silabeo por reglas (dígrafos, «y» vocal o consonante, hiatos y diptongos, grupos consonánticos), acento, lista de átonas, sinalefa preferida entre vocales y como alternativa ante h muda («cuando hace la calor» = 8, alternativa 7), la vocal sola une un solo lado («rosa y azucena»), sinéresis y diéresis como rango, diéresis escrita respetada, final agudo +1 y esdrújulo −1, hemistiquios 7+7 o 6+6, nombre del verso, arte, tipos de endecasílabo por acentos, ajuste al metro dominante declarado como heurística. Casos compartidos en `backend/tests/fixtures/metrics_cases.json`; `backend/tests/test_metrics_cases.py` ejecuta el motor con node y comprueba que `forms.py.syllables` cae en su rango.

Desviación registrada (P1): `forms.py` cuenta «süave» como 2 (no respeta la diéresis escrita); el motor da 3. No se tocó `forms.py`; el caso figura en `KNOWN` del test.

P2 (`stanza.js`): rima consonante primero y asonante después con `rhymeOf` (sin cambiar su API); un grupo consonante que comparte asonancia con versos sueltos se une a ella (romance); letras mayúsculas en arte mayor; guion para versos sueltos; `distinguishSZ`; forma estimada con confianza, razones y alternativas; verso libre cuando nada encaja.

P3: pestaña «Verso» en la revisión (`VersePanel.jsx`: resumen, forma con confianza y método, esquema por estrofa, detalle por verso con sílabas, sinalefas ‿, rango, lecturas alternativas y mapa de acentos; debajo, rimas y sinónimos de siempre), cómputo al margen como capa aparte (`VerseMargin.jsx`, Ctrl+Mayús+M, apagado por defecto), caché por verso (solo se recalcula lo que cambió) y worker para poemas de 300 versos o más. La pestaña aparece si el libro es poesía o poemario, si el escrito es un poema o si se activa el cómputo al margen. Ningún componente nuevo puede cambiar el texto (test).

Cambios en archivos existentes (P3): `ProofPanel.jsx` (tercera pestaña), `proof.css`, `copy.js` (textos), `Editor.jsx` (atajo, capa del margen, `onFocusLine`).

## Fase 7 · Base de la interfaz del Atlas

- Ruta `/estudio/libro/:bookId/atlas/:vista?` (`frontend/src/App.jsx`, página `pages/studio/Atlas.jsx`, cargada aparte).
- `frontend/src/lib/atlas/`: `vocab.js` (copia de `vocab.json`; un test los compara valor por valor), `api.js`, `sky.js` (geometría de la carta celeste: siete esferas cuya órbita crece con lo que guarda cada categoría en escala logarítmica, heptagrama {7/2}, anillo graduado, capas de estrellas con semilla).
- `frontend/src/components/atlas/`: `Sky.jsx` (bóveda con tres capas de estrellas y paralaje leve, nebulosas ámbar y violeta bajo el texto, grano de aguafuerte con un `feTurbulence`), `Cover.jsx` (portada celeste y buzón rápido), `Cards.jsx` (lista y ficha con retrato grabado, notas, alias, citas y relaciones; Aceptar, Descartar, Mover, Activar semilla, Fijar/Soltar), `Trays.jsx` (bandeja de hallazgos con Aceptar/Editar/Posponer/Descartar y filtros Todo / Solo lo mío y confirmado / Sin confirmar; bandeja de huérfanos), `Origin.jsx` (etiquetas exactas de origen y estado, método en Courier Prime), `atlas.css` (todo bajo `.atlas-root`: obsidiana, tiza, ámbar y violeta, filetes y esquinas de tratado, `prefers-reduced-motion`).
- La vista de lista es la equivalente en el móvil de cada vista gráfica.

Desviaciones:
- La bandeja de huérfanos ofrece Conservar y Desvincular; «Reasignar» existe en la API y necesita elegir un pasaje en el texto: llega con el cajón de la máquina de escribir (Fase 9).
- Las capturas a 1280 y 375 px se hacen al cerrar la Fase 8, con las vistas gráficas ya dibujadas.

## Fase 8 · Vistas gráficas

- `frontend/src/lib/atlas/geometry.js` — puro: disposición de fuerzas propia (Fruchterman–Reingold con gravedad, con semilla: el mismo libro se dibuja igual), radio por centralidad, arcos (altura = distancia estructural), disposición de Resonancias (barra por capítulo, altura = palabras) y de la cronología dual (relato arriba; historia abajo por capas de Hasse en x y carriles en y).
- `frontend/src/components/atlas/Drawings.jsx` — `Constellation` (halos por k-core, puentes en ámbar discontinuo, confirmadas en tiza, sin confirmar en violeta discontinuo, causales con flecha; arrastrar de una estrella a otra crea una relación eligiendo su tipo), `DualTimeline` (líneas entre las dos posiciones de cada hito, contradicciones en ámbar con su explicación y sus citas, bucles como anillo, arrastrar un hito sobre otro fija antes/a la vez/durante/se solapa/sin orden), `Resonances` (color por categoría o por distancia, filtros por categoría y origen, lienzo canvas desde 2.000 arcos).
- `Views.jsx` muestra los dibujos y, en el móvil (≤ 640 px), la lista equivalente con un botón para ver el dibujo.
- Tests: `frontend/src/lib/atlas/__tests__/geometry.test.jsx` (2.000 arcos en menos de 100 ms, capas y carriles, disposición determinista, estilos por origen, crear relación arrastrando, contradicción explicada).
- Revisión visual en un servidor de prueba con base temporal (nunca la base real): portada, constelación, cronología y Resonancias a 1280 px; portada, ficha y bandeja a 375 px. Corregido tras mirar: estrellas deformadas en pantallas altas, etiqueta de la carta cortada en el móvil, estrellas sueltas empujadas a las esquinas.

Desviación: no se añadió `d3-force`. El `node_modules` del worktree es un enlace al del checkout principal, e instalar ahí habría tocado el checkout principal; una disposición de fuerzas propia, pequeña y probada, cubre lo necesario sin dependencias nuevas.

## Fase 9 · Máquina de escribir y taller

- `frontend/src/components/atlas/AtlasDrawer.jsx` — cajón con el patrón de la consulta (`ReferencePanel`): botón discreto con brújula y Ctrl+Mayús+A, nunca se abre solo; pestañas Este capítulo / Semillas / Buscar; una cita de este escrito selecciona el pasaje; una de otro escrito salta guardando caret y scroll; buzón rápido abajo. Resaltado de menciones opcional y apagado, como capa aparte (`MentionMarks`, el mismo calco que la revisión).
- `frontend/src/lib/atlas/jump.js` — salto y vuelta: `?cita=inicio-fin` selecciona el pasaje al llegar; «Volver a donde escribías» lleva a `?volver=1`, que deja caret y scroll exactamente donde estaban (una sola vez, en esta pestaña).
- `frontend/src/components/atlas/WorkshopAtlas.jsx` — en el taller, enlace «Atlas» en la cabecera, tira de puntos por capítulo con las fichas presentes y aviso discreto de desaparición («falta Rosa») en `OutlineTree` y `OutlineBoard`, y aviso no bloqueante de hallazgos sin revisar en `PublishMenu` (un elemento del menú) y `PrintDialog` (una nota con enlace a la bandeja).
- Backend: el cajón recibe todas las menciones del capítulo (`mentions`) para el resaltado.
- Cambios en archivos existentes: `Editor.jsx` (botón, atajo, cajón, capa, llegada a una cita y vuelta), `Workshop.jsx`, `OutlineTree.jsx`, `OutlineBoard.jsx`, `PublishMenu.jsx`, `PrintDialog.jsx` (props opcionales; sin Atlas no muestran nada).
- Revisado en pantalla con el servidor de prueba: tira de puntos del índice y cajón abierto junto a la hoja.

Desviaciones:
- El buzón rápido está en el cajón y en la portada del Atlas. La paleta de comandos global (`CommandPalette`) no se tocó, porque no conoce el libro abierto en el editor.
- «En modo enfoque no aparece nada sin pedirlo» está garantizado por el estado (el cajón y el resaltado empiezan apagados y el botón de vuelta se oculta en modo enfoque) y probado en las piezas (`drawer.test.jsx`). No hay una prueba que monte el editor entero en jsdom.

## Fase 10 · ML opcional

- `backend/services/atlas_ml.py` — nunca lo importa el proceso web. Hace dos cosas: candidatos de spaCy `es_core_news_sm` (PER → personaje, LOC → lugar, al menos 2 apariciones, nunca en poemas) y ecos de FastEmbed, tomados de la capa que ya tenía `themes.py`, como hallazgos `eco`. Todo es `generated_unconfirmed` con método `modelo` y pasa por el reconciliador.
- `backend/scripts/atlas_ml_worker.py` — el proceso aparte (`--once` o en bucle). Con `ATLAS_ML` distinto de `worker` no hace nada.
- `backend/services/atlas_runner.py` — con `ATLAS_ML=worker`, el análisis queda marcado (`ml = true`) para que lo complete el worker. El proceso web no hace nada más.
- `backend/services/atlas_graph.py` — Resonancias incluye los arcos `eco` (método `modelo`) cuando existen.
- `backend/tests/test_atlas_ml.py` (4 tests): el proceso web, analizando con `ATLAS_ML=worker`, no carga spacy, fastembed ni onnxruntime; sin el worker, el resultado es idéntico con `ATLAS_ML` vacío, `off` o `worker`; el worker, con un modelo simulado, propone a través del reconciliador sin tocar las fichas del autor, y lo descartado no vuelve; el script no hace nada si no se le pide.
- `docs/atlas-ml-worker.md` explica cómo desplegarlo (≥ 1 GB, proceso en segundo plano). No se desplegó.

## Cómo integrar la rama en `main`

1. Revisar la rama `claude/project-thread-1mw0fg`: `git log main..claude/project-thread-1mw0fg`.
2. En el checkout principal siguen **sin seguimiento** los archivos del laboratorio: `backend/services/atlas/` (los 7 originales), `backend/routes/atlas_lab.py`, `backend/scripts/atlas_lab.py`, `backend/scripts/atlas_demo.json`, `backend/tests/test_atlas.py` y `docs/atlas-ia-propuesta.md`. La rama los trae idénticos (Fase 0), pero git se negará a fusionar mientras estén ahí sin seguimiento. Hay que retirarlos o moverlos fuera antes del merge. `docs/informe-y-plan.md` no forma parte de la rama.
3. Fusionar en local (`git merge claude/project-thread-1mw0fg`), y en el checkout principal correr `pytest` en `backend` y `npm test` y `npm run build` en `frontend`.
4. **Migración de producción** (`supabase/migrations/20261218120000_atlas.sql`): está sin aplicar. Es aditiva y re-ejecutable, con RLS y revoke. Aplicarla solo cuando el autor lo pida, antes de desplegar el código que la usa. Después, `check_schema.py` contra la base debería dar «IGUAL» para esta migración.
5. Desplegar: un push a `main` despliega solo, así que no hay que hacer push hasta decidirlo. El worker de ML es opcional y aparte.

## Garantías de esta ejecución

- Checkout principal sin cambios: sigue en `main` (`cee83fa`) con los mismos archivos sin seguimiento que al principio.
- Sin `git push`, sin merge y sin migraciones aplicadas en Supabase ni en producción.
- Las pruebas usan siempre SQLite temporal, y la revisión visual se hizo con un servidor de prueba sobre una base temporal, nunca con la base real.
- El texto de los escritos nunca se modifica: el Atlas escribe solo en las tablas `atlas_*` y las pruebas lo comprueban.

## Integración en `main` local (8 de diciembre de 2026)

- La app local usa la base de Supabase (`DATABASE_URL` de Postgres y `BOOKTRACKER_AUTH=supabase`). Por eso la migración `20261218120000_atlas.sql` se aplicó en Supabase desde la conversación principal, con el sí del autor: 11 tablas `atlas_*` nuevas, con RLS y sin permisos para anon/authenticated. No se tocó nada de lo existente.
- Antes del merge se retiraron del checkout principal los 12 archivos del laboratorio que estaban sin seguimiento, después de comprobar que cada uno era idéntico a su copia en la rama (mismo blob de git).
- Merge `--no-ff` de `claude/project-thread-1mw0fg` en `main`: `1fa300d`, sin conflictos y sin push (Render no cambia).
- Pruebas en el checkout principal, con SQLite temporal:
  - pytest: 432 pasan y 6 se omiten.
  - vitest: 290 pasan. En la ejecución completa, con carga, un test de la sala de lectura agotó su tiempo; solo pasa 6 de 6.
  - Build de Vite correcto (`frontend/dist` actualizado).
- Para cargar el código nuevo hay que reiniciar el servidor del 5000 (`npm run dev` en la raíz del repositorio).

## Arreglos tras la primera prueba con textos reales (8 de diciembre de 2026)

- **«Este libro no existe o no es tuyo» con contadores en 0.** Causa: el servidor del 5000 seguía en marcha con el código anterior al merge. Los procesos de Python eran anteriores al merge y la app no recarga sola (`FLASK_DEBUG` no está activo). Ese servidor ya servía el frontend nuevo desde `frontend/dist`, pero no tenía las rutas `/api/atlas`: respondía 404, y la pantalla traducía cualquier 404 como «no es tuyo». Arreglos:
  - La pantalla distingue tres casos (`frontend/src/lib/atlas/status.js`): libro ajeno (404 con el Atlas presente), servidor sin reiniciar (tampoco conoce `/api/atlas/vocab`; lo dice y explica cómo reiniciar) y error de red o del servidor (con Reintentar).
  - Un libro tuyo sin analizar se abre vacío e invita a analizar.
  - El resumen del libro incluye `title`, `analyzed` y `lastRun`.
  - Tests: `backend/tests/test_atlas_book_states.py` (libro antiguo sin índice, libro con índice, libro sin escritos, modo local y modo Supabase) y `frontend/src/lib/atlas/__tests__/page.test.jsx`.
- **«Leer el libro» desaparece de la cabecera.** El único control es «Analizar el libro», con su progreso, sin enlace al visor; un test lo comprueba.
- **Estética.** Se trasladó el boceto («Atlas narrativo, bocetos»):
  - El cielo pintado en un canvas: degradado, nebulosas, Vía Láctea y estrellas con destellos. Tiene paralaje con el puntero, que se apaga con `prefers-reduced-motion`, grano `feTurbulence` y viñeta.
  - El marco grabado, con graduaciones cada 12 y 60 px y arcos en las esquinas.
  - La carta celeste, con anillo graduado, órbitas, heptágono, estrella interior, radios discontinuos, fórmulas en texto curvo y arcos orbitales. El tamaño de cada astro depende de su contenido; la categoría vacía se dibuja atenuada y con «aún sin … · añadir». Un arco ámbar marca los hallazgos pendientes.
  - Las placas biseladas con trama y brillo, y los botones-chip.
  - Las insignias de origen y la leyenda «ORIGEN», más el filtro de capas Todo / Lo mío / Solo generado.
  - El grafo, con formas por tipo, colores por vínculo, «Porque» en las causas, elipses de gravedad con las citas en curva y panel lateral con método, origen y Aceptar / Descartar.
  - La cronología con cartuchos según su origen y la contradicción explicada, Resonancias con degradado y la ficha en hoja con retrato grabado.
  - La paleta es la del boceto, con un gris de texto secundario un poco más claro para cumplir el contraste AA. Instrument Sans hace de letra de interfaz en lugar de Figtree, para no añadir una dependencia.
- Capturas de la revisión, hechas en un servidor aparte con una base temporal: `.claude/atlas-capturas/` (portada, relaciones y ficha a 1280 px; portada y hallazgos a 375 px).
- Commits: `c59dd6a` y `c4fcd0e`.
- Pruebas: pytest 436 pasan y 6 se omiten; vitest 298 de 298; build correcto.

## Bloque 1: el poemario vacío y «Leer libro» (8 de diciembre de 2026)

- **Causa, con números** (poemario de prueba de 5 poemas, SQLite temporal):
  - Antes del arreglo: 0 fichas, 0 menciones, Relaciones con 0 nodos y 0 aristas, Resonancias con 5 capítulos y 0 arcos, 0 hallazgos.
  - Las fichas automáticas solo salían de los nombres con mayúscula, y esa regla está apagada en verso a propósito. Sin fichas no hay menciones, ni nodos, ni arcos.
  - En libros cortos además se sumaba que el umbral G² de 10,83 era inalcanzable y que Resonancias ignoraba los capítulos contiguos.
- **Arreglo**:
  - Motivos recurrentes (`services/atlas/motifs.py`): palabra en 2 o más poemas y 3 o más veces. Se proponen como símbolo sin confirmar, con método `estadistica` y el verso como cita.
  - G² declarado de 3,84 en libros de menos de 400 unidades; la etiqueta de cada arista dice el umbral aplicado.
  - Resonancias cuenta los capítulos contiguos cuando el libro tiene menos de 8.
  - `/graph` y `/resonances` devuelven un diagnóstico con conteos, y la pantalla lo muestra cuando no hay nada que dibujar.
- **Después del arreglo**: 5 motivos, 21 menciones, 5 nodos, 1 arista de coaparición (G² ≥ 3,84) y 12 arcos.
- **Módulo poético**: no estaba roto, pero estaba fuera del Atlas.
  - Hasta ahora solo vivía en el editor: la pestaña «Verso» de Revisión y el conteo en el margen (Ctrl+Shift+M).
  - Ahora `GET /poetry` mide cada poema por regla (versos, estrofas, medida dominante, forma) y la portada lo muestra en «Métrica de los poemas».
- **«Leer libro»**: es el botón de la cabecera y lanza el análisis; no enlaza al visor.
- **Pruebas**:
  - Nuevas: `backend/tests/test_atlas_poetry.py` (4; 3 fallaban sin el arreglo), más tests nuevos en `page.test.jsx` y `geometry.test.jsx`.
  - pytest completo: 440 pasan y 6 se omiten.
  - vitest: 301 de 302. El que falla es un test del taller (`workshop.test.jsx`) que agota 5 s bajo carga; aislado pasa 10 de 10, con y sin estos cambios.
  - Build correcto.
- **Commits**: `6ad9332` (backend) y `d4665b9` (frontend). Sin push y sin tocar Supabase.

## Bloque 2: cronología viva, fichas con descripción y resonancias explicadas (8 de diciembre de 2026)

- **Reproducción.** Un libro narrativo de prueba, de fantasía, en SQLite temporal y servidor aparte. Antes del cambio:
  - Las 10 propuestas salían como «Sin asignar · buzón», sin motivo. «Orvane Ceth» y «Sienne Vael» se partían en «Ceth» y «Vael», porque la regla salta la primera palabra de cada frase.
  - Cronología: 0 hitos y 0 órdenes. Nada proponía hitos, y las restricciones del texto solo se calculaban al vuelo, sin guardarse.
  - Resonancias: 32 arcos, pero las barras no decían de qué capítulo eran y los arcos no se podían consultar.
- **Fichas.**
  - `services/atlas/kinds.py` sugiere el tipo por señales que se cuentan:
    - habla o acción: personaje;
    - preposición de lugar: lugar;
    - artículo con terminación abstracta: concepto;
    - palabra de época: hito;
    - palabra de institución o de geografía: lugar.
  - Cada sugerencia declara método, confianza, motivo y cita. Con señal débil, la ficha queda sin asignar y lo dice.
  - Los nombres que abren frase se encuentran si se repiten o aparecen dentro de una frase. «Ceth» se une a «Orvane Ceth».
  - Confirmar deja la ficha activa con su tipo. Un descarte se recuerda sea cual sea el tipo.
  - La lista dice «en N de M escritos».
- **Cronología.**
  - Cada frase con una marca de tiempo («al día siguiente», «tres meses después», «años antes», «en 1312», «mientras tanto») propone un hito sin confirmar. Se llama «capítulo · marca», con la frase como cita y su sitio en el relato; hay como máximo 3 por capítulo y 80 por libro.
  - El orden que dicen esas frases se guarda en `atlas_order` (regla o heurística, con la frase en `note`). Lo que el autor ya dice no se repite. Lo que choca con el autor se aparta y deja un hallazgo. Lo descartado no vuelve.
  - La vista tiene:
    - diagnóstico cuando no hay hitos;
    - relato numerado;
    - carriles por personaje (los nombrados en la frase de cada hito);
    - editor de hitos y órdenes: crear, editar nombre, fecha y posición, confirmar, descartar, borrar, cambiar la relación, distancias y ciclo.
- **Resonancias.**
  - Cada barra es un capítulo numerado, y su largo son sus palabras; la leyenda lo dice en pantalla. Los filtros tienen nombre.
  - Al tocar una barra se ven sus palabras, sus fichas y sus arcos.
  - Al tocar un arco (`GET /resonances/arc`) se ve:
    - qué capítulos une;
    - la distancia en capítulos y en palabras;
    - la intensidad y el umbral;
    - el criterio, en una plantilla con los números;
    - las citas reales de cada extremo.
  - A 375 px funciona como lista con el mismo panel.
- **Después del cambio**, en el mismo libro:
  - 9 propuestas con tipo: 2 personajes, 5 lugares y 2 conceptos, cada uno con motivo y cita.
  - 5 hitos y 3 órdenes guardados.
  - Los arcos se pueden consultar con su detalle.
- **Pruebas.**
  - Nuevas: `backend/tests/test_atlas_narrative.py` (7; 6 fallaban sin el cambio) y `frontend/src/lib/atlas/__tests__/narrative.test.jsx` (10; 8 fallaban).
  - Se ajustaron dos expectativas antiguas al comportamiento pedido: Macondo ahora sale «lugar sugerido» en vez de sin asignar, y el orden «al día siguiente» se guarda en `atlas_order` en vez de calcularse al vuelo.
  - pytest completo: 458 pasan y 6 se omiten. vitest: 312 de 312. Build correcto.
- **Fuera de este bloque:**
  - Los ciclos intencionales no se detectan por regla; el autor los marca con «Ciclo» en el editor.
  - Con más de 2.000 arcos el dibujo es una imagen y los arcos no se pueden tocar, pero la lista sí.
  - La versión del algoritmo pasa a 7.0, así que el próximo «Leer libro» relee todo el libro una vez.
- **Commits**: `022a0be` (backend) y `fca91b7` (frontend). Sin push y sin tocar Supabase; no hace falta ninguna migración, porque `atlas_order` ya existía.

## Bloque 3: acciones reales, captura al vuelo y cronología posicional (8 de diciembre de 2026)

- **Aceptar con consecuencia** (`atlas_store.ACCEPT` y `_accept_consequence`). Cada acción pasa por las mismas funciones que usa el autor, así que queda en `atlas_changes` y se puede deshacer:
  - `posible_alias` fusiona y deja la ficha del autor. Si las dos son suyas o están fijadas, no se toca nada: devuelve 409 y el hallazgo se queda.
  - `posible_relacion` y `vinculo_nuevo` crean la relación del tipo elegido, como `generated_confirmed`.
  - `posible_causa` confirma la relación causal.
  - `semilla_mencionada` activa la semilla.
  - El resto tiene el botón «Dar por visto»: no tiene consecuencia automática y lo dice.
- **Nombres:**
  - La «a» personal tras un verbo que no es de movimiento («buscó a Tomás») cuenta como señal de personaje, no de lugar.
  - Los nombres de una palabra que abren frase se proponen si nunca se escriben en minúscula y van seguidos de un verbo o aparecen dentro de una frase.
- **Ficha nueva del autor** (`services/atlas_scan.py`): se busca en el texto al crearla:
  - menciones por regla;
  - vínculos con otras fichas que comparten 2 o más frases, como hallazgo `vinculo_nuevo` sin confirmar y con citas;
  - si la ficha está sin asignar, un tipo sugerido que solo se muestra, sin aplicarse.
  - `GET /entities/<id>/quotes` sirve las frases donde el texto nombra una ficha, para la ficha y para el grafo.
- **Cronología:**
  - `POST /entities/<id>/place` coloca un hito al inicio, al final, antes, después o a la vez que otro, o en la posición N. En el relato fija la posición (`attrs.relato`); en la historia crea órdenes `author_written` fijados.
  - Anclas: «al día siguiente» y «mientras tanto» solo se anclan al mismo capítulo o al anterior. Las analepsis se anclan al presente narrativo (el último hito que no es analepsis). Sin ancla sensata no se guarda nada y la vista lo dice («sin ancla»).
- **Prosa** (`services/atlas/prose.py`):
  - Motivos: sustantivos (al menos una vez detrás de un artículo) que aparecen en 2 o más escritos (40 % si hay 4 o más) y 3 o más veces en total, y que no son nombres.
  - Temas por léxico: palabras de la lista en 2 o más escritos, con 5 o más en total y al menos 2 palabras distintas.
  - Se guardan como `simbolo` y `tema`, con método estadística y cita. En un libro mixto se conservan los motivos de los poemas.
- **Vista «Huella»** (`/footprint`): ficha × capítulo, con dónde nace, la última aparición, las veces que vuelve y la mayor ausencia.
- **Métrica:** la «y» final tras vocal, ante vocal, es consonante, así que no hay sinalefa: «Yo soy un hombre sincero» cuenta 8. Corregido en `forms.py` y en `verse.js`, con casos compartidos en `metrics_cases.json`.
- **Grafo:** las etiquetas no se pisan: tienen prioridad el foco, sus vecinos y la centralidad. Hay zoom de 1×, 1,6× y 2,5×, y alrededor del nodo elegido aparecen citas reales del texto.
- **Paleta:** «Anotar en el Atlas…» (Alt+Intro) abre la portada del Atlas con el buzón enfocado. La paleta ya está también en las pantallas del libro. El buzón no se cambió en este bloque: lo amplió el hilo «Cambios rápidos» (rama `claude/buzon`, `545c1bb`), que se integró con un merge.
- **Pruebas:**
  - `test_atlas_bloque3.py` (8) y `bloque3.test.jsx` (10); todas fallaban sin el cambio.
  - Antes del merge: pytest completo, 466 pasan y 6 se omiten; vitest, 322 de 322.
  - Después del merge: pytest del Atlas y de métrica, 141 de 141; vitest, 322 de 322; build correcto.
- **Fuera de este bloque:**
  - El historial con deshacer no tiene pantalla todavía; solo existe la API.
  - Los ciclos intencionales siguen siendo manuales.
  - En un libro mixto no se proponen motivos de la prosa.
  - En el móvil, el grafo necesita el zoom para leerse.
- Sin push, sin migraciones y sin tocar Supabase. El buzón usa las tablas que ya existían de imágenes y audios del Estudio.

## Bloque 4: refresco y propagación al crear o editar (8 de diciembre de 2026)

- **Propagación incremental** (`services/atlas_scan.py`, llamada desde `routes/atlas.py`). Cuando el autor crea una ficha, semilla, hito o nota, la renombra, le añade o quita otro nombre, separa un alias o fusiona fichas, solo esa ficha se busca en el texto ya escrito. No se relanza «Leer libro».
  - **Menciones** (regla): por nombre y alias, sin distinguir acentos ni mayúsculas y por palabra completa. Se guardan en un solo INSERT por lotes.
  - **Huella** (regla): primera y última aparición, y mayor ausencia.
  - **Vínculos sin confirmar** con otras fichas nombradas en la misma frase 2 o más veces, con cita. Se calculan con las menciones que ya tenían las demás fichas. Solo se segmentan en frases los escritos donde la ficha aparece junto a otra.
  - **Nota del buzón:** dice qué fichas nombra su texto. Una nota larga no se busca como nombre.
  - **Aviso de texto cambiado:** cuántos escritos cambiaron desde la última lectura completa. Las demás propuestas del libro se ponen al día con «Leer libro».
  - **Al renombrar, fusionar o borrar,** se retiran los vínculos propuestos que dependían de esa ficha y nadie había tocado. Lo descartado sigue descartado mientras las frases citadas no cambien.
  - El texto plegado de cada escrito se guarda en memoria por (escrito, hash), con un máximo de 400 escritos, así que un escrito intacto no se vuelve a plegar.
- **Medición** (libro sintético de 97.130 palabras en 40 capítulos, SQLite local):

  | Operación | Tiempo | Consultas | Resultado |
  |---|---|---|---|
  | Lectura completa | 12,9 s | — | — |
  | Crear una ficha sin menciones | 0,6 s | 22 | 0 menciones |
  | Crear «Olga» | 1,0 s | 51 | 265 menciones y 9 vínculos |
  | Crear «carta» | 1,1 s | 45 | 4.499 menciones |
  | Renombrar | 1,0 s | 54 | — |

  Antes del INSERT por lotes, crear «carta» costaba 2,5 s y 4.546 consultas. En ningún caso se lanza la lectura completa.
- **Refresco en pantalla** (`lib/atlas/revision.js`):
  - Cada libro tiene una sola revisión compartida. Cada cambio enviado por `atlasApi` (crear, editar, fusionar, confirmar, descartar, borrar, colocar, buzón, hallazgos, huérfanos, deshacer) la sube.
  - Portada, Fichas, Relaciones, Cronología, Resonancias, Huella, Hallazgos, la ficha abierta y el cajón del editor recargan lo que muestran, sin recargar la página.
  - Otras pestañas del navegador se enteran por un BroadcastChannel.
  - Las lecturas que coinciden en la misma revisión comparten una sola petición; un fallo no se guarda.
  - El buzón muestra lo que encontró: menciones, capítulos, vínculos y fichas que nombra.
- **Pruebas:**
  - `test_atlas_propagacion.py` (6; 5 fallaban sin el cambio).
  - `revision.test.jsx` (4; 3 fallaban).
  - pytest completo: 474 pasan y 6 se omiten. vitest: 326 de 326. Build correcto.
- **Fuera de este bloque:**
  - Editar el texto de un capítulo no propaga al momento: eso sigue siendo cosa de «Leer libro» o del análisis en segundo plano.
  - Los temas y motivos de la prosa no se recalculan al crear una ficha.
  - El estado optimista (mostrar el cambio antes de que responda el servidor) solo está en las listas que ya lo tenían.

## Bloque 5: lógica narrativa, figuras sin nombre y cronología viva (8 de diciembre de 2026)

- **Figuras sin nombre** (`services/atlas/roles.py` y `services/atlas_roles.py`, etapa final de «Leer libro»):
  - **Qué es una figura sin nombre.** Artículo + sustantivo en minúscula que actúa como sujeto: le sigue un verbo en tercera persona o un verbo de habla está justo delante. Para proponerla hacen falta:
    - 3 o más usos como sujeto si el sustantivo es de la lista de personas, o 2 o más junto a un verbo de habla si no lo es;
    - aparición en 2 o más párrafos.
    - Las cosas que «actúan» («la puerta se abrió») no llegan.
  - **Cruce con fichas tuyas.** Se miran tus fichas de personaje, sin asignar o semilla que aún no tienen menciones (una «Fia» que el texto no escribe). Se ordenan por señales:
    - tus notas dicen la palabra (+3);
    - el género del artículo concuerda con el final del nombre (+1);
    - es personaje o semilla (+1).
    Con 2 puntos o más se crea el hallazgo `posible_misma_entidad`, con conteo, regla y citas.
  - «Vincular» añade el rol como otro nombre de la ficha (queda en el historial y se puede deshacer) y la vuelve a buscar en el texto al momento. Lo descartado no vuelve.
  - Sin ficha candidata, la figura se propone como ficha de personaje sin nombre, sin confirmar.
- **Lo que une un arco** (`atlas_graph.arc_detail` / `arc_logic`, método regla). Además de distancia, intensidad y citas:
  - co-presencia en la misma escena (el mismo párrafo) en los dos tramos;
  - diálogo en los dos tramos;
  - mismo estado o cambio de estado según un léxico declarado (sueño, trance, recuerdo, ausencia, muerte) en los párrafos donde se le nombra;
  - referencias indirectas (por otro nombre o un rol vinculado).
  - También dice quién interviene en cada tramo. Si no hay condiciones, lo dice.
- **Relaciones sin ruido** (`atlas_graph.noise_reason`). Del dibujo se omiten las propuestas sin confirmar que son:
  - sustantivos cotidianos de una lista declarada;
  - frases de más de 4 palabras o con un verbo conjugado;
  - palabras presentes en el 80 % o más de los capítulos sin concentrarse.
  En un poemario solo se omiten las frases largas. Lo tuyo, lo confirmado y los hitos de la lectura nunca se omiten. La vista dice cuántos candidatos se omitieron y por qué, y deja verlos. El anillo alrededor del nodo elegido muestra vecinos y tipos; las frases quedan en el panel.
- **Cronología viva:**
  - Al terminar «Leer libro», todas las vistas se recargan.
  - Si la lectura termina en segundo plano o en otra pestaña, la portada lo nota: pregunta el resumen al volver a la ventana y cada minuto, y si hay una lectura nueva terminada, recarga.
  - Los hitos del autor, futuros y fijados, siguen intactos tras varias lecturas, sin duplicados y en su posición.
- Además, los sustantivos de persona («mujer», «viejo») ya no se proponen como motivos de la prosa. Dos fichas que nombran las mismas palabras («la mujer» y «mujer») no cuentan como vínculo.
- **Pruebas:**
  - `test_atlas_bloque5.py` (6; 4 fallaban sin el cambio). Las 2 que ya pasaban son la regla pura de roles, que es nueva, y la de los hitos del autor, que protege algo que ya funcionaba.
  - `bloque5.test.jsx` (4; 3 fallaban).
  - pytest completo: 480 pasan y 6 se omiten. vitest: 330 de 330. Build correcto.
- **Fuera de este bloque:**
  - Los estados se atribuyen por párrafo, no por sujeto: si otra ficha recuerda en el mismo párrafo, cuenta.
  - Los pronombres no se resuelven.
  - El cruce figura-ficha no lee rasgos más allá de tus notas.

## Bloque A: codificar desde la máquina de escribir, editar en el sitio, menús propios y tabla de cruce (9 de diciembre de 2026)

- **Panel del Atlas en la máquina** (`AtlasDrawer.jsx`, `drawer.css`):
  - Se abre solo cuando el autor lo pide (botón o Ctrl+Mayús+A); el modo enfoque no lo abre.
  - Tiene la estética de observatorio propia y acotada a `.atlas-drawer`. A la máquina no le llega ninguna regla: una prueba revisa cada selector de `atlas.css` y `drawer.css`.
  - Pestañas:
    - **Capítulo:** fichas nombradas aquí, semillas y resaltado opcional.
    - **Fichas:** por categoría, con buscador; sus citas saltan al pasaje.
    - **Citas de este escrito:** las ancladas por el autor.
    - **Notas.**
    - Debajo, el buzón ampliado de siempre.
- **Marcar una selección** (`CodeStrip`):
  - Con el panel abierto, la hoja (de texto plano o con formato, con las mismas posiciones del texto) le pasa lo seleccionado.
  - Una tira lo marca como Personaje, Hito, Lugar, Tema, Símbolo, Nota o Cita anclada (también con Alt+1…7).
  - Se puede crear una ficha o hito nuevo, con el nombre de la selección ya escrito y editable, anclado al pasaje. O asignarlo a una ficha existente como cita o como otro nombre, eligiéndola con buscador.
  - Antes de marcar se guarda el escrito.
  - El servidor ancla por las palabras vistas: si las posiciones se movieron unos caracteres, busca la aparición más cercana de esas mismas palabras; si no están en el texto guardado, no ancla nada (409).
  - El manuscrito no se toca nunca.
  - Un hito marcado se coloca en la cronología por su cita anclada (`atlas_timeline._milestones`).
- **Edición en el sitio:**
  - **Ficha:** nombre, tipo, etapa y etapa de trabajo propia, notas, otros nombres (añadir o quitar), citas ancladas (anclar una mención, pasar a otra ficha, quitar), relaciones (crear, editar, borrar), unir con otra ficha y borrar con confirmación.
  - **Unir** muestra antes qué se conserva y ahora conserva las notas de la ficha que desaparece, añadidas a las de la que queda. Deshacer las devuelve.
  - **Relaciones:** en el panel de cada nodo se crean, editan o borran indicando origen, destino, tipo (también los propios), dirección, signo y nota.
  - **Cronología:** como antes, más los hitos que llegan desde la máquina.
  - **Historial:** cada cambio con «Deshacer». Ahora también se deshacen las citas (crear, mover, quitar) y los menús.
- **Menús del libro** (`services/atlas_coding.py`):
  - Tipos de relación y etapas de trabajo propios, que se pueden añadir, renombrar u ocultar.
  - Cada uno se apoya en un tipo base de `vocab.json`, que es el que usan el grafo, la cronología, la huella y los hallazgos.
  - Se guardan como JSON en `studio_books.extra["atlas"]`, una columna que ya existía, así que **no hay migración**.
  - Una relación con tipo propio conserva su tipo base en `atlas_relations.type`; la etiqueta se guarda en el mismo JSON.
- **Tabla Fichas × Capítulos** (`GET /table`, `/table/cell`):
  - En cada cruce, menciones más citas ancladas, con su peso en la fila (barra y número, no solo color).
  - Totales por fila y por columna, orden por nombre, total o capítulo.
  - Muestra hasta 60 filas, con «ver más».
  - Al tocar una celda salen sus citas con enlace al pasaje.
  - A 375 px se desplaza en horizontal con la primera columna fija.
- **Pruebas:**
  - `test_atlas_coding.py` (5; 4 fallaban sin el cambio; la de unir ya pasaba en parte y ahora además exige que no se pierdan las notas y que se deshaga).
  - `bloqueA.test.jsx` (11; todas fallaban sin el cambio).
  - Se adaptó `drawer.test.jsx` a las nuevas pestañas.
  - pytest completo: 485 pasan y 6 se omiten. vitest: 341 de 341. Build correcto.
- **Fuera de este bloque:**
  - No hay menú contextual del botón derecho: la tira está en el panel.
  - Las citas ancladas no se marcan en la hoja.
  - Reordenar los tipos propios no tiene interfaz de arrastrar.

## Bloque integral: esquema de codificación, consultas, grupos, métricas y mapa de peso; y Parte 2 (9 de diciembre de 2026)

**Esquema de la codificación:** `docs/atlas-codificacion.md`, comprobado contra el código.

**Parte 1** (commit `aac9a25`):

- **Varios códigos sobre un pasaje y pasajes solapados.** Ya existían: cada cita es una fila de `atlas_evidence` y un memo es una nota anclada.
  - Nuevo: al seleccionar un pasaje, la máquina muestra los códigos que ya lleva.
  - Nuevo: la pestaña Citas agrupa los códigos por pasaje.
- **Una sola cuenta de lugares por ficha** (`atlas_query.places_by_writing`): menciones más citas ancladas; una cita sobre una mención cuenta una vez. La usan la ficha, la Huella, la Tabla y el Peso.
  - Enraizamiento = lugares.
  - Densidad = fichas distintas unidas por relaciones tuyas o confirmadas; aparte, el mismo número contando también las propuestas.
- **Consultas deterministas** (`POST /query`), todas con pasajes, fuerza con su fórmula y método:
  - CO-OCURRE, con el coeficiente c;
  - PROXIMIDAD, a N palabras o menos;
  - SECUENCIA;
  - AUSENCIA;
  - Y/O/NO.
  - Operandos: fichas o grupos. Ámbito: párrafo, escena o capítulo. Se puede filtrar por un grupo de escritos.
- **Grupos y familias** de fichas o escritos, guardados en `studio_books.extra` (sin migración). Filtran en Consultas, Relaciones, Huella, Tabla y Peso.
- **Mapa de peso** (treemap) por categoría, según enraizamiento o densidad, con nombre y valor en cada rectángulo; en el móvil es una lista.

**Parte 2:**

1. **Reglas de continuidad** (`services/atlas_continuity.py`, pestaña Continuidad).
   - Tipos: `debe_aparecer`, `no_debe_aparecer`, `solo_en`, `exclusion`, `junto_a`, `estado` (con palabras), con tramo de capítulos y nota.
   - El contraste es por regla: coincidencias, posibles tensiones con su pasaje y ausencias prolongadas (2 o más capítulos seguidos).
   - Las tensiones y ausencias llegan a Hallazgos como `continuidad`.
   - Editar, desactivar o borrar una regla retira sus hallazgos; lo descartado no vuelve.
   - Las reglas son del autor: quedan en el historial y se pueden deshacer.
2. **Fichas mudas y figuras sin nombre**, con puntos declarados:
   - las notas dicen la palabra (+3);
   - contexto compartido con las notas (hasta +2);
   - la figura aparece con alguien a quien relacionaste con la ficha (hasta +4);
   - estado compartido (+1), género (+1), tipo (+1) y frecuencia (+1).
   Si el género no concuerda, solo cuentan las señales fuertes. Hallazgos muestra el desglose de puntos.
3. **Coherencia:**
   - Las cuentas coinciden en todas las vistas y con todas las variantes: mayúsculas, acentos, plurales, otros nombres y citas ancladas.
   - Los hallazgos se ordenan por gravedad y utilidad.
   - Un conector causal entre fichas de poco peso (menos de 3 lugares, o propuestas de motivo o sin asignar) baja a «dato», lo dice y va al final.
   - La cronología no duplica ni pisa hitos tras codificar y releer.

**Pruebas:**

- Parte 1: `test_atlas_integral.py` (4) e `integral.test.jsx` (7).
- Parte 2: `test_atlas_continuidad.py` (2), `test_atlas_parte2.py` (4) y `parte2.test.jsx` (3).
- Antes del cambio fallaban 4 de 6 de Parte 2 en pytest. Las 2 que ya pasaban (todas las variantes con la misma cuenta, cronología limpia) protegen lo de Parte 1 y el bloque 5.
- pytest completo: 495 pasan y 6 se omiten. vitest: 351 de 351. Build correcto.

**Fuera:** los pronombres; reglas sobre relaciones (no solo sobre fichas); orden personalizado de los hallazgos.

## Ajuste: el Atlas en dos bandas junto a la hoja (9 de diciembre de 2026)

Antes, el botón del Atlas abría un solo panel flotante que tapaba la hoja. Ahora:

- **En pantallas anchas (1100 px o más)** el Atlas se acomoda en tres columnas: panel izquierdo, hoja y panel derecho.
  - La hoja se estrecha y queda centrada en el espacio libre, sin que ningún panel la tape. A 1280 px, con los dos paneles abiertos, la hoja ocupa de 352 a 918 px y los paneles de 16 a 336 y de 934 a 1254.
  - La transición es suave y se desactiva si el sistema pide reducir el movimiento.
  - La hoja conserva su aspecto: solo cambian sus márgenes y su ancho.
- **Paneles:**
  - Cada panel tiene sus propias pestañas: Capítulo, Fichas, Citas y Notas.
  - Un botón abre el otro lado («Abrir a la izquierda» / «Abrir a la derecha») y la X cierra cada panel por separado.
  - El botón del Atlas o Ctrl+Mayús+A abre la última combinación usada; la primera vez, un panel a la derecha.
  - Los lados abiertos y sus pestañas se recuerdan en este navegador (`bt.atlas.sides`).
- **Marcar pasajes:** solo el panel principal (el derecho si está abierto) lleva la tira para marcar y los atajos Alt+1…7 y Esc, así que un pasaje se marca una sola vez. Pulsar en un panel no le quita a la hoja el foco ni la selección.
- **Pantallas estrechas (menos de 1100 px):** un solo panel encima de la hoja, como antes, y la hoja intacta. A 375 px se conserva el cajón inferior.
- **Modo enfoque:** al entrar no aparece ningún panel. Ctrl+Mayús+A los abre ahí si el autor lo pide, y al salir el diseño vuelve a como estaba.

**Archivos:**

- nuevo: `lib/atlas/sides.js`;
- cambiados: `components/atlas/AtlasDrawer.jsx` (lado, pestaña controlada, panel principal), `components/atlas/drawer.css` (paneles acoplados y transición de la hoja), `pages/studio/Editor.jsx`.

**Pruebas:**

- Nueva: `bandas.test.jsx` (8). Falla antes del cambio porque `sides.js` no existía.
- Ajustada: la comprobación de código de `bloqueA.test.jsx`.
- Resultados: vitest 359 de 359, pytest de atlas 168 correctos, build correcto.

**Fuera:** los paneles no se pueden redimensionar arrastrando (miden 320 px). En los paneles solo están las cuatro pestañas de la máquina (Capítulo, Fichas, Citas y Notas); Buzón y Consultas siguen en la página del Atlas. Esc sigue cerrando el panel principal.

## Bloque C (C1–C3, C8, C10) — primera parte, solo motor (9 de diciembre de 2026)

**Hecho en el motor y en la API, con pruebas:**

- **C1:**
  - Subtipos de parentesco sobre la base `parentesco`: progenitor/a, hijo/a, hermano/a, pareja (casados, separados, viudo/a) y tutor/a, más los del autor con su sentido. Viven en los menús (`relationTags`), cada uno con dirección, simetría e inversa; la inversa no se guarda como otra fila.
  - Lectura por reglas del texto, como propuestas con cita: «X, hijo de Y», «X es la hermana de Y», «X, viuda de Y», «X se casó con Y», y el posesivo «su madre, Y» como heurística.
  - Reglas que dan hallazgos: ciclo genealógico, parentescos incompatibles, más de dos progenitores, parejas solapadas, hermanos implícitos, progenitor implícito y edad mínima entre progenitor e hijo/a.
  - Parentescos derivados, calculados al pedirlos y nunca guardados.
  - Generaciones para el árbol.
  - `services/atlas/kinship.py` (puro) y `services/atlas_kin.py`; rutas `/kin`, `/kin/derived/<id>` y `/why/<id>`.
- **C2:**
  - Conectores entre dos frases seguidas del mismo párrafo («Por eso…»), a distancia 1.
  - Cada causa propuesta guarda su cita.
  - Validación: ciclos causales (salvo bucle marcado en `causalLoops`), efecto antes que su causa según la cronología, y hechos clave sin causa o sin consecuencia.
  - «¿Por qué?» distingue lo explícito de lo inferido (cadena con su confianza) y da raíces, sumideros y el camino más largo (`services/atlas_causal.py`).
- **C3:**
  - Marcas nuevas: edades, estaciones, días de la semana, duraciones (que entran en la red temporal), «hacía X que», ciclos y disyunciones.
  - Las disyunciones se listan y dejan un aviso; no se calculan.
  - Restricciones derivadas, no guardadas y con su origen: por causa, por parentesco y por edades.
  - Se propone un bucle intencional cuando una contradicción cae sobre escenas que el texto repite.
  - Los hitos sin ancla dicen qué dato los colocaría.
- **C8:** una forma cercana a una ficha tuya (artículo, plural o género en un sustantivo común) da el hallazgo «vincular_a_ficha» en vez de crear una ficha duplicada.
- **C10:** las pruebas de los hallazgos nuevos llevan los tres tipos de base: `texto` (la cita), `premisa` (con su origen) y `regla` (la regla y su confianza).

**Pruebas:** `tests/test_atlas_bloquec.py` (11), todas nuevas y dependientes del bloque. Incluye el barrido de soberanía. pytest de atlas: 179 correctas.

**Pendiente:**

- Pantallas: Linaje y árbol, «¿Por qué?», origen de las restricciones en la cronología e insignias C10 en la bandeja.
- Mini-corpus con precisión y cobertura.
- Cuenta del cajón de la máquina, que aún muestra menciones y no lugares.
- Vitest y revisión en pantalla.

## Bloque C (C1–C3, C8, C10): completo (9 de diciembre de 2026)

La sección anterior describe el motor (commit `6ce6ea7`). Aquí se cierra el bloque con las pantallas, la cuenta del panel, el corpus de prueba y las pruebas.

### Qué cambió

| | Estado | Dónde se ve |
|---|---|---|
| C1 Linaje | hecho | Pestaña **Linaje**: árbol por generaciones (lista a 375 px, ordenada por generación) y filtro por familia o grupo. Cada vínculo se muestra con su inversa leída desde el otro lado, su base (cita del texto, propuesta o decisión tuya) y sus acciones (Aceptar, Descartar, cambiar el tipo, Borrar), además de la creación a mano. Al abrir a una persona aparecen sus derivados con la cadena de premisas, calculados en ese momento y sin guardar. |
| C2 Causas | hecho | Pestaña **«¿Por qué?»**: causas hacia atrás y consecuencias hacia delante, cada paso con su cita y su conector. Muestra aparte lo explícito y lo inferido (cadena con su confianza), las raíces, los finales y el camino más largo, y permite marcar un bucle a propósito. |
| C3 Tiempo | hecho | **Cronología**: el origen de cada restricción («por causa», «por parentesco», «por edades», «por marca del texto», «decisión tuya»); las derivadas, que ni se guardan ni se fijan solas; las marcas de edad, estación, día, ciclo y duración; las disyunciones con su aviso; y en los hitos sin ancla, qué dato los colocaría. |
| C8 Cuentas | hecho | El panel del Atlas en la máquina de escribir ya cuenta lugares (menciones + citas ancladas, cada lugar una vez), como la ficha, la Huella, la Tabla y el Peso. Antes contaba solo menciones. Una forma cercana a una ficha tuya se propone para vincular, no como ficha nueva. |
| C10 Bases | hecho | Tres insignias que no se confunden (texto, forma y color distintos): «Dato del texto», «Regla · inferencia» y «Decisión tuya». Están en Hallazgos (cita, premisas con su origen, regla con su confianza), Linaje, «¿Por qué?» y Cronología. Lo aceptado o descartado se deshace en Historial. |

### Corpus de prueba

Corpus sintético etiquetado a mano: `services/atlas/corpus.py`, con los resultados en `corpus_c.json`. Las cifras se muestran junto a cada vista. Incluye a propósito casos que las reglas no ven (pronombres, «como» causal, dos personajes antes de un posesivo) y casos que las engañan.

| Método | Acertó / propuso | Precisión | Encontró / casos | Cobertura |
|---|---|---|---|---|
| Parentescos (regla + heurística) | 9 / 9 | 100 % | 9 / 11 | 82 % |
| Causas (en la frase + entre frases seguidas) | 4 / 7 | 57 % | 4 / 6 | 67 % |
| · conector dentro de la frase | 3 / 4 | 75 % | — | — |
| · conector entre frases seguidas | 1 / 3 | 33 % | — | — |
| Marcas de tiempo | 12 / 13 | 92 % | 12 / 13 | 92 % |

La lectura de causas entre frases seguidas es la más débil:
- «Fia llegó tarde. Elías estaba solo. Por eso Ana se quedó.» se lee como Elías → Ana.
- «Por eso, dijo Nilo, …» toma al que habla como efecto.

Por eso esas causas van con una confianza de 0,55 y siempre como propuesta.

### Pruebas nuevas

Todas fallaban sin el cambio:

- `tests/test_atlas_bloquec.py` (13):
  - lectura de parentescos;
  - reglas de linaje;
  - derivados sin guardar;
  - tipos propios;
  - causas entre frases y «¿Por qué?»;
  - ciclos y bucles;
  - efecto antes que causa;
  - marcas de tiempo;
  - restricciones derivadas con su origen;
  - vincular antes que duplicar;
  - barrido de soberanía (sin cita no hay hallazgo, lo fijado no cambia, lo descartado no vuelve, lo derivado no se guarda);
  - corpus al día;
  - coherencia del panel con las demás vistas.
- `lib/atlas/__tests__/bloquec.test.jsx` (6): Linaje, lista en el móvil, «¿Por qué?», bases en la bandeja y orígenes en la cronología.

### Desviaciones

- Los subtipos de parentesco y de causa viven en `relationTags` (los menús del Bloque A), no en una columna nueva. La CHECK de `atlas_relations.type` en Postgres exigiría una migración.
- Los bucles causales intencionales viven en `causalLoops`, en los mismos menús.
- No hace falta ninguna migración.

### Fuera de este bloque

- C4 (estados y atributos por sujeto), C5 (lugares), C6 (pronombres y epítetos), C7 (corpus grande con medidas por género) y C9 (diferencias entre tramos). Los datos de C1–C3 quedan listos para ellos: subtipos por clave, premisas con id de relación y restricciones derivadas con origen.
- Mejorar la lectura de causas entre frases (ignorar verbos de habla, exigir la misma frase sujeto).

## Refinamiento: ajustes 1, 2 y 3 (9 de diciembre de 2026)

Los ajustes 4 («Añadir parte» como escrito) y 5 (nombre del libro en la portada) los lleva otro hilo; aquí no se tocan.

### 1. Filtro por tipo en los selectores de ficha

Un único selector, `components/atlas/CardSelect.jsx`, se usa en todos los sitios donde se elige una ficha que ya existe:

- la tira de marcar de la máquina;
- fusionar;
- origen y destino de una relación;
- pasar una cita a otra ficha;
- Linaje, «¿Por qué?», Continuidad y Consultas.

Primero muestra las fichas del tipo que pide ese lugar y lo dice («solo símbolo»). Tiene un botón «Mostrar todas (N más)» y un buscador, que busca también en los otros nombres.

El mapa contexto → tipos está en `lib/atlas/kinds.js` y usa los tipos base:

| Lugar | Tipos que muestra primero |
|---|---|
| Tira de marcar | el código activo: Personaje → personajes; Hito → hitos; Lugar → lugares; Tema → temas, ideas y conceptos; Símbolo → símbolos; Nota → notas, ideas y sin asignar; Cita anclada → todos |
| Fusionar | el tipo de la ficha que queda |
| Pasar una cita | el tipo de la ficha de la que sale |
| Linaje | personajes |
| Relaciones, «¿Por qué?», Continuidad y Consultas | todos (Consultas, además, con los grupos) |

Los tipos propios del autor son tipos de relación y etapas: se apoyan en un tipo base y no cambian qué tipo puede tener una ficha.

### 2. Cada tipo con sus campos, y una hipótesis de significado para los símbolos

**Campos de cada tipo** (`KIND_FIELDS`, guardados en `attrs` o en `notes`; sin migración):

| Tipo | Campos |
|---|---|
| Símbolo | significado / lectura simbólica |
| Personaje | rol en la historia |
| Lugar | descripción breve y «está dentro de» |
| Hito | fecha y posición en el relato |
| Tema, idea y concepto | formulación |
| Nota | texto |

Salen al crear la ficha desde la tira y en la ficha (`KindFields.jsx`). Un símbolo se puede crear sin cita («Crear sin cita») y las citas se suman después con «Como cita».

**Hipótesis de significado** (`services/atlas_symbols.py`, hallazgo `hipotesis_simbolo`, método estadística, sin confirmar):

- Es una plantilla fija rellenada con datos medidos:
  - lugares y escritos (la cuenta única);
  - las fichas del mismo párrafo (en 2 o más párrafos y en el 30 % o más de los suyos);
  - las palabras que se repiten en sus frases (2 o más veces, sin palabras vacías ni nombres);
  - los estados del léxico declarado.
- Va con citas literales, la regla y su confianza.
- Sin 3 lugares en 2 escritos, o si nada se repite, no se propone nada.
- Al aceptarla, la ficha queda confirmada y la lectura se guarda como sugerencia generada (`attrs.significadoSugerido`), aparte del significado del autor (`attrs.significado`).
- Un símbolo con significado escrito por el autor ya no recibe hipótesis.

### 3. Un solo control de orden en Cronología

`OrderControl` sustituye a:

- el formulario «Colocar» de cada hito;
- el formulario «Nuevo orden»;
- el selector «Cambiar la relación» de cada orden guardado.

Tiene un conmutador «Relato · orden del libro» | «Historia · orden del tiempo». Coloca al inicio, al final, antes, después, a la vez o en la posición N. En la historia, además, crea una relación precisa (días, ciclo).

El botón «Colocar» de cada hito y el botón «Editar el orden» de cada orden guardado abren ese mismo control. Confirmar, descartar y borrar siguen en cada fila. A 375 px los campos del control pasan a la línea siguiente.

### Pruebas

Todas fallan sin el cambio:

- `tests/test_atlas_refinamiento.py` (4): la plantilla con sus datos y citas literales; silencio sin base; aceptar como sugerencia sin tocar el significado del autor; lo descartado no vuelve.
- `lib/atlas/__tests__/refinamiento.test.jsx` (8): el filtro en la tira, el mapa de contextos, ningún selector fuera del componente único, los campos por tipo, la lectura sugerida aparte y el control único.
- Se adaptaron al control único `bloque3.test.jsx` y `narrative.test.jsx`.

### Fuera

Los ajustes 4 y 5, el buzón (que conserva su formulario libre) y el filtro por tipo en las vistas que ya filtraban por categoría (Fichas, Huella).

## Familias semánticas en el motor local (10 dic 2026)

Sin Gemini, sin red, sin migración (viven en `studio_books.extra["atlas"]["families"]`, como los grupos y las reglas: se editan por `PUT /config`, quedan en Historial y se deshacen).

- **La familia es de la autora**: término canónico, variantes, campo semántico, «no confundir con», fichas (de cualquier tipo) y grupos de fichas. El motor nunca la escribe ni toca una ficha: `locked`, `author_fields`, notas y atributos quedan como estaban, y el manuscrito no se lee más que para cruzar.
- **Cruce** (`services/atlas/semantic.py`, `services/atlas_families.py`): cada lugar del texto devuelve `termino_texto`, `familia` / `termino_canonico`, `tipo_coincidencia` (`exacta` | `variante_morfologica` | `campo_semantico`) y la cita exacta (`cita`, `citaStart`/`citaEnd` la recortan del escrito). Raíz léxica por reglas (plural, género, diminutivos y unas terminaciones derivativas; mínimo 5 letras de raíz: casa y caso no se encuentran; las confusiones como puerta/puerto se excluyen en «no confundir con»).
- **Umbral**: se ignoran los términos de menos de 3 letras, las palabras vacías y los conectores (y la familia lo dice); un término de campo solo cuenta en un párrafo con 2 o más términos distintos de la familia; uno que llena más del 30 % de los párrafos de un libro largo es un conector, no un campo; una familia propone algo desde 2 lugares en 2 párrafos.
- **Vistas**: Huella (una fila por familia, por capítulo, con sus palabras y una cita), Resonancias (arcos `familia` con las palabras y la cita de cada extremo), Relaciones (relación `coaparece` sin confirmar con etiqueta «familia «…»» + hallazgo `familia_relacion`: dos fichas de la misma familia, o una ficha nombrada en 2 o más párrafos donde habla la familia de otra), hallazgo `familia_huella` (la familia habla en capítulos donde su ficha no se nombra) y Consultas (`f:<clave>` como operando).
- **Todo lo inferido** nace `generated_unconfirmed`, método regla; «Aceptar» confirma la relación por las mismas funciones de siempre. Pestaña **Familias** con el editor y «Sugerir borrador» desde una ficha (estadística sobre el propio libro; no se guarda hasta que la autora lo guarda).
- Pruebas: `tests/test_atlas_familias.py` (16) y `lib/atlas/__tests__/familias.test.jsx` (13).
