# Booktracker — informe de construcción y plan

Fecha del informe: 6-12-2026. Rama de trabajo: `sala-de-lectura`.

**De dónde sale este informe.** De lo que queda escrito en el repositorio: 40 commits (20-11 a 6-12-2026), `README.md`, `docs/`, las migraciones de `supabase/` y las notas de memoria del proyecto (que recogen lo decidido desde el 17-11). **No he podido leer los chats de claude.ai** (solo veo esta sesión y el repositorio). Si quieres que el informe incluya decisiones tomadas solo allí, pégamelas o expórtalas y las integro.

---

## 1. Qué es

Un cuaderno de lectura y escritura visual y editorial, no un lector de ebooks genérico: biblioteca personal, descubrimiento con recomendaciones explicadas, estadísticas, un estudio de escritura, una biblioteca de poesía, una sala de lectura y una comunidad privada de lectores (la Tertulia). Interfaz y textos en español.

**Stack:** Flask + SQLAlchemy (SQLite en local, Postgres de Supabase en producción) · React 19 + Vite + Tailwind 4 + Motion + Zustand · Supabase (auth, Postgres, Storage) · Render (Docker, plan gratis: 512 MB, 0,1 CPU).

---

## 2. Cómo se ha construido (cronología)

| Etapa | Fecha | Qué se hizo | Evidencia |
| --- | --- | --- | --- |
| 0. Origen | antes del 17-11 | Primera versión «Biblioteca Intelectual Personal» (escritorio, ideas, canvas). Se conserva intacta. | `old_app/bip_v2/` |
| 1. Núcleo + identidad visual | 17–18-11 | Nuevo Booktracker: onboarding, biblioteca, ficha, Descubrir, estadísticas, perfil. Estética derivada de 4 fotografías tuyas (lámpara, papel y tinta, guirnaldas, hora azul). Desde el 18-11 la base local contiene tus datos reales. | memoria; `styles.css` |
| 2. Estudio y poesía | hasta el 20-11 | Writer's Studio (máquina de escribir, guardado sin pérdidas, categorías, portadas). Biblioteca de poesía con Wikisource, PoetryDB, Wikidata y motor de derechos por jurisdicción. Poesía en Supabase con RLS. | commit `BookTracker: biblioteca, estudio, poesía y cuentas con Supabase` |
| 3. Producción | 20–21-11 | Docker en Render (Node 24; `npm install` por el lock desincronizado), modo multiusuario con Google/correo, sesión inválida → login. Esquema `app_data` en Supabase. | 3 commits del 20-11 |
| 4. Tertulia | 21-11 | Amigos, bloqueos, obsequios, cartas inmutables, avisos, escritos publicados, estantería. Seguridad: RLS sin políticas, todo por Flask, 404 uniforme. | `social_models.py`, 14 tests |
| 5. Identidad verbal | 21-11 | Sistema de voces por sección y catálogo central de textos. Propuesta de nombres, **sin renombrar**. | `lib/copy.js`, `docs/identidad-verbal.md` |
| 6. PDF y editor | 23-11 | Descarga de escritos en PDF con cabecera y pie; dos tamaños de letra más. | 2 commits |
| 7. Gustos dinámicos | 5-12 | Un solo perfil de lector para libros y poemas; decaimiento temporal; MMR de variedad; Thompson sampling; eventos por lotes con privacidad y retención. Rama `gustos-dinamicos`. | 5 commits, `evaluate_recs.py` |
| 8. Poesía fase 2 | 5–6-12 | Catálogo Gutenberg (1.754 poemarios libres en Colombia), separador de poemas, índice local, 4 Wikisource más, 174 poetas verificados, forma estimada. Rama `poesia-fase2`. | `docs/poesia-fase2.md` |
| 9. Sala de lectura | 5–6-12 | Lector único `<ReadingRoom>` con adaptadores EPUB (foliate-js), PDF (pdf.js) y Estudio; ediciones; subrayados; subida con validación por contenido; bucket `book-files`. Rama `sala-de-lectura`. | 5 commits |
| 10. Endurecimiento | 6-12 | Migraciones idempotentes y ordenadas; errores de subida con causa real; marcos sin `allow-scripts`; «Borrar mis datos» borra también archivos; `MAX_UPLOAD_MB`; guía de Render. | 5 commits |
| 11. Estudio como editorial | 6-12 | Imágenes y audio en los escritos; categorías como libros (ficha, vista previa, lectura, PDF en navegador, EPUB 3 en servidor validado con epubcheck). | 4 commits |

