-- BookTracker · Writer's Studio: audios dentro de los escritos.
-- Solo aditivo: una tabla nueva, un bucket privado y sus políticas. No toca ni borra datos.
-- Re-ejecutable (idempotente): se puede aplicar dos veces sin error.
-- Seguridad: igual que el resto. El servidor Flask es el único cliente de la tabla (RLS activado,
-- sin políticas, sin permisos para anon/authenticated). Los audios viven en un bucket PRIVADO con
-- una carpeta por usuario (<auth.uid()>/<sha256>.<ext>); el servidor los guarda y los lee con el
-- JWT del propio escritor (nunca con clave service_role). Nunca se guardan como BLOB en la base.

CREATE TABLE IF NOT EXISTS public.studio_audios (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	token VARCHAR(40) NOT NULL,
	sha256 VARCHAR(64) NOT NULL,
	ext VARCHAR(8) NOT NULL,
	size_bytes BIGINT NOT NULL,
	duration_s DOUBLE PRECISION,
	title VARCHAR(200),
	storage_key VARCHAR(300) NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_studio_audio_hash UNIQUE (user_id, sha256),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_studio_audios_user_id ON public.studio_audios (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS ix_studio_audios_token ON public.studio_audios (token);

alter table public.studio_audios enable row level security;
revoke all on public.studio_audios from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;

-- ── Storage: audios privados, una carpeta por usuario (15 MB por archivo) ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio-audio', 'studio-audio', false, 15728640,
  array['audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/webm'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Ver mis audios" on storage.objects;
create policy "Ver mis audios" on storage.objects for select to authenticated
  using (bucket_id = 'studio-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Subir mis audios" on storage.objects;
create policy "Subir mis audios" on storage.objects for insert to authenticated
  with check (bucket_id = 'studio-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Cambiar mis audios" on storage.objects;
create policy "Cambiar mis audios" on storage.objects for update to authenticated
  using (bucket_id = 'studio-audio' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'studio-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Borrar mis audios" on storage.objects;
create policy "Borrar mis audios" on storage.objects for delete to authenticated
  using (bucket_id = 'studio-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
