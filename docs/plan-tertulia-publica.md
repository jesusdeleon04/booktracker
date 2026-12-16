# Plan: Tertulia pública y poesía en Tertulia

> Nota: `docs/ideas-futuras.md` no existe en el repositorio (ni en ninguna rama). Este plan sale del encargo
> (feed Para ti / Siguiendo, formatos, 5 espacios, descubrimiento no generativo con explicación, perfiles,
> moderación y privacidad, poesía de lectores junto a los clásicos). Si el documento vive en otro sitio, hay que revisarlo contra este plan.

## Lo que ya existía (se construye encima)
- **Backend** (`backend/social_models.py`, `services/social.py`, `routes/social.py`, `publications.py`, `book_publications.py`, `letters.py`, `book_gifts.py`): perfiles (`SocialProfile`), amistad recíproca (`FriendLink`), bloqueos, obsequios, cartas, escritos publicados (`Publication`, audiencia `private|friends`), libros publicados, reacciones discretas e hilos privados lector↔autor.
- **Regla central**: `can_read_publication` / `readable_publications` en `services/social.py`; toda ruta pasa por ellas. Solo funciona con cuentas (`BOOKTRACKER_AUTH=supabase`); en modo local `/api/social/*` responde 403.
- **Frontend**: `pages/social/*` (Correspondencia, Obsequios, Escritos, Libros, Amigos, Avisos, Tu ficha, `lector/:username`), `lib/social.js`, `components/social/*`, PublishDialog.
- **Poesía**: catálogo público (Wikidata/Wikisource/Gutenberg) en `services/poetry`, sin cuentas; `PoetCard`, `PoetList`, `PoetAuthor`.
- **Tablas en Supabase**: solo existen las de `supabase/migrations`; las nuevas se escriben ahí y **no se aplican** sin que el usuario lo pida.

## Decisiones pendientes del usuario (el diseño admite ambas)
| Decisión | Diseño que cabe en las dos opciones | Por defecto |
|---|---|---|
| (a) Seguir directo o con aprobación | Tabla `follows` con `status` (`active`\|`pending`) y `social_profiles.is_private` (apagado). La política vive en el servidor: perfil abierto → `active`; privado → `pending` hasta aprobar. Cambiar de política no exige migración. | Directo; perfil privado opcional |
| (b) Poeta histórico vs. usuario | Campo `kind` (`classic`\|`user`) en la tarjeta de poeta; todo el estilo en `components/poetry/PoetSeal.jsx` + bloque `.poet-seal` de `styles.css`. | «Clásico» + años vs. «Poeta de Lectio» + pluma |

## Fase 1 — seguir, perfiles y poesía de lectores (HECHA)
- `follows` (personas, `active|pending`) y `poet_follows` (poetas clásicos por Q-id); `social_profiles.is_private`.
- `publications.kind` (`escrito|poema`) y `publications.is_public`: un poema público lo lee cualquier lector con cuenta (salvo perfil privado: amigos y seguidores aprobados) y su autor aparece en la lista de poetas con sello «Poeta de Lectio».
- La audiencia `private|friends` **no cambia** (no se toca su CHECK): «público» es un indicador que solo vale con audiencia `friends` y sin retirar.
- Bloquear termina el seguimiento en ambos sentidos. Un lector que no es amigo reacciona, pero no abre hilo con el autor.
- API: `/api/social/follow`, `/following`, `/followers`, `/follow-requests`, `/poet-follows`, `/poets`.
- UI: botón Seguir (ficha, Amigos, poeta clásico), contadores, solicitudes de seguimiento, ajuste «Perfil privado», casilla «Es un poema / mostrarlo en la selección de poesía», lista de poetas con ambos sellos.
- Migración (sin aplicar): `supabase/migrations/20261220120000_tertulia_seguir.sql`; `expected_schema.json` regenerado.

## Fase 2 — feed «Para ti» y «Siguiendo» + formatos (HECHA)
- `GET /api/feed?tab=para-ti|siguiendo` (`services/feed.py`): sin modelo generativo ni caja negra. «Siguiendo» = lo de quien sigues y tus amigos, de más nuevo a más antiguo. «Para ti» = puntuación legible (recencia + sigues al autor + amigo + gustos en común + un poco por reacciones, con penalización para que un autor no llene la página). Cada pieza trae `reasons` («Por qué lo ves»).
- Formatos: `publications.kind` = escrito | poema | reseña | carta mecanografiada | momento de lectura; cualquiera puede ser público (`is_public`). Los poemas públicos además listan al autor entre los poetas.
- La señal de seguir entra en el feed y en las sugerencias de lectores. **Pendiente**: usarla también en `services/poetry/recommend.py` (recomendar poemas de poetas seguidos); se deja para una iteración propia porque ese módulo depende del catálogo externo.

## Fase 3 — cinco espacios, Descubrir y Lectores (HECHA)
- Con cuentas, la barra superior es: Inicio · Descubrir · Lectores · Tertulia · Mi biblioteca, seguidos de Poesía y Estudio (Estadísticas sale de la barra; sigue en Inicio y el perfil). En móvil la barra inferior no cambia (no caben): Lectores se alcanza desde las pestañas de Tertulia.
- `/lectores`: búsqueda, sugerencias con motivo (`GET /api/social/readers/suggested`) y Poetas de Lectio. `/tertulia/feed` es la portada de la Tertulia; Correspondencia sigue en `/tertulia` (la habitación no cambia). Descubrir muestra tres piezas del feed.

## Fase 4 — moderación y privacidad (HECHA)
- Silenciar (`user_mutes`), «No me interesa» (`feed_hides`), denunciar (`reports`, 6 motivos, 20 al día, anónimo para el autor). Tres lectores distintos con denuncias abiertas sacan la publicación de feeds, poetas y lectura pública hasta que alguien la revise (el autor la conserva). Perfil privado y bloqueos ya excluyen de todo.
- Cartas mecanografiadas y momentos de lectura son formatos con su propio aspecto en la tarjeta.
- **Revisión de denuncias**: no hay pantalla de administración; quien administra la base cambia `reports.status` (open → reviewed | dismissed). Para una pantalla hará falta decidir quién es moderador.
- Migraciones nuevas (sin aplicar): `20261220120000_tertulia_seguir.sql`, `20261221120000_tertulia_publica.sql`.

## Cómo se prueba cada fase
`python -m pytest backend/tests`, `npm --prefix frontend test`, `npm run build`; los tests sociales usan cuentas simuladas y SQLite temporal (`backend/tests/test_follows.py`, `test_feed.py`). Capturas en `docs/capturas-tertulia/`.
