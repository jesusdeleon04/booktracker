# Atlas narrativo · esquema de la codificación

Estado: `main`, 9 de diciembre de 2026 (Bloque integral). Este documento describe cómo funciona hoy; cada afirmación remite al archivo donde se comprueba.

Las leyes que gobiernan todo lo que sigue:

- El manuscrito no se toca nunca. Codificar es anclar.
- Lo que escribe o confirma el autor es suyo: `author_written` o `generated_confirmed`, `locked` y `author_fields`.
- Lo que propone el Atlas nace `generated_unconfirmed`, con método (`regla`, `estadistica`, `heuristica` o `modelo`) y cita.
- Todo es local y todo cambio del autor queda en `atlas_changes`, con deshacer.

## 1. La unidad mínima: el lugar de una ficha en el texto

Una ficha está en el texto de dos maneras. Ninguna copia ni modifica el escrito: las dos apuntan a él por posición.

| | Mención automática | Pasaje anclado (cita) |
|---|---|---|
| Tabla | `atlas_mentions` (`atlas_models.AtlasMention`) | `atlas_evidence` (`atlas_models.AtlasEvidence`) |
| Quién la crea | El motor, por regla: nombre y otros nombres de la ficha, sin acentos ni mayúsculas, palabra completa, plurales y tratamientos (`services/atlas/text.Matcher`) | El autor: desde la tira de marcar de la máquina, desde la ficha («Anclar» una mención) o por la API |
| Campos | `entity_id`, `alias_id`, `writing_id`, `item_id`, `writing_version`, `start_pos`, `end_pos`, `quote` (la frase, recortada), `method` = `regla` | `entity_id` / `relation_id` / `order_id`, `writing_id`, `item_id`, `writing_version`, `start_pos`, `end_pos`, `quote` (el texto exacto del pasaje), `origin` = `author_written`, `sync_state` |
| Si el texto cambia | Se recalcula en la siguiente lectura o al momento al tocar la ficha (`services/atlas_scan.py`) | `services/atlas_sync.py` la reancla o la marca: `ref_altered` (el pasaje cambió), `ref_trashed`, `orphan`, `out_of_book`. Pasa a la bandeja de Huérfanos y nunca se borra sola |

Cómo se ancla (`atlas_sync._anchor`):

- La máquina envía `writingId`, `start`, `end` y las palabras que vio (`quote`).
- Si en el texto guardado esas palabras no están exactamente en esa posición, se usa su aparición más cercana.
- Si no están en el texto guardado, no se ancla nada (409).
- Antes de marcar, la máquina guarda el escrito.

**Varios códigos y pasajes solapados: sí, sin duplicar texto.**

- Cada cita es una fila propia. El mismo pasaje (mismos `writing_id`, `start` y `end`) puede tener tantas filas como fichas: un hito de Cronología, una cita de Aedo, una referencia de Fia y un memo.
- Los pasajes pueden solaparse (7–11 dentro de 0–28).
- Un memo es una ficha de tipo `nota` anclada al pasaje: su texto va en las notas de la ficha, no en el manuscrito.
- En la máquina, al seleccionar un pasaje se ven los códigos que ya lleva, incluidos los solapados (`AtlasDrawer.CodeStrip`), y la pestaña Citas los agrupa por pasaje (`byPassage`).
- Lo comprueba `test_atlas_integral.test_one_passage_can_carry_several_codes_and_a_memo`.

Qué ya existía y qué cambió:

- Ya existían las citas, varias por pasaje y solapadas, sin límite.
- Bloque A: anclar por las palabras vistas, mover una cita a otra ficha, quitarla y deshacer las dos cosas.
- Bloque integral: ver y agrupar los códigos de un pasaje.

## 2. Códigos: las categorías base, tus tipos y tus grupos

**Tipos base** (`backend/services/atlas/vocab.json → entity_kind`): `personaje`, `lugar`, `tema`, `simbolo`, `nota`, `hito`, `idea`, `concepto`, `sin_asignar`. Los motores (grafo, cronología, huella, hallazgos, resonancias) solo conocen estos tipos.

**Las 7 categorías de la portada** (`frontend/src/lib/atlas/sky.js → CATEGORIES`) agrupan esos tipos así:

| Categoría | Tipos que reúne |
|---|---|
| Personajes | `personaje` |
| Relaciones | las relaciones, no fichas |
| Cronología | `hito` |
| Lugares | `lugar` |
| Temas | `tema`, `idea`, `concepto` |
| Notas | `nota`, `sin_asignar` |
| Símbolos | `simbolo` |

La verdad sobre «Ideas»: no es una categoría propia. `idea` es un tipo de ficha que se muestra dentro de **Temas**.

**Lo que añade el autor, sin tocar los tipos base.** Se guarda en `studio_books.extra["atlas"]`, una columna JSON que ya existía, así que no hace falta migración (`services/atlas_coding.py`):

- `relationTypes`: tipos de relación propios. Cada uno tiene `key`, `label` y `base`; `base` es uno de los 10 tipos de `relation_type`, que es el que guarda `atlas_relations.type`, así que los motores no cambian. También llevan `directed` y `hidden`. La etiqueta propia de cada relación va en `relationTags` (id de la relación → key).
- `stages`: etapas de trabajo propias, cada una apoyada en una etapa base. La de cada ficha se guarda en `attrs.etapaTrabajo`.
- `groups`: grupos o familias, con `key`, `label`, `type` («fichas» o «escritos»), `members` (ids de este libro) y `hidden`. Se pueden usar como filtro en Consultas (como operando «g:clave» o como «Solo en» para escritos), Relaciones, Huella, Tabla y Mapa de peso.

