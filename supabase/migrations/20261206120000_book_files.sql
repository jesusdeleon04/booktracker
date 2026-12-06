-- BookTracker · Sala de lectura: libros subidos (EPUB, PDF…) y subrayados.
-- Solo aditivo: dos tablas nuevas, un bucket privado y sus políticas. No toca ni borra datos.
-- Re-ejecutable (idempotente): se puede aplicar dos veces sin error.
-- Seguridad: igual que el resto. El servidor Flask es el único cliente de las tablas (RLS activado,
-- sin políticas, sin permisos para anon/authenticated). Los archivos viven en un bucket PRIVADO con
-- una carpeta por usuario (<auth.uid()>/<sha256>.<ext>); el servidor los guarda y los lee con el
-- JWT del propio lector (nunca con clave service_role) y el navegador no recibe nunca su URL.

CREATE TABLE IF NOT EXISTS public.book_files (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	sha256 VARCHAR(64) NOT NULL,
	format VARCHAR(8) NOT NULL,
	size_bytes BIGINT NOT NULL,
	original_name VARCHAR(255),
	storage_key VARCHAR(300) NOT NULL,
	cover_token VARCHAR(40),
	cover_data BYTEA,
	cover_mime VARCHAR(30),
	position TEXT,
	fraction DOUBLE PRECISION,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	updated_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_book_file_hash UNIQUE (user_id, sha256),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES books (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_book_files_user_id ON public.book_files (user_id);
CREATE INDEX IF NOT EXISTS ix_book_files_book_id ON public.book_files (book_id);
CREATE INDEX IF NOT EXISTS ix_book_files_cover_token ON public.book_files (cover_token);

CREATE TABLE IF NOT EXISTS public.book_highlights (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	locator TEXT NOT NULL,
	quote TEXT NOT NULL,
	note TEXT,
	color VARCHAR(12),
	chapter VARCHAR(300),
	page INTEGER,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	updated_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES books (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_book_highlights_user_id ON public.book_highlights (user_id);
CREATE INDEX IF NOT EXISTS ix_book_highlights_book_id ON public.book_highlights (book_id);

alter table public.book_files enable row level security;
alter table public.book_highlights enable row level security;
revoke all on public.book_files, public.book_highlights from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;

-- ── Storage: libros privados, una carpeta por usuario (50 MB por archivo) ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('book-files', 'book-files', false, 52428800,
  array['application/epub+zip', 'application/pdf', 'application/x-mobipocket-ebook', 'application/x-fictionbook+xml'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Ver mis libros" on storage.objects;
create policy "Ver mis libros" on storage.objects for select to authenticated
  using (bucket_id = 'book-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Subir mis libros" on storage.objects;
create policy "Subir mis libros" on storage.objects for insert to authenticated
  with check (bucket_id = 'book-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Cambiar mis libros" on storage.objects;
create policy "Cambiar mis libros" on storage.objects for update to authenticated
  using (bucket_id = 'book-files' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'book-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Borrar mis libros" on storage.objects;
create policy "Borrar mis libros" on storage.objects for delete to authenticated
  using (bucket_id = 'book-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
