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

## Resultado

### Alcance
- **Gutenberg:** 1.754 libros utilizables desde Colombia, 782 autores. En español, 28 libros y unos
  1.800 poemas (recorridos todos). Los demás idiomas no se han recorrido: sus cifras de poemas se
  desconocen y la calidad de la separación no está revisada.
- **Poetas curados:** 174 (39 nuevos, todos verificados en Wikidata).
- **Wikisource:** cuatro idiomas más (pt, it, ca, la). Se comprobó una página de cada uno.

### Decisiones tomadas sin consultar
1. Índice propio desde el CSV oficial en vez de Gutendex.
2. Textos de Gutenberg bajo demanda desde el espejo `gutenberg.pglaf.org`, con caché.
3. Se muestra el aviso de la licencia de Gutenberg (párrafo 1.E.1) con enlace, en el lector y en el
   PDF. **Dudoso:** el uso de su nombre al redistribuir texto reformateado conviene revisarlo.
4. Fuera los libros con editor o prologuista protegido o sin fechas, y siete que no son verso.
5. «Libre en Colombia» se exige a las fuentes nuevas; las anteriores siguen como estaban.
6. El índice es un SQLite local; no se escribe en la tabla compartida de Supabase.
7. El catálogo (200 KB) va en el repositorio.
8. El poema del día no cambia y las recomendaciones no usan todavía Gutenberg.

### Bloqueos y pendientes
- Cervantes: bloqueado; no se rodeó.
- El servicio de consultas de Wikidata limitó a 1 petición por minuto y falló al pedir países: los
  libros de autores no curados no tienen país, así que el filtro de país cubre solo parte.
- Migración de Supabase sin aplicar.
- La forma solo se estima bien en español; en otros idiomas, solo el soneto con estrofas.
- La deduplicación compara autor y primer verso: versiones con otra primera línea se repiten.
- La búsqueda por el índice solo encuentra lo ya abierto.
- Colecciones: «Sonetos del Siglo de Oro» no muestra poemas hasta que el índice los tenga.
- `Privacy.jsx` no menciona a Project Gutenberg por su nombre (dice «servicios públicos como…»).

### Propuestas (no integradas, requieren aprobación)
| Fuente | A favor | En contra | Licencia |
|---|---|---|---|
| [DISCO](https://github.com/pruizf/disco) | ~4.000 sonetos en español, muchos latinoamericanos del XIX | Ortografía y fechas de cada autor por revisar para Colombia | CC BY 4.0 |
| Biblioteca Digital Hispánica / datos.bne.es | Fondo hispánico enorme | El punto SPARQL no devolvió datos; mayormente imágenes escaneadas | Por confirmar (CC0 o CC BY según la fuente) |
| Internet Archive | Muchísimos libros | Texto de OCR con errores y metadatos de derechos poco fiables | Varía por obra |

### Descargas hechas (26 MB, en la carpeta temporal de la sesión, nada ejecutado)
Catálogo CSV de Gutenberg, 28+ poemarios en español (HTML y texto) y 6 de muestra del espejo
oficial; autores de Gutenberg en Wikidata; páginas de muestra de Wikisource.