Cada cambio de menús queda en `atlas_changes` (`target` = `config`) y se puede deshacer.

## 3. Las dos métricas de cada ficha

Una sola fuente de verdad: `services/atlas_query.places_by_writing`. De ella leen la ficha (`presence`), la Huella (`/footprint`), la Tabla (`/table`) y el Mapa de peso, así que las cuatro dan los mismos números (`test_grounded_and_density_are_the_same_count_in_every_view`).

**Enraizamiento** (cuánto texto sostiene la ficha):

```
enraizamiento = |lugares|
lugares       = menciones (regla) ∪ pasajes anclados por el autor
                (un pasaje anclado que contiene una mención de la misma ficha cuenta una sola vez)
escritos      = escritos con al menos un lugar
```

La API (`GET /entities`, campo `presence`) devuelve:

- `mentions` y `anchored`, el desglose;
- `grounded`, el enraizamiento;
- `writings` y `of`, que dan «en N de M escritos».

**Densidad** (cuánto pesa la ficha en la red):

```
densidad      = |{ fichas distintas unidas a esta por una relación escrita o confirmada por el autor }|
densidadTotal = lo mismo contando también las propuestas sin confirmar del Atlas
```

Es el grado sin repeticiones: dos relaciones con la misma ficha cuentan una vez. La API la devuelve como `presence.density` y `presence.densityAll`.

Ambas se calculan en `atlas_query.metrics`, con consultas agrupadas: ninguna consulta por ficha.

## 4. Propagación a las vistas

```
 autor ─┬─ marca un pasaje (máquina) ─────► POST /entities/:id/evidence   ┐
        ├─ crea / renombra una ficha ─────► POST|PATCH /entities          │  servidor
        ├─ otro nombre, separar, unir ────► /aliases, /split, /merge      │  ─ guarda (author_written, atlas_changes)
        ├─ edita una relación ────────────► POST|PATCH|DELETE /relations  │  ─ atlas_scan: busca SOLO esa ficha en el texto
        ├─ coloca un hito ────────────────► POST /entities/:id/place      │    (menciones, huella, vínculos sin confirmar;
        └─ Leer libro ────────────────────► run: plan → nombres → menciones│     texto plegado en caché por hash; sin
                                              → sync → grafo → cronología │     releer capítulos intactos)
                                              → hallazgos → figuras       ┘
                                      │
                                      ▼
            frontend/src/lib/atlas/api.js: cada cambio, al responder el servidor,
            llama a bump(libro) en lib/atlas/revision.js
                                      │
                       ┌──────────────┴──────────────┐
                       ▼                             ▼
     revisión del libro +1 (useSyncExternalStore)   BroadcastChannel → otras pestañas
                       │
     cada vista la tiene en sus dependencias y relee lo suyo (las lecturas simultáneas
     comparten una sola petición):
       Portada · Fichas · ficha abierta · Relaciones (nodos, tipos, densidad)
       · Cronología (también los hitos marcados desde el texto) · Resonancias · Huella
       · Tabla · Peso · Consultas (al volver a consultar) · Hallazgos · Historial
       · panel del Atlas en la máquina
```

Además, si una lectura termina en segundo plano o en otra pestaña, la portada lo nota al volver la ventana y cada minuto (`summary.lastRun`) y sube la revisión.

## 5. Consultas (Query)

`POST /query` (`services/atlas_query.py`) consulta los lugares de las fichas. Es determinista y no guarda nada. Cada resultado trae los pasajes exactos, con enlace al pasaje, la fuerza con su fórmula y el método `regla`.

| Consulta | Qué devuelve | Fuerza |
|---|---|---|
| CO-OCURRE | unidades (párrafo / escena / capítulo) donde están A y B | coeficiente c = n∩ / (nA + nB − n∩) |
| PROXIMIDAD | lugares de A con un lugar de B a ≤ N palabras | por par: 1 − d / (N + 1); global: pares / min(lugares de A, lugares de B) |
| SECUENCIA | unidades donde A aparece antes que B | unidades con A antes / unidades con los dos |
| AUSENCIA | unidades con A y sin B | unidades sin B / unidades de A |
| Y / O / NO | unidades que cumplen la expresión, evaluada de izquierda a derecha | unidades que la cumplen / unidades con algún término |

Cada operando es una ficha o un grupo de fichas («g:clave»). Con «Solo en» se limita a un grupo de escritos.

## 6. Qué haría falta para ir más lejos (no aplicado)

Nada de lo anterior necesita migración. Si algún día los grupos o los memos necesitaran consultas SQL directas, por ejemplo con miles de miembros, harían falta tablas propias; nada de esto está aplicado:

```sql
create table atlas_groups (id serial primary key, user_id int not null, book_id int not null, key varchar(30) not null,
  label varchar(40) not null, type varchar(10) not null check (type in ('fichas','escritos')), hidden boolean default false,
  unique (book_id, key));
create table atlas_group_members (group_id int references atlas_groups(id) on delete cascade, member_id int not null,
  primary key (group_id, member_id));
```
