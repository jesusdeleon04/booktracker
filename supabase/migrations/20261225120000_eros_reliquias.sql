-- Eros · reliquias (canciones, notas selladas, cápsulas, polaroids, vales, mapa, cartelera…). Una tabla nueva.
-- El servidor Flask es el único cliente y comprueba quién pregunta. RLS sin políticas y sin permisos para anon/authenticated.
-- SIN APLICAR: esta migración no se ha ejecutado contra ninguna base remota.
create table if not exists public.couple_keepsakes (
	id SERIAL NOT NULL, 
	couple_id INTEGER NOT NULL, 
	author_id INTEGER, 
	author_name VARCHAR(120) NOT NULL, 
	kind VARCHAR(12) NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	body TEXT NOT NULL, 
	paper VARCHAR(12) NOT NULL, 
	extra TEXT, 
	media_id INTEGER, 
	audio BYTEA, 
	audio_mime VARCHAR(40), 
	audio_size INTEGER NOT NULL, 
	open_at VARCHAR(10), 
	opened_at TIMESTAMP WITHOUT TIME ZONE, 
	locked BOOLEAN NOT NULL, 
	author_fields TEXT, 
	origin VARCHAR(8) NOT NULL, 
	sync_state VARCHAR(10) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	withdrawn_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(couple_id) REFERENCES couples (id) ON DELETE CASCADE, 
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(media_id) REFERENCES couple_media (id) ON DELETE SET NULL
);
create index if not exists ix_couple_keepsakes_author_id on public.couple_keepsakes (author_id);
create index if not exists ix_couple_keepsakes_couple_id on public.couple_keepsakes (couple_id);
alter table public.couple_keepsakes enable row level security;
revoke all on public.couple_keepsakes from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
