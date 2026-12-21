-- BookTracker · Secret Societies (grupos privados por invitación dentro de la Tertulia).
-- Solo tablas nuevas: no modifica ninguna existente. Generado desde backend/societies_models.py.
-- El servidor Flask es el único cliente de estas tablas y comprueba en cada consulta que quien
-- pregunta es miembro de la sociedad. RLS activado sin políticas + sin permisos para
-- anon/authenticated: la API pública de Supabase no puede leerlas ni escribirlas.
-- SIN APLICAR: esta migración no se ha ejecutado contra ninguna base remota.

create table if not exists public.societies (
	id SERIAL NOT NULL, 
	name VARCHAR(80) NOT NULL, 
	motto VARCHAR(160), 
	oath TEXT, 
	emblem_data BYTEA, 
	emblem_mime VARCHAR(40), 
	emblem_version INTEGER NOT NULL, 
	anthem JSON, 
	created_by INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE SET NULL
);
create table if not exists public.society_members (
	id SERIAL NOT NULL, 
	society_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	role VARCHAR(10) NOT NULL, 
	alias VARCHAR(40), 
	name VARCHAR(120) NOT NULL, 
	joined_at TIMESTAMP WITHOUT TIME ZONE, 
	last_read_id INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_society_member UNIQUE (society_id, user_id), 
	CONSTRAINT ck_society_member_role CHECK (role in ('captain', 'guardian', 'member')), 
	FOREIGN KEY(society_id) REFERENCES societies (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
create index if not exists ix_society_members_society_id on public.society_members (society_id);
create index if not exists ix_society_members_user_id on public.society_members (user_id);
create table if not exists public.society_invites (
	id SERIAL NOT NULL, 
	society_id INTEGER NOT NULL, 
	code VARCHAR(40) NOT NULL, 
	created_by INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	max_uses INTEGER NOT NULL, 
	uses INTEGER NOT NULL, 
	revoked_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(society_id) REFERENCES societies (id) ON DELETE CASCADE, 
	UNIQUE (code), 
	FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE SET NULL
);
create index if not exists ix_society_invites_society_id on public.society_invites (society_id);
create table if not exists public.society_topics (
	id SERIAL NOT NULL, 
	society_id INTEGER NOT NULL, 
	name VARCHAR(40) NOT NULL, 
	position INTEGER NOT NULL, 
	is_general BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_society_topic_name UNIQUE (society_id, name), 
	FOREIGN KEY(society_id) REFERENCES societies (id) ON DELETE CASCADE
);
create index if not exists ix_society_topics_society_id on public.society_topics (society_id);
create table if not exists public.society_messages (
	id SERIAL NOT NULL, 
	society_id INTEGER NOT NULL, 
	topic_id INTEGER NOT NULL, 
	author_id INTEGER, 
	author_name VARCHAR(120) NOT NULL, 
	kind VARCHAR(8) NOT NULL, 
	body TEXT NOT NULL, 
	meta JSON, 
	reply_to_id INTEGER, 
	client_key VARCHAR(64), 
	pinned_at TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	deleted_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_society_message_once UNIQUE (society_id, author_id, client_key), 
	CONSTRAINT ck_society_message_kind CHECK (kind in ('text', 'verse', 'poem', 'quote', 'book', 'system')), 
	FOREIGN KEY(society_id) REFERENCES societies (id) ON DELETE CASCADE, 
	FOREIGN KEY(topic_id) REFERENCES society_topics (id) ON DELETE CASCADE, 
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE SET NULL
);
create index if not exists ix_society_messages_created_at on public.society_messages (created_at);
create index if not exists ix_society_messages_society_id on public.society_messages (society_id);
create index if not exists ix_society_messages_topic_id on public.society_messages (topic_id);
create table if not exists public.society_reactions (
	id SERIAL NOT NULL, 
	message_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	seal VARCHAR(10) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_society_reaction UNIQUE (message_id, user_id, seal), 
	CONSTRAINT ck_society_reaction_seal CHECK (seal in ('candle', 'quill', 'anchor', 'question')), 
	FOREIGN KEY(message_id) REFERENCES society_messages (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
create index if not exists ix_society_reactions_message_id on public.society_reactions (message_id);
create table if not exists public.society_ballots (
	id SERIAL NOT NULL, 
	society_id INTEGER NOT NULL, 
	kind VARCHAR(8) NOT NULL, 
	status VARCHAR(8) NOT NULL, 
	opened_by INTEGER, 
	opened_at TIMESTAMP WITHOUT TIME ZONE, 
	closes_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	closed_at TIMESTAMP WITHOUT TIME ZONE, 
	winner_id INTEGER, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_society_ballot_kind CHECK (kind in ('anthem', 'emblem')), 
	CONSTRAINT ck_society_ballot_status CHECK (status in ('open', 'tied', 'closed')), 
	FOREIGN KEY(society_id) REFERENCES societies (id) ON DELETE CASCADE, 
	FOREIGN KEY(opened_by) REFERENCES users (id) ON DELETE SET NULL
);
create index if not exists ix_society_ballots_society_id on public.society_ballots (society_id);
create table if not exists public.society_proposals (
	id SERIAL NOT NULL, 
	ballot_id INTEGER NOT NULL, 
	proposer_id INTEGER, 
	song JSON, 
	image_data BYTEA, 
	image_mime VARCHAR(40), 
	caption VARCHAR(120), 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	removed_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(ballot_id) REFERENCES society_ballots (id) ON DELETE CASCADE, 
	FOREIGN KEY(proposer_id) REFERENCES users (id) ON DELETE SET NULL
);
create index if not exists ix_society_proposals_ballot_id on public.society_proposals (ballot_id);
create table if not exists public.society_votes (
	id SERIAL NOT NULL, 
	ballot_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	proposal_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_society_vote_once UNIQUE (ballot_id, user_id), 
	FOREIGN KEY(ballot_id) REFERENCES society_ballots (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(proposal_id) REFERENCES society_proposals (id) ON DELETE CASCADE
);
create index if not exists ix_society_votes_ballot_id on public.society_votes (ballot_id);
create table if not exists public.society_events (
	id SERIAL NOT NULL, 
	society_id INTEGER NOT NULL, 
	kind VARCHAR(16) NOT NULL, 
	text VARCHAR(300) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(society_id) REFERENCES societies (id) ON DELETE CASCADE
);
create index if not exists ix_society_events_created_at on public.society_events (created_at);
create index if not exists ix_society_events_society_id on public.society_events (society_id);

-- Seguridad: nada de esto es accesible desde la API pública.
alter table public.societies enable row level security;
alter table public.society_members enable row level security;
alter table public.society_invites enable row level security;
alter table public.society_topics enable row level security;
alter table public.society_messages enable row level security;
alter table public.society_reactions enable row level security;
alter table public.society_ballots enable row level security;
alter table public.society_proposals enable row level security;
alter table public.society_votes enable row level security;
alter table public.society_events enable row level security;
revoke all on public.societies, public.society_members, public.society_invites, public.society_topics, public.society_messages, public.society_reactions, public.society_ballots, public.society_proposals, public.society_votes, public.society_events from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
