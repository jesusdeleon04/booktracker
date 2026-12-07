# Contrato del Atlas con los libros del Estudio

Qué puede dar por cierto el Atlas (personajes, lugares, línea temporal…) sobre cómo se guardan los libros, y qué no debe hacer. Es un contrato de datos: si algo de aquí cambia, cambia primero este documento.

## 1. Tres identificadores estables

| Qué | Dónde vive | Identificador |
|---|---|---|
| **Libro** | `studio_categories` (lo que antes se llamaba «categoría») | `studio_categories.id` |
| **Elemento del libro** (parte, capítulo, escena, sección, pieza editorial) | `book_items` | `book_items.id` |
| **Escrito** | `studio_writings` | `studio_writings.id` |

- Los tres son enteros autonuméricos que **no se reutilizan** mientras exista la fila.
- Crear un libro es crear una fila de `studio_categories`: el libro y la categoría son lo mismo y comparten id. La ficha del libro (`studio_books`) cuelga de él (1 a 1, se crea al primer guardado) y **no** tiene identificador propio al que anclarse: el ancla es el id del libro.
- **Mover un escrito de libro no cambia su id.** Lo que cambia es `studio_writings.category_id`.
- Un escrito puede aparecer en varios libros: en uno es «propio» (`category_id` = ese libro) y en los demás va como **invitado**, por referencia (una fila de `book_items` con `kind = 'writing'` y su `writing_id`). Un escrito sin libro (`category_id` NULL) es un escrito **suelto**.
- El id de un elemento se conserva al reordenar o renombrar. Se pierde solo si la persona lo quita de la estructura o borra el libro o el escrito.

## 2. Estructura del libro (`book_items`)

- `book_id` → libro. `parent_id` → elemento padre (NULL en el primer nivel). Árbol de **3 niveles como máximo** (parte → capítulo → escena). El límite lo comprueba el servidor al guardar la estructura; **la base de datos no lo impone**, así que el Atlas no debe suponerlo en consultas recursivas: que corte por profundidad y por ciclos.
- `kind`: `writing` (hoja: apunta a un escrito), `section` (agrupa hijos), `matter` (pieza editorial: dedicatoria, epígrafe, prólogo…). **Cualquier otro valor debe ignorarse sin fallar**; versiones futuras pueden añadir tipos.
- Orden de lectura: `position` dentro de cada padre, luego `id`. `included = false` deja fuera ese elemento y todo lo que cuelga de él.
- Un libro **sin filas** en `book_items` sigue en el modo antiguo: orden en la ficha (`studio_books.chapters`, JSON) y escritos propios al final. El paso a `book_items` ocurre la primera vez que la persona guarda la estructura; no hay relleno masivo al arrancar. El Atlas debe leer la estructura a través de la API (`GET /api/studio/books/<id>`, campo `items` o `null`; y `chapters`, la lista plana siempre presente), no directamente del JSON antiguo.

### Guardar solo la estructura (taller del libro, E3/E4)

- `PUT /api/studio/books/<id>/structure` con `{items, baseVersion}` (y su gemela `/api/studio/categories/<id>/structure`) cambia **solo** el árbol: orden, anidado, `included`, títulos de sección y `extra` de cada elemento. No lee ni toca el título, los preliminares, la portada ni nada más de la ficha. Sube `studio_books.version` igual que la ficha completa.
- `baseVersion` es obligatorio: si no coincide, 409 con la ficha actual (`sheet`, árbol incluido). Nunca hay una escritura a ciegas.
- **Reordenar, mover de parte, sangrar o sacar no cambia ningún id**: ni `book_items.id` ni `writing_id`. Un elemento solo pierde su id si se quita del índice (y entonces sus anclas de elemento caen en cascada, como dice §5).
- Quitar un escrito del índice **no lo borra**. Si es propio del libro queda «sin colocar» (campo `unplaced` de la ficha) y se sigue leyendo al final del libro hasta que vuelva a tener sitio. Un invitado quitado deja de estar en el libro (su escrito sigue en el suyo).
- Profundidad 4 → 422. Un escrito repetido aparece una sola vez (gana el primer sitio). Un escrito de otra persona, o que no existe → 404 (la misma respuesta: nunca se confirma que un id exista). Los permisos del Estudio viven en `services/studio_access.py`.
- Las filas de `book_items` de un tipo que este código no conoce **sobreviven** a un guardado de la estructura.

### Lo que la ficha devuelve además (sin cambios de esquema)

- Cada nodo lleva su `extra` tal cual está guardado; quien guarda el árbol lo devuelve igual, así que las claves del Atlas no se pierden al reordenar.
- `excerpt` por escrito: el principio del texto (≈140 caracteres, sin las líneas de imagen o audio), leído de los primeros 600 caracteres del escrito, nunca del texto entero. Es un dato derivado: no se guarda.
- `unplaced`: los escritos propios del libro que no están en el árbol (`[]` mientras el libro sigue en el modo antiguo).

### Etiquetas por nivel (derivadas, nunca guardadas)

