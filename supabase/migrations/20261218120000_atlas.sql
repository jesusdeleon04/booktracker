-- BookTracker · Atlas narrativo (Fase 1): las 11 tablas propias del Atlas de cada libro.
-- Solo aditivo y re-ejecutable: tablas nuevas. No toca escritos, libros ni estructura.
-- Los valores permitidos (origin, sync_state, method, stage…) salen de backend/services/atlas/vocab.json;
-- un test comprueba que esta migración y los modelos (backend/atlas_models.py) usan los mismos.
-- Borrado: todo cuelga del usuario y del libro en cascada. Las menciones automáticas y el estado de
-- análisis se borran con su escrito; las citas de datos confirmados o escritos por el autor
-- (atlas_evidence) son la única excepción: writing_id/item_id quedan en NULL y la cita conserva su texto.
-- Seguridad: igual que el resto (RLS activado, sin políticas, sin permisos para anon/authenticated).

CREATE TABLE IF NOT EXISTS public.atlas_runs (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	status VARCHAR(12) NOT NULL,
	trigger VARCHAR(12) NOT NULL,
	scope TEXT,
	progress FLOAT NOT NULL,
	stage VARCHAR(40),
	ml BOOLEAN NOT NULL,
	algo_version VARCHAR(20),
	input_hash VARCHAR(64),
	lease_until TIMESTAMP WITHOUT TIME ZONE,
	error TEXT,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	started_at TIMESTAMP WITHOUT TIME ZONE,
	finished_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT ck_atlas_runs_status CHECK (status in ('queued', 'running', 'done', 'failed', 'cancelled')),
	CONSTRAINT ck_atlas_runs_trigger CHECK (trigger in ('manual', 'auto')),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_atlas_runs_book_id ON public.atlas_runs (book_id);
CREATE INDEX IF NOT EXISTS ix_atlas_runs_user_id ON public.atlas_runs (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_atlas_runs_active ON public.atlas_runs (book_id) WHERE status in ('queued', 'running');

CREATE TABLE IF NOT EXISTS public.atlas_entities (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	kind VARCHAR(16) NOT NULL,
	name VARCHAR(200) NOT NULL,
	notes TEXT,
	stage VARCHAR(12) NOT NULL,
	attrs TEXT,
	origin VARCHAR(24) NOT NULL,
	method VARCHAR(12),
	locked BOOLEAN NOT NULL,
	author_fields TEXT,
	sync_state VARCHAR(12) NOT NULL,
	version INTEGER NOT NULL,
	run_id INTEGER,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	updated_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT ck_atlas_entities_kind CHECK (kind in ('personaje', 'lugar', 'tema', 'simbolo', 'nota', 'hito', 'idea', 'concepto', 'sin_asignar')),
	CONSTRAINT ck_atlas_entities_stage CHECK (stage in ('buzon', 'semilla', 'activa', 'archivada')),
	CONSTRAINT ck_atlas_entities_origin CHECK (origin in ('author_written', 'generated_unconfirmed', 'generated_confirmed')),
	CONSTRAINT ck_atlas_entities_method CHECK (method is null or method in ('regla', 'estadistica', 'heuristica', 'modelo')),
	CONSTRAINT ck_atlas_entities_sync_state CHECK (sync_state in ('ok', 'ref_altered', 'ref_trashed', 'orphan', 'out_of_book')),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE,
	FOREIGN KEY(run_id) REFERENCES atlas_runs (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_atlas_entities_book_id ON public.atlas_entities (book_id);
CREATE INDEX IF NOT EXISTS ix_atlas_entities_run_id ON public.atlas_entities (run_id);
CREATE INDEX IF NOT EXISTS ix_atlas_entities_user_id ON public.atlas_entities (user_id);

CREATE TABLE IF NOT EXISTS public.atlas_aliases (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	entity_id INTEGER NOT NULL,
	kind VARCHAR(16) NOT NULL,
	form VARCHAR(200) NOT NULL,
	folded VARCHAR(200) NOT NULL,
	origin VARCHAR(24) NOT NULL,
	locked BOOLEAN NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_atlas_aliases_folded UNIQUE (book_id, kind, folded),
	CONSTRAINT ck_atlas_aliases_kind CHECK (kind in ('personaje', 'lugar', 'tema', 'simbolo', 'nota', 'hito', 'idea', 'concepto', 'sin_asignar')),
	CONSTRAINT ck_atlas_aliases_origin CHECK (origin in ('author_written', 'generated_unconfirmed', 'generated_confirmed')),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE,
	FOREIGN KEY(entity_id) REFERENCES atlas_entities (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_atlas_aliases_book_id ON public.atlas_aliases (book_id);
CREATE INDEX IF NOT EXISTS ix_atlas_aliases_entity_id ON public.atlas_aliases (entity_id);
CREATE INDEX IF NOT EXISTS ix_atlas_aliases_user_id ON public.atlas_aliases (user_id);

CREATE TABLE IF NOT EXISTS public.atlas_relations (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	source_id INTEGER NOT NULL,
	target_id INTEGER NOT NULL,
	type VARCHAR(16) NOT NULL,
	directed BOOLEAN NOT NULL,
	sign INTEGER NOT NULL,
	label VARCHAR(200),
	weight FLOAT NOT NULL,
	since VARCHAR(10),
	until VARCHAR(10),
	origin VARCHAR(24) NOT NULL,
	method VARCHAR(12),
	locked BOOLEAN NOT NULL,
	author_fields TEXT,
	sync_state VARCHAR(12) NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	updated_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT ck_atlas_relations_type CHECK (type in ('parentesco', 'afecto', 'conflicto', 'causa', 'motivo', 'consecuencia', 'ocurre_en', 'participa_en', 'simboliza', 'coaparece')),
	CONSTRAINT ck_atlas_relations_sign CHECK (sign in (-1, 0, 1)),
	CONSTRAINT ck_atlas_relations_origin CHECK (origin in ('author_written', 'generated_unconfirmed', 'generated_confirmed')),
	CONSTRAINT ck_atlas_relations_method CHECK (method is null or method in ('regla', 'estadistica', 'heuristica', 'modelo')),
	CONSTRAINT ck_atlas_relations_sync_state CHECK (sync_state in ('ok', 'ref_altered', 'ref_trashed', 'orphan', 'out_of_book')),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE,
	FOREIGN KEY(source_id) REFERENCES atlas_entities (id) ON DELETE CASCADE,
	FOREIGN KEY(target_id) REFERENCES atlas_entities (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_atlas_relations_book_id ON public.atlas_relations (book_id);
CREATE INDEX IF NOT EXISTS ix_atlas_relations_source_id ON public.atlas_relations (source_id);
CREATE INDEX IF NOT EXISTS ix_atlas_relations_target_id ON public.atlas_relations (target_id);
CREATE INDEX IF NOT EXISTS ix_atlas_relations_user_id ON public.atlas_relations (user_id);

CREATE TABLE IF NOT EXISTS public.atlas_order (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	a_id INTEGER NOT NULL,
	b_id INTEGER NOT NULL,
	rel VARCHAR(14) NOT NULL,
	min_gap INTEGER,
	max_gap INTEGER,
	cycle_group VARCHAR(40),
	origin VARCHAR(24) NOT NULL,
	method VARCHAR(12),
	locked BOOLEAN NOT NULL,
	author_fields TEXT,
	sync_state VARCHAR(12) NOT NULL,
	note TEXT,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	updated_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT ck_atlas_order_distinct CHECK (a_id <> b_id),
	CONSTRAINT ck_atlas_order_rel CHECK (rel in ('antes', 'simultaneo', 'durante', 'solapa', 'incomparable')),
	CONSTRAINT ck_atlas_order_origin CHECK (origin in ('author_written', 'generated_unconfirmed', 'generated_confirmed')),
	CONSTRAINT ck_atlas_order_method CHECK (method is null or method in ('regla', 'estadistica', 'heuristica', 'modelo')),
	CONSTRAINT ck_atlas_order_sync_state CHECK (sync_state in ('ok', 'ref_altered', 'ref_trashed', 'orphan', 'out_of_book')),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE,
	FOREIGN KEY(a_id) REFERENCES atlas_entities (id) ON DELETE CASCADE,
	FOREIGN KEY(b_id) REFERENCES atlas_entities (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_atlas_order_a_id ON public.atlas_order (a_id);
CREATE INDEX IF NOT EXISTS ix_atlas_order_b_id ON public.atlas_order (b_id);
CREATE INDEX IF NOT EXISTS ix_atlas_order_book_id ON public.atlas_order (book_id);
CREATE INDEX IF NOT EXISTS ix_atlas_order_user_id ON public.atlas_order (user_id);

CREATE TABLE IF NOT EXISTS public.atlas_mentions (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	entity_id INTEGER NOT NULL,
	alias_id INTEGER,
	writing_id INTEGER NOT NULL,
	item_id INTEGER,
	writing_version INTEGER NOT NULL,
	start_pos INTEGER NOT NULL,
	end_pos INTEGER NOT NULL,
	quote VARCHAR(160),
	method VARCHAR(12),
	run_id INTEGER,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT ck_atlas_mentions_method CHECK (method is null or method in ('regla', 'estadistica', 'heuristica', 'modelo')),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE,
	FOREIGN KEY(entity_id) REFERENCES atlas_entities (id) ON DELETE CASCADE,
	FOREIGN KEY(alias_id) REFERENCES atlas_aliases (id) ON DELETE SET NULL,
	FOREIGN KEY(writing_id) REFERENCES studio_writings (id) ON DELETE CASCADE,
	FOREIGN KEY(item_id) REFERENCES book_items (id) ON DELETE SET NULL,
	FOREIGN KEY(run_id) REFERENCES atlas_runs (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_atlas_mentions_alias_id ON public.atlas_mentions (alias_id);
CREATE INDEX IF NOT EXISTS ix_atlas_mentions_book_id ON public.atlas_mentions (book_id);
CREATE INDEX IF NOT EXISTS ix_atlas_mentions_entity_id ON public.atlas_mentions (entity_id);
CREATE INDEX IF NOT EXISTS ix_atlas_mentions_item_id ON public.atlas_mentions (item_id);
CREATE INDEX IF NOT EXISTS ix_atlas_mentions_run_id ON public.atlas_mentions (run_id);
CREATE INDEX IF NOT EXISTS ix_atlas_mentions_user_id ON public.atlas_mentions (user_id);
CREATE INDEX IF NOT EXISTS ix_atlas_mentions_writing_id ON public.atlas_mentions (writing_id);

CREATE TABLE IF NOT EXISTS public.atlas_evidence (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	entity_id INTEGER,
	relation_id INTEGER,
	order_id INTEGER,
	writing_id INTEGER,
	item_id INTEGER,
	writing_version INTEGER,
	start_pos INTEGER,
	end_pos INTEGER,
	quote VARCHAR(300) NOT NULL,
	origin VARCHAR(24) NOT NULL,
	sync_state VARCHAR(12) NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT ck_atlas_evidence_one_target CHECK ((case when entity_id is null then 0 else 1 end) + (case when relation_id is null then 0 else 1 end) + (case when order_id is null then 0 else 1 end) = 1),
	CONSTRAINT ck_atlas_evidence_origin CHECK (origin in ('author_written', 'generated_unconfirmed', 'generated_confirmed')),
	CONSTRAINT ck_atlas_evidence_sync_state CHECK (sync_state in ('ok', 'ref_altered', 'ref_trashed', 'orphan', 'out_of_book')),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE,
	FOREIGN KEY(entity_id) REFERENCES atlas_entities (id) ON DELETE CASCADE,
	FOREIGN KEY(relation_id) REFERENCES atlas_relations (id) ON DELETE CASCADE,
	FOREIGN KEY(order_id) REFERENCES atlas_order (id) ON DELETE CASCADE,
	FOREIGN KEY(writing_id) REFERENCES studio_writings (id) ON DELETE SET NULL,
	FOREIGN KEY(item_id) REFERENCES book_items (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_atlas_evidence_book_id ON public.atlas_evidence (book_id);
CREATE INDEX IF NOT EXISTS ix_atlas_evidence_entity_id ON public.atlas_evidence (entity_id);
CREATE INDEX IF NOT EXISTS ix_atlas_evidence_item_id ON public.atlas_evidence (item_id);
CREATE INDEX IF NOT EXISTS ix_atlas_evidence_order_id ON public.atlas_evidence (order_id);
CREATE INDEX IF NOT EXISTS ix_atlas_evidence_relation_id ON public.atlas_evidence (relation_id);
CREATE INDEX IF NOT EXISTS ix_atlas_evidence_user_id ON public.atlas_evidence (user_id);
CREATE INDEX IF NOT EXISTS ix_atlas_evidence_writing_id ON public.atlas_evidence (writing_id);

CREATE TABLE IF NOT EXISTS public.atlas_findings (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	code VARCHAR(40) NOT NULL,
	severity VARCHAR(12) NOT NULL,
	method VARCHAR(12),
	area VARCHAR(24),
	message TEXT NOT NULL,
	entity_ids TEXT,
	evidence TEXT,
	fingerprint VARCHAR(64) NOT NULL,
	status VARCHAR(12) NOT NULL,
	run_id INTEGER,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_atlas_findings_fingerprint UNIQUE (book_id, fingerprint),
	CONSTRAINT ck_atlas_findings_severity CHECK (severity in ('error', 'aviso', 'sugerencia', 'dato')),
	CONSTRAINT ck_atlas_findings_method CHECK (method is null or method in ('regla', 'estadistica', 'heuristica', 'modelo')),
	CONSTRAINT ck_atlas_findings_status CHECK (status in ('nuevo', 'pospuesto')),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE,
	FOREIGN KEY(run_id) REFERENCES atlas_runs (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_atlas_findings_book_id ON public.atlas_findings (book_id);
CREATE INDEX IF NOT EXISTS ix_atlas_findings_fingerprint ON public.atlas_findings (fingerprint);
CREATE INDEX IF NOT EXISTS ix_atlas_findings_run_id ON public.atlas_findings (run_id);
CREATE INDEX IF NOT EXISTS ix_atlas_findings_user_id ON public.atlas_findings (user_id);

CREATE TABLE IF NOT EXISTS public.atlas_dismissals (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	fingerprint VARCHAR(64) NOT NULL,
	kind VARCHAR(40),
	text_hash VARCHAR(64),
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_atlas_dismissals_fingerprint UNIQUE (book_id, fingerprint),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_atlas_dismissals_book_id ON public.atlas_dismissals (book_id);
CREATE INDEX IF NOT EXISTS ix_atlas_dismissals_user_id ON public.atlas_dismissals (user_id);

CREATE TABLE IF NOT EXISTS public.atlas_writing_state (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	writing_id INTEGER NOT NULL,
	analyzed_version INTEGER,
	content_hash VARCHAR(64),
	analyzed_at TIMESTAMP WITHOUT TIME ZONE,
	in_book BOOLEAN NOT NULL,
	PRIMARY KEY (id),
	CONSTRAINT uq_atlas_writing_state UNIQUE (book_id, writing_id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE,
	FOREIGN KEY(writing_id) REFERENCES studio_writings (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_atlas_writing_state_book_id ON public.atlas_writing_state (book_id);
CREATE INDEX IF NOT EXISTS ix_atlas_writing_state_user_id ON public.atlas_writing_state (user_id);
CREATE INDEX IF NOT EXISTS ix_atlas_writing_state_writing_id ON public.atlas_writing_state (writing_id);

CREATE TABLE IF NOT EXISTS public.atlas_changes (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	target VARCHAR(24) NOT NULL,
	target_id INTEGER,
	actor VARCHAR(8) NOT NULL,
	action VARCHAR(24) NOT NULL,
	before TEXT,
	after TEXT,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT ck_atlas_changes_actor CHECK (actor in ('autor', 'motor')),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_atlas_changes_book_id ON public.atlas_changes (book_id);
CREATE INDEX IF NOT EXISTS ix_atlas_changes_user_id ON public.atlas_changes (user_id);

alter table public.atlas_runs enable row level security;
revoke all on public.atlas_runs from anon, authenticated;
alter table public.atlas_entities enable row level security;
revoke all on public.atlas_entities from anon, authenticated;
alter table public.atlas_aliases enable row level security;
revoke all on public.atlas_aliases from anon, authenticated;
alter table public.atlas_relations enable row level security;
revoke all on public.atlas_relations from anon, authenticated;
alter table public.atlas_order enable row level security;
revoke all on public.atlas_order from anon, authenticated;
alter table public.atlas_mentions enable row level security;
revoke all on public.atlas_mentions from anon, authenticated;
alter table public.atlas_evidence enable row level security;
revoke all on public.atlas_evidence from anon, authenticated;
alter table public.atlas_findings enable row level security;
revoke all on public.atlas_findings from anon, authenticated;
alter table public.atlas_dismissals enable row level security;
revoke all on public.atlas_dismissals from anon, authenticated;
alter table public.atlas_writing_state enable row level security;
revoke all on public.atlas_writing_state from anon, authenticated;
alter table public.atlas_changes enable row level security;
revoke all on public.atlas_changes from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
