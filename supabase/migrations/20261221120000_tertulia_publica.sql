-- BookTracker · Tertulia pública, fases 2–4: más formatos, silenciar, «no me interesa» y denuncias.
-- Solo aditivo salvo el CHECK de publications.kind, que se amplía (se recrea con los valores nuevos; ninguna fila existente cambia).
-- Generado desde backend/social_models.py. SIN APLICAR en producción: lo aplica quien administra la base.
-- Seguridad: igual que el resto de Tertulia. RLS activado sin políticas y sin permisos para
-- anon/authenticated. Las denuncias (reports) solo las lee quien administra la base: el autor nunca
-- sabe quién denunció, y tres lectores distintos con denuncias abiertas sacan la publicación de los feeds.

alter table public.publications
  drop constraint if exists ck_publication_kind;
alter table public.publications
  add constraint ck_publication_kind check (kind in ('escrito', 'poema', 'resena', 'carta', 'momento'));

CREATE TABLE IF NOT EXISTS public.user_mutes (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	muted_id INTEGER NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_user_mute UNIQUE (user_id, muted_id),
	CONSTRAINT ck_mute_self CHECK (user_id <> muted_id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(muted_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_user_mutes_user_id ON public.user_mutes (user_id);
CREATE INDEX IF NOT EXISTS ix_user_mutes_muted_id ON public.user_mutes (muted_id);

CREATE TABLE IF NOT EXISTS public.feed_hides (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	publication_id INTEGER NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_feed_hide UNIQUE (user_id, publication_id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(publication_id) REFERENCES publications (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_feed_hides_user_id ON public.feed_hides (user_id);
CREATE INDEX IF NOT EXISTS ix_feed_hides_publication_id ON public.feed_hides (publication_id);

CREATE TABLE IF NOT EXISTS public.reports (
	id SERIAL NOT NULL,
	reporter_id INTEGER NOT NULL,
	publication_id INTEGER NOT NULL,
	reason VARCHAR(16) NOT NULL,
	note VARCHAR(500),
	status VARCHAR(10) NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_report_once UNIQUE (reporter_id, publication_id),
	CONSTRAINT ck_report_status CHECK (status in ('open', 'reviewed', 'dismissed')),
	FOREIGN KEY(reporter_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(publication_id) REFERENCES publications (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_reports_reporter_id ON public.reports (reporter_id);
CREATE INDEX IF NOT EXISTS ix_reports_publication_id ON public.reports (publication_id);
CREATE INDEX IF NOT EXISTS ix_reports_created_at ON public.reports (created_at);

alter table public.user_mutes enable row level security;
alter table public.feed_hides enable row level security;
alter table public.reports enable row level security;
revoke all on public.user_mutes, public.feed_hides, public.reports from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
