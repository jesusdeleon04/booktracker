# Secret Societies (estado)

Grupos privados por invitación dentro de la Tertulia. Diseño en `propuesta.md` y `pantallas.md`.

**Construido (fases 1 y 2):** fundar, invitaciones lacradas, roles (Capitán, Guardianes, Miembros), seudónimos, temas,
el corrillo (chat por temas con sellos, respuestas, anclados; actualización cada 4 s), mesa de lecturas, escribir algo nuevo,
votación secreta del himno (búsqueda de iTunes) y del escudo (imagen), cuaderno de actas, ajustes, salir y disolver.
**Pantallas señaladas pero «pronto»:** antología, biblioteca compartida, sesiones nocturnas, desafíos, cartas entre miembros, debates con bandos.

Decisiones tomadas con las recomendaciones del diseño: máximo 30 miembros, 5 sociedades por persona, votos secretos, seudónimos opcionales,
sin audio todavía, solo Guardianes invitan.

- Backend: `societies_models.py`, `services/societies.py`, `routes/societies.py` (`/api/sociedades`), pruebas en `tests/test_societies.py`.
- Migración `supabase/migrations/20261226120000_societies.sql`: **SIN APLICAR** en ninguna base remota (RLS activado, sin permisos para anon/authenticated).
- Frontend: `frontend/src/pages/societies/`, `frontend/src/lib/societies/` (la lista de objetos de la cueva y sus zonas está en `cave.js`), imagen en `frontend/public/sociedades/cueva.jpg`.
- Probar en local: `BOOKTRACKER_DEV_PAREJA=1 python backend/scripts/dev_pareja.py` y abrir
  `/tertulia/sociedades?devpareja=ana` y, en otra ventana, `...?devpareja=bea`.
