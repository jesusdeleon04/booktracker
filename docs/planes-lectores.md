# Planes lectores (primer paso de «Libros y Descubrir»)

Recorridos curados de obras reales, en un orden pensado, que se agregan completos a la biblioteca.
Hecho el 9-12-2026, en local. Sin migraciones ni Supabase: los planes son datos fijos y lo único que se guarda
son libros y una lista normales.

## Cómo funciona
- **Datos:** `backend/services/reading_plans.py` (15 planes: Distopías, Realismo mágico, Existencialismo, Los grandes rusos, Ciencia ficción esencial,
  Filosofía, Amores de novela, Fe y literatura católica, Detectives y enigmas, Mundos de fantasía, Terror, Poesía en español,
  Novelas para crecer, Historia y Ciencia para curiosos). Cada obra lleva título, autor, año y una línea de por qué está ahí.
- **Gusto:** el orden de los planes sale del mismo `Taste` del recomendador (géneros y temas, con su razón). Sin señales, orden escrito.
- **Catálogo:** al abrir un plan o agregarlo, cada obra se busca en Open Library/Google Books (autor coincidente, portada preferida)
  y se guarda en memoria 6 h. Si no aparece, el libro se agrega igual con título y autor.
- **Agregar:** `POST /api/plans/<key>/add` crea una lista con el nombre del plan y cada libro como «Quiero leerlo».
  Idempotente: lo que ya tienes no se toca (estado, nota, valoración) y solo entra a la lista.
- **API:** `GET /api/plans`, `GET /api/plans/<key>`, `POST /api/plans/<key>/add` (`backend/routes/plans.py`).
- **Pantallas:** franja «Planes lectores» en Descubrir (`components/plans/PlansStrip.jsx`) y `/descubrir/plan/:key` (`pages/PlanDetail.jsx`).
- **Pruebas:** `backend/tests/test_reading_plans.py` (sin red).

## Pendiente (siguientes pasos)
- Retos de lectura (meta + progreso, con tabla propia: requiere migración, pedirla al usuario).
- Planes propios del lector o compartidos en Tertulia.
- Más planes y revisión de la selección por el usuario.