---

## 3. Cómo se está construyendo ahora (estado a 6-12-2026)

**Rama `sala-de-lectura`, con trabajo sin commitear:** el bloque **Libros en la Tertulia**. Publicar un libro del Estudio (audiencia Privado/Amigos) o enviarlo como obsequio a hasta 10 amigos, como copia congelada con medios y tokens nuevos; descarga PDF/EPUB decidida por el autor (apagada por defecto, el EPUB se impone en servidor, el PDF no puede imponerse). Incluye `book_copies.py`, rutas `book_publications` y `book_gifts`, páginas `Books.jsx`/`BookView.jsx`, 17 tests de backend y uno de frontend, y la migración `20261209120000_libros_tertulia.sql`.

**También sin commitear (laboratorio):** el **Atlas narrativo con IA propia** (`backend/services/atlas/`, `atlas_lab.py`, 19 tests, `docs/atlas-ia-propuesta.md`). Está aislado a propósito: no define modelos, no está registrado en `app.py`, no usa APIs comerciales.

**Estado de producción (Supabase `xoygqiwdvkpysiedeixr`):**

| Migración | Estado |
| --- | --- |
| `poetry_library`, `poetry_tighten_grants`, `app_data`, `tertulia` | Aplicadas (según memoria, 21-11). |
| `tertulia_escritos`, `reader_signals`, `poetry_gutenberg_source`, `book_files` | Alinéadas con el registro el 6-12 según el commit; **compruébalo** antes de dar nada por hecho. |
| `studio_audio`, `studio_books`, `libros_tertulia` | Escritas, **no aplicadas** (el README lo dice). |

Producción tiene usuarios reales, así que todo DDL requiere tu petición expresa.

**Ramas:** `main`, `gustos-dinamicos`, `poesia-fase2`, `sala-de-lectura`. Conviene fusionarlas (ver §4, paso 1): el trabajo de las tres está encadenado.

---

## 4. Cómo se construirá (plan)

Ordenado por dependencia. Lo que ya está documentado como pendiente se cita; lo que propongo yo va marcado *(propuesta)*.

### Paso 1 — Cerrar lo abierto *(propuesta, prioritario)*
1. Commitear en trozos coherentes lo de «Libros en la Tertulia» y el laboratorio del Atlas por separado.
2. Fusionar `gustos-dinamicos`, `poesia-fase2` y `sala-de-lectura` en `main` (revisar conflictos en `README.md` y `copy.js`).
3. Pasar `npm test` completo y una prueba extremo a extremo con el servidor aislado.

### Paso 2 — Aplicar migraciones pendientes (requiere tu OK)
`studio_audio`, `studio_books`, `libros_tertulia`, y verificar las anteriores. Probar la ruta real de Supabase Storage (`book-files`, `studio-audio`): hoy solo se ha probado con un almacén simulado.

### Paso 3 — Deuda de la Sala de lectura (README, «Pendientes»)
- Marcapáginas sincronizados con el servidor (hoy solo en el navegador).
- Migrar `PoemView`, `WritingView` y `LetterView` a la sala.
- Probar MOBI/AZW3/FB2.
- Exportar subrayados al Atlas.

