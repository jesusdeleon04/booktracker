-- BookTracker · Tertulia pública, fase 1: seguir personas y poetas clásicos, perfil privado y poemas públicos.
-- Solo aditivo: columnas nuevas con valor por defecto y dos tablas nuevas. No toca ni borra datos.
-- Generado desde backend/social_models.py. SIN APLICAR en producción: lo aplica quien administra la base.
-- Decisión de producto reflejada aquí: seguir es directo salvo que la persona tenga el perfil privado
-- (social_profiles.is_private, apagado por defecto); entonces el seguimiento queda 'pending' hasta que lo
-- apruebe. La política vive en el servidor, no en el esquema, así que cambiarla no exige otra migración.
-- Un poema público (publications.is_public) solo cuenta mientras audience = 'friends' y la publicación no
-- esté retirada; el servidor lo comprueba en cada consulta (services/social.py, can_read_publication).
-- Seguridad: igual que el resto de Tertulia. RLS activado sin políticas y sin permisos para
-- anon/authenticated: la API pública de Supabase no puede leer ni escribir estas tablas.

alter table public.social_profiles
  add column if not exists is_private boolean not null default false;
alter table public.publications
  add column if not exists kind varchar(12) not null default 'escrito';
alter table public.publications
  add column if not exists is_public boolean not null default false;
alter table public.publications
  drop constraint if exists ck_publication_kind;
alter table public.publications
  add constraint ck_publication_kind check (kind in ('escrito', 'poema'));

CREATE TABLE IF NOT EXISTS public.follows (
	id SERIAL NOT NULL,
	follower_id INTEGER NOT NULL,
	followed_id INTEGER NOT NULL,
	status VARCHAR(8) NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	responded_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_follow_pair UNIQUE (follower_id, followed_id),
	CONSTRAINT ck_follow_self CHECK (follower_id <> followed_id),
	CONSTRAINT ck_follow_status CHECK (status in ('active', 'pending')),
	FOREIGN KEY(follower_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(followed_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_follows_follower_id ON public.follows (follower_id);
CREATE INDEX IF NOT EXISTS ix_follows_followed_id ON public.follows (followed_id);

CREATE TABLE IF NOT EXISTS public.poet_follows (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	poet_qid VARCHAR(20) NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_poet_follow UNIQUE (user_id, poet_qid),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_poet_follows_user_id ON public.poet_follows (user_id);

alter table public.follows enable row level security;
alter table public.poet_follows enable row level security;
revoke all on public.follows, public.poet_follows from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
