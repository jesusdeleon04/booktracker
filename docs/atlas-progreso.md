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
| 4 | Grafo y equivalencias: coaparición G², causales, posibles alias con union-find restringido, puentes, k-cores, desapariciones, Resonancias | este commit (ver `git log`) | 411 pasan, 6 omitidos (4 min 40 s) |

**Siguiente fase pendiente:** la que sigue a la última fila de la tabla.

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
