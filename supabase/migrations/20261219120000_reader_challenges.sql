-- BookTracker · retos de lectura: lo que cada lector aceptó (estado, desde cuándo cuenta, sellos manuales, ciclos).
-- Solo aditivo: una tabla nueva. No toca ni borra datos. El catálogo de retos vive en el código.
-- Generado desde backend/models.py (ReaderChallenge).
-- Seguridad: igual que reader_events. El servidor Flask es el único cliente; RLS activado sin
-- políticas y sin permisos para anon/authenticated.

CREATE TABLE IF NOT EXISTS public.reader_challenges (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	challenge_key VARCHAR(40) NOT NULL,
	state VARCHAR(8) NOT NULL,
	since VARCHAR(10),
	marks TEXT,
	cycles INTEGER NOT NULL,
	started_at TIMESTAMP WITHOUT TIME ZONE,
	paused_at TIMESTAMP WITHOUT TIME ZONE,
	completed_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_reader_challenge UNIQUE (user_id, challenge_key),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_reader_challenges_user_id ON public.reader_challenges (user_id);

alter table public.reader_challenges enable row level security;
revoke all on public.reader_challenges from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
