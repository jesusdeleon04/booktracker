-- BookTracker · La copia congelada de un libro (publicación, obsequio o edición) guarda también su diseño y
-- sus datos: piezas editoriales, descripción, etiquetas y colaboradores.
-- Solo añade dos columnas opcionales (JSON en texto): no mueve ni borra datos; las copias anteriores quedan
-- vacías y se leen como antes. Re-ejecutable. Requiere 20261209120000_libros_tertulia.sql.
-- Seguridad: sin cambios (la tabla ya tiene RLS y sin permisos para anon/authenticated).

alter table public.book_copies add column if not exists design TEXT;
alter table public.book_copies add column if not exists meta TEXT;
