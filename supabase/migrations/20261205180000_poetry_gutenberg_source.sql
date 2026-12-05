-- BookTracker · poesía fase 2: admitir Project Gutenberg como fuente en el catálogo compartido.
-- Solo amplía una restricción; no toca datos ni permisos. SIN APLICAR: mientras no se aplique,
-- guardar un poema de Gutenberg en la colección en la nube falla (la app lo avisa); la lectura,
-- el PDF y la colección de invitado funcionan igual.

alter table public.poetry_poems drop constraint if exists poetry_poems_source_check;
alter table public.poetry_poems
  add constraint poetry_poems_source_check check (source in ('wikisource', 'poetrydb', 'gutenberg'));
