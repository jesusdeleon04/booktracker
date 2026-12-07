-- BookTracker · Versiones guardadas de un escrito («instantáneas») para comparar y volver atrás.
-- Solo aditivo y re-ejecutable: una tabla nueva. No toca los escritos.
-- Seguridad: igual que el resto (RLS activado, sin políticas, sin permisos para anon/authenticated).

CREATE TABLE IF NOT EXISTS public.writing_snapshots (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	writing_id INTEGER NOT NULL,
	title VARCHAR(300),
	content TEXT NOT NULL,
	words INTEGER,
	label VARCHAR(120),
	auto BOOLEAN NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(writing_id) REFERENCES studio_writings (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_writing_snapshots_user_id ON public.writing_snapshots (user_id);
CREATE INDEX IF NOT EXISTS ix_writing_snapshots_writing_id ON public.writing_snapshots (writing_id);

alter table public.writing_snapshots enable row level security;
revoke all on public.writing_snapshots from anon, authenticated;
