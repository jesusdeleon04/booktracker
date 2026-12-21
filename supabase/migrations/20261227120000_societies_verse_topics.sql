-- BookTracker · Secret Societies: temas propuestos por miembros y verso del día.
-- Solo tablas nuevas. RLS activado sin políticas y sin permisos para anon/authenticated.
-- SIN APLICAR: esta migración no se ha ejecutado contra ninguna base remota.
-- El código que la usa no debe publicarse antes de aplicarla.

create table if not exists public.society_topic_proposals (
	id SERIAL NOT NULL, 
	society_id INTEGER NOT NULL, 
	name VARCHAR(40) NOT NULL, 
	proposer_id INTEGER NOT NULL, 
	proposer_name VARCHAR(120) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(society_id) REFERENCES societies (id) ON DELETE CASCADE, 
	FOREIGN KEY(proposer_id) REFERENCES users (id) ON DELETE CASCADE
);
create index if not exists ix_society_topic_proposals_society_id on public.society_topic_proposals (society_id);
create table if not exists public.society_day_verses (
	society_id INTEGER NOT NULL, 
	body TEXT NOT NULL, 
	author VARCHAR(120), 
	set_by INTEGER, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (society_id), 
	FOREIGN KEY(society_id) REFERENCES societies (id) ON DELETE CASCADE, 
	FOREIGN KEY(set_by) REFERENCES users (id) ON DELETE SET NULL
);

alter table public.society_topic_proposals enable row level security;
alter table public.society_day_verses enable row level security;
revoke all on public.society_topic_proposals, public.society_day_verses from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