La interfaz llama a cada elemento según dónde está, no según algo guardado: una sección en el nivel 1 es una **Parte**; una sección en el nivel 2 es un **Capítulo**; un escrito en el nivel 1 o 2 es un **Capítulo**; un escrito en el nivel 3 es una **Escena**. El Atlas no debe guardar ni esperar esas etiquetas: se calculan con `kind` y la profundidad.

## 3. Campos reservados

- `studio_books.extra`, `book_items.extra`: JSON en texto, libre para quien lo necesite. **Se lee y se conserva tal cual**: quien no entienda una clave la ignora y no la borra.
- `book_items.extra.summary`: el resumen que la persona escribe para la ficha de un capítulo (hasta 160 caracteres, lo limita la interfaz). Es del escritor: el Atlas puede leerlo, no escribirlo.
- `studio_books.extra.design`: cómo se maqueta el libro (tamaño de página, márgenes, letras, textos de contraportada). Lo escribe solo `PATCH /api/studio/books/<id>/design`. El Atlas puede leerlo, no escribirlo.
- Piezas editoriales (`book_items.kind = 'matter'`): `matter_kind` incluye `credits` y `other`. Como siempre, un valor desconocido se ignora.
- `studio_books.extra.meta`: descripción, etiquetas, colaboradores y meta de palabras del libro (solo vía `PATCH /api/studio/books/<id>/meta`). El Atlas lo lee, no lo escribe.
- Ediciones (`book_editions`) son copias congeladas: **no son un ancla**. Las versiones de un escrito (`writing_snapshots`) tampoco: el Atlas se ancla al escrito y a `studio_writings.version`, nunca a una versión guardada. Restaurar una versión es una edición normal del texto (sube `version`).
- `studio_books.work_id`: reservado para agrupar libros en una obra mayor. Hoy siempre NULL.
- `studio_books.kind` (novela, poemario…), `studio_books.state` (idea, escribiendo, revisando, terminado).
- `studio_writings.kind` (poema, cuento, ensayo…), `studio_writings.tags` (JSON, lista de etiquetas), `studio_writings.status` (`draft` | `revised` | `final`).

## 4. Lo que el Atlas no hace

- **No escribe dentro del texto de los escritos.** Ni marcas, ni menciones incrustadas. El texto es del escritor. Tampoco lo hace el taller del libro: reordenar o resumir nunca toca `studio_writings.content`. La revisión (ortografía, puntuación y estilo) no deja marcas en el texto: los subrayados son una capa aparte en la pantalla, y el texto solo cambia cuando la persona acepta una sugerencia, como cualquier otra edición del editor. La revisión (ortografía, puntuación y estilo) no deja marcas en el texto: los subrayados son una capa aparte en la pantalla, y el texto solo cambia cuando la persona acepta una sugerencia, como cualquier otra edición del editor.
- No guarda nada suyo en `book_items` ni en `studio_books`: usa tablas propias.
- Las menciones, personajes, lugares y cronología del Atlas se anclan con claves foráneas a `book_id`, `writing_id` y, si procede, `item_id` (`book_items.id`), cada una con la política de borrado que corresponda (abajo). Una mención por posición dentro del texto debe llevar además la versión del escrito (`studio_writings.version`, que solo sube al cambiar el texto) para saber si el texto se movió.
- Las copias congeladas (`book_copies`, publicaciones y obsequios) **no son un ancla**: no dependen del estudio y no se modifican nunca desde fuera.

## 5. Qué pasa con las anclas al borrar

| Se borra | Consecuencia en la base | Qué debe hacer el Atlas |
|---|---|---|
| Un escrito | `book_items.writing_id` en cascada: sale de todos los libros | Sus menciones se borran en cascada (`ON DELETE CASCADE` sobre `writing_id`) |
| Un libro | Se borran su ficha y sus `book_items` en cascada; sus escritos propios pasan a sueltos (`category_id` NULL); las publicaciones quedan como copias congeladas (`source_category_id` NULL) | Sus anclas de libro y de elemento se borran en cascada; las de escrito siguen válidas |
| Un elemento (se quita de la estructura) | Se borra el elemento y su subárbol | Anclas de elemento en cascada; las de escrito no cambian |
| Un escrito sale de un libro (pasa a suelto) | Se borra su fila de estructura en ese libro | Ancla de elemento en cascada; ancla de escrito intacta |
| La cuenta | Todo lo anterior, en cascada | Todo lo del Atlas del usuario, en cascada |

## 6. Rutas (por si hace falta nombrarlas)

`/api/studio/books` (lista), `/api/studio/books/<id>` (ficha, estructura), `/api/studio/books/<id>/structure` (solo el árbol), `/api/studio/books/<id>/library` (tus escritos que pueden entrar como invitados: títulos y cifras, nunca el texto), `/api/studio/books/<id>/read` (libro ensamblado), `/api/studio/books/<id>/impact`, `/api/studio/writings/<id>/books`. Las rutas antiguas `/api/studio/categories…` siguen respondiendo y hacen lo mismo; en los cuerpos, `bookId` es el nombre nuevo de `categoryId` y se aceptan ambos.
