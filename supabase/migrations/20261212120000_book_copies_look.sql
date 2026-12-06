-- BookTracker · La copia congelada de un libro guarda cómo se ve su lomo (color, tinta y recorte).
-- Solo añade una columna opcional (JSON en texto) a una tabla que ya existe: no mueve ni borra datos y las
-- copias anteriores quedan con el valor vacío (se dibujan con el acabado de su edición). Re-ejecutable.
-- Requiere la migración 20261209120000_libros_tertulia.sql (crea book_copies).
-- Seguridad: sin cambios. La tabla ya tiene RLS activado y sin permisos para anon/authenticated.

alter table public.book_copies add column if not exists look TEXT;
