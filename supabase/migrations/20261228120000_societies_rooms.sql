-- BookTracker · Secret Societies: cartas entre miembros, retos cooperativos, verso de iniciación y audio de himnos.
-- Solo tablas nuevas. RLS activado sin políticas y sin permisos para anon/authenticated.
-- SIN APLICAR: esta migración no se ha ejecutado contra ninguna base remota.
-- El código que la usa no debe publicarse antes de aplicarla.

create table if not exists public.society_letters (
	id SERIAL NOT NULL, 
	society_id INTEGER NOT NULL, 
	sender_id INTEGER, 
	sender_name VARCHAR(120) NOT NULL, 
	recipient_id INTEGER NOT NULL, 
	recipient_name VARCHAR(120) NOT NULL, 
	body TEXT NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	opened_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(society_id) REFERENCES societies (id) ON DELETE CASCADE, 
	FOREIGN KEY(sender_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(recipient_id) REFERENCES users (id) ON DELETE CASCADE
);
create index if not exists ix_society_letters_recipient_id on public.society_letters (recipient_id);
create index if not exists ix_society_letters_society_id on public.society_letters (society_id);
create table if not exists public.society_challenges (
	id SERIAL NOT NULL, 
	society_id INTEGER NOT NULL, 
	title VARCHAR(120) NOT NULL, 
	unit VARCHAR(40) NOT NULL, 
	goal INTEGER NOT NULL, 
	created_by INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	completed_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(society_id) REFERENCES societies (id) ON DELETE CASCADE, 
	FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE SET NULL
);
create index if not exists ix_society_challenges_society_id on public.society_challenges (society_id);
create table if not exists public.society_challenge_marks (
	id SERIAL NOT NULL, 
	challenge_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	name VARCHAR(120) NOT NULL, 
	note VARCHAR(160), 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(challenge_id) REFERENCES society_challenges (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
create index if not exists ix_society_challenge_marks_challenge_id on public.society_challenge_marks (challenge_id);
create table if not exists public.society_member_verses (
	member_id INTEGER NOT NULL, 
	body VARCHAR(300) NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (member_id), 
	FOREIGN KEY(member_id) REFERENCES society_members (id) ON DELETE CASCADE
);
create table if not exists public.society_anthem_audio (
	proposal_id INTEGER NOT NULL, 
	data BYTEA NOT NULL, 
	size INTEGER NOT NULL, 
	PRIMARY KEY (proposal_id), 
	FOREIGN KEY(proposal_id) REFERENCES society_proposals (id) ON DELETE CASCADE
);

alter table public.society_letters enable row level security;
alter table public.society_challenges enable row level security;
alter table public.society_challenge_marks enable row level security;
alter table public.society_member_verses enable row level security;
alter table public.society_anthem_audio enable row level security;
revoke all on public.society_letters, public.society_challenges, public.society_challenge_marks, public.society_member_verses, public.society_anthem_audio from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
