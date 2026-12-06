-- BookTracker · gustos dinámicos: historial de gestos y ficha de cada ítem tocado.
-- Solo aditivo: tres columnas con valor por defecto y dos tablas nuevas. No toca ni borra datos.
-- Generado desde backend/models.py y backend/social_models.py.
-- Seguridad: igual que el resto. El servidor Flask es el único cliente de estas tablas; RLS
-- activado sin políticas y sin permisos para anon/authenticated, así que la API pública de
-- Supabase no puede leerlas ni escribirlas.

alter table public.reader_profiles
  add column if not exists learn_from_activity boolean not null default true;
alter table public.reader_profiles
  add column if not exists signals_since timestamp without time zone;
alter table public.social_profiles
  add column if not exists share_taste boolean not null default false;

CREATE TABLE IF NOT EXISTS public.reader_events (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	client_id VARCHAR(80) NOT NULL,
	item_type VARCHAR(8) NOT NULL,
	item_key VARCHAR(700) NOT NULL,
	kind VARCHAR(16) NOT NULL,
	value DOUBLE PRECISION,
	shelf VARCHAR(80),
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_reader_event UNIQUE (user_id, client_id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_reader_events_user_id ON public.reader_events (user_id);
CREATE INDEX IF NOT EXISTS ix_reader_events_created_at ON public.reader_events (created_at);

CREATE TABLE IF NOT EXISTS public.reader_items (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	item_key VARCHAR(700) NOT NULL,
	item_type VARCHAR(8) NOT NULL,
	title VARCHAR(500),
	authors TEXT,
	genres TEXT,
	themes TEXT,
	terms TEXT,
	vector BYTEA,
	vector_model VARCHAR(8),
	updated_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_reader_item UNIQUE (user_id, item_key),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_reader_items_user_id ON public.reader_items (user_id);

alter table public.reader_events enable row level security;
alter table public.reader_items enable row level security;
revoke all on public.reader_events, public.reader_items from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