### Paso 4 — Poesía fase 3
- Recorrer y revisar la separación de poemas en los idiomas distintos del español.
- Países de los autores no curados (Wikidata limitó a 1 petición/minuto).
- Evaluar DISCO (≈4.000 sonetos, CC BY 4.0) y datos.bne.es; descartar Internet Archive.
- Que las recomendaciones usen Gutenberg; mencionar Project Gutenberg por nombre en `Privacy.jsx`.
- Revisar el aviso de licencia de Gutenberg al redistribuir texto reformateado.
- Fijar `BOOKTRACKER_CONTACT` (decisión tuya) para subir el límite de Wikimedia de ~10 a ~200 peticiones/min.

### Paso 5 — Atlas narrativo (hoja de ruta de `docs/atlas-ia-propuesta.md`)
| Fase | Qué | Requisito |
| --- | --- | --- |
| 1 | Tablas del Atlas por **migración revisada**, no por `create_all()` | Tu aprobación del esquema |
| 2 | Panel «Revisión del Atlas» en el Estudio (hallazgos por gravedad y método, cronología, grafo) | Fase 1 |
| 3 | Extracción asistida con spaCy (el autor confirma siempre) | Evaluar licencia y precisión |
| 4 | Worker de ML separado (≥ 1 GB) | Servicio nuevo |
| 5 | Evaluación con atlas reales anotados | Datos consentidos |

Principio fijo: determinista en la petición, ML fuera del proceso web, cada hallazgo etiquetado con su método y sin lenguaje de «comprender».

### Paso 6 — Nombre e identidad *(decisión tuya)*
El nombre sigue siendo «Booktracker». Candidatas presentadas: Pliego (recomendada), Marginalia, Lumbre, Palimpsesto, Ex libris, Colofón, Rúbrica, Glosa, Verso, Scriptorium, Mnemósine. La disponibilidad legal no está verificada. Al elegir, hay que cambiar `brand` en `copy.js`, `index.html`, `Privacy.jsx`, el Wordmark, `poemPdf.js`, el README y las plantillas de correo de Supabase.

### Paso 7 — Producción y escala *(propuesta)*
- Disco efímero de Render: el índice de poesía y la caché de EPUB se pierden al reiniciar; valorar disco persistente o mover la caché.
- 512 MB de RAM: ningún modelo de embeddings cabe; mantener el léxico en la web.
- Notificaciones: hoy por sondeo cada 60 s; push sería una fase aparte.
- Mejorar la evaluación de recomendaciones con personas reales (hoy solo lectores sintéticos).

---

## 5. Reglas que han guiado todo el proyecto

1. **Estética como producto.** Cada pantalla reutiliza lámpara, papel y tinta, guirnaldas y hora azul; nada de SaaS genérico.
2. **Honestidad.** Recomendaciones con porqué real; sin títulos inventados; textos de la interfaz que solo afirman lo verificado; los hallazgos del Atlas declaran su método.
3. **Derechos primero.** Ante la duda, el texto queda fuera (Colombia, vida + 80); la API nunca envía texto protegido.
4. **Seguridad en el servidor.** RLS activado sin políticas, acceso solo vía Flask, 404 uniforme, `service_role` jamás en el cliente.
5. **Datos reales intocables.** Tests con bases temporales; producción solo se toca a petición.
6. **Autonomía con informe.** Decidir por criterio, documentar desvíos (`docs/poesia-fase2.md`, «Desvíos» en el README) y señalar lo no verificado.

---

## 6. Riesgos conocidos

- `create_all()` crea tablas en la base a la que apunte `DATABASE_URL` al arrancar (cuidado al registrar modelos nuevos).
- Los marcos de foliate-js se abren con `allow-same-origin` sin `allow-scripts`; hay un parche local al código vendorizado.
- La descarga en PDF de un libro compartido no puede imponerse en el servidor.
- Las rutas de Supabase Storage de subidas y audios no se han probado contra el servicio real.
- La separación automática de poemas puede fallar fuera del español.
