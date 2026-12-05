# Poesía, fase 2: plan

Escrito para ejecutarse sin aprobación previa; se revisa después. Rama `poesia-fase2`.
Las desviaciones y los resultados se anotan al final.

## Comprobado en vivo (5-12-2026)

| Fuente | Resultado | Decisión |
|---|---|---|
| Gutendex | Las búsquedas filtradas dan 503 o no responden; su autor pide alojarlo uno mismo | No se usa |
| Gutenberg, catálogo CSV (5,6 MB, semanal) y espejo `gutenberg.pglaf.org` | Responden; la web principal prohíbe robots, los espejos y los catálogos son la vía prevista | Índice propio desde el CSV; textos desde el espejo, bajo demanda |
| Cervantes (SPARQL) | Bloqueado por un control anti-bots (403 / Cloudflare) y sin licencia abierta declarada | No se consulta ni se rodea. Solo enlace al autor con su identificador de Wikidata (P2799) |
| Wikisource `pt`, `it`, `ca`, `la` | API disponible, con categorías de poesía | Se añaden |
| Wikidata | Disponible | Idiomas y países de los autores de Gutenberg; poetas nuevos verificados |
| DISCO (sonetos en español, CC BY 4.0) | Disponible en GitHub | **Propuesta**, no se integra |
| Biblioteca Digital Hispánica / datos.bne.es | El punto SPARQL devuelve una página web, no datos | **Propuesta** pendiente de confirmar acceso |
| Internet Archive | La consulta avanzada probada no devolvió resultados utilizables; texto de OCR | **No recomendado** |

## Derechos (regla de entrada para lo nuevo)

Un texto de una fuente nueva solo entra si es libre **en Colombia** (vida + 80: autor y
traductor fallecidos en 1945 o antes) y además en la jurisdicción del lector. Con cualquier
duda queda fuera y se cuenta: sin fecha de muerte, varios autores o «Various», traducción
sin traductor identificado, idioma del libro que no consta entre los del autor, editor o
prologuista protegido o sin fechas, libro marcado como con derechos.
Solo se guarda en disco el texto que es libre en todas las jurisdicciones.

## Trabajo

1. **Catálogo de Gutenberg**: `backend/scripts/build_gutenberg_catalog.py` genera
   `services/poetry/data/gutenberg_catalog.json` (es, pt, it, fr, de, ca, gl, en).
2. **Separador de poemas** (`services/poetry/gutenberg.py`): HTML primero, texto plano como
   respaldo; títulos, estrofas y sangrías; sin cabecera, licencia, notas ni prólogos.
3. **API**: poemarios (lista, índice, anterior y siguiente) y poemas `pg.*`.
4. **Índice local** (`poetry_index.db` en la carpeta de datos), deduplicado entre fuentes.
5. **Forma estimada** (soneto, romance, haiku, verso libre) y filtros por forma, época, país
   e idioma.
6. **Wikisource** en cuatro idiomas más.
7. **Poetas** nuevos, solo con identificador Q verificado; enlace a Cervantes.
8. **Interfaz**: poemarios, navegación, filtros, colecciones y fuente siempre visible.
9. Tests offline con fragmentos grabados, README y resumen.

Sin dependencias nuevas, sin migraciones aplicadas, sin push ni despliegue.
