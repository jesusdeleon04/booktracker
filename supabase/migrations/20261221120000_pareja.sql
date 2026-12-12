-- BookTracker · Nuestro Libro (universo de pareja dentro de la Tertulia).
-- Solo tablas nuevas: no modifica ninguna existente. Generado desde backend/pareja_models.py.
-- El servidor Flask es el único cliente de estas tablas y comprueba en cada consulta que quien
-- pregunta es una de las dos personas de la pareja. RLS activado sin políticas + sin permisos
-- para anon/authenticated: la API pública de Supabase no puede leerlas ni escribirlas.
-- SIN APLICAR: esta migración no se ha ejecutado contra ninguna base remota.

create table if not exists public.couples (
	id SERIAL NOT NULL, 
	inviter_id INTEGER, 
	partner_id INTEGER, 
	inviter_name VARCHAR(120) NOT NULL, 
	partner_name VARCHAR(120) NOT NULL, 
	status VARCHAR(10) NOT NULL, 
	started_on VARCHAR(10), 
	message VARCHAR(280), 
	farewell_inviter_at TIMESTAMP WITHOUT TIME ZONE, 
	farewell_partner_at TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	accepted_at TIMESTAMP WITHOUT TIME ZONE, 
	closed_at TIMESTAMP WITHOUT TIME ZONE, 
	closed_by INTEGER, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_couple_status CHECK (status in ('pending', 'active', 'closed', 'declined')), 
	FOREIGN KEY(inviter_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(partner_id) REFERENCES users (id) ON DELETE SET NULL
);
create index if not exists ix_couples_inviter_id ON public.couples (inviter_id);
create index if not exists ix_couples_partner_id ON public.couples (partner_id);
create index if not exists ix_couples_status ON public.couples (status);
create table if not exists public.couple_chapters (
	id SERIAL NOT NULL, 
	couple_id INTEGER NOT NULL, 
	author_id INTEGER, 
	title VARCHAR(120) NOT NULL, 
	position INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	withdrawn_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(couple_id) REFERENCES couples (id) ON DELETE CASCADE, 
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE SET NULL
);
create index if not exists ix_couple_chapters_couple_id ON public.couple_chapters (couple_id);
create table if not exists public.couple_letters (
	id SERIAL NOT NULL, 
	couple_id INTEGER NOT NULL, 
	author_id INTEGER, 
	author_name VARCHAR(120) NOT NULL, 
	client_key VARCHAR(64) NOT NULL, 
	status VARCHAR(8) NOT NULL, 
	subject VARCHAR(300) NOT NULL, 
	dedication VARCHAR(160), 
	content TEXT NOT NULL, 
	word_count INTEGER, 
	stationery VARCHAR(20) NOT NULL, 
	seal VARCHAR(20) NOT NULL, 
	chapter_id INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	sent_at TIMESTAMP WITHOUT TIME ZONE, 
	read_at TIMESTAMP WITHOUT TIME ZONE, 
	hidden_author_at TIMESTAMP WITHOUT TIME ZONE, 
	hidden_partner_at TIMESTAMP WITHOUT TIME ZONE, 
	withdrawn_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_couple_letter_once UNIQUE (couple_id, author_id, client_key), 
	CONSTRAINT ck_couple_letter_status CHECK (status in ('draft', 'sent')), 
	FOREIGN KEY(couple_id) REFERENCES couples (id) ON DELETE CASCADE, 
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(chapter_id) REFERENCES couple_chapters (id) ON DELETE SET NULL
);
create index if not exists ix_couple_letters_author_id ON public.couple_letters (author_id);
create index if not exists ix_couple_letters_chapter_id ON public.couple_letters (chapter_id);
create index if not exists ix_couple_letters_couple_id ON public.couple_letters (couple_id);
create index if not exists ix_couple_letters_sent_at ON public.couple_letters (sent_at);
create table if not exists public.couple_media (
	id SERIAL NOT NULL, 
	couple_id INTEGER NOT NULL, 
	uploader_id INTEGER, 
	token VARCHAR(40) NOT NULL, 
	data BYTEA NOT NULL, 
	mime VARCHAR(40) NOT NULL, 
	width INTEGER, 
	height INTEGER, 
	size INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(couple_id) REFERENCES couples (id) ON DELETE CASCADE, 
	FOREIGN KEY(uploader_id) REFERENCES users (id) ON DELETE SET NULL, 
	UNIQUE (token)
);
create index if not exists ix_couple_media_couple_id ON public.couple_media (couple_id);
create table if not exists public.couple_objects (
	id SERIAL NOT NULL, 
	couple_id INTEGER NOT NULL, 
	author_id INTEGER, 
	author_name VARCHAR(120) NOT NULL, 
	kind VARCHAR(10) NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	body TEXT NOT NULL, 
	source VARCHAR(200), 
	url VARCHAR(600), 
	music_provider VARCHAR(12), 
	music_id VARCHAR(40), 
	artwork_url VARCHAR(600), 
	preview_url VARCHAR(600), 
	store_url VARCHAR(600), 
	media_id INTEGER, 
	chapter_id INTEGER, 
	happened_on VARCHAR(10), 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	withdrawn_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_couple_object_kind CHECK (kind in ('memory', 'quote', 'milestone', 'photo', 'song', 'video')), 
	FOREIGN KEY(couple_id) REFERENCES couples (id) ON DELETE CASCADE, 
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(media_id) REFERENCES couple_media (id) ON DELETE SET NULL, 
	FOREIGN KEY(chapter_id) REFERENCES couple_chapters (id) ON DELETE SET NULL
);
create index if not exists ix_couple_objects_author_id ON public.couple_objects (author_id);
create index if not exists ix_couple_objects_chapter_id ON public.couple_objects (chapter_id);
create index if not exists ix_couple_objects_couple_id ON public.couple_objects (couple_id);
create index if not exists ix_couple_objects_created_at ON public.couple_objects (created_at);
create table if not exists public.couple_plans (
	id SERIAL NOT NULL, 
	couple_id INTEGER NOT NULL, 
	author_id INTEGER, 
	author_name VARCHAR(120) NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	note TEXT NOT NULL, 
	place VARCHAR(200), 
	planned_for VARCHAR(10), 
	status VARCHAR(10) NOT NULL, 
	memory TEXT, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	done_at TIMESTAMP WITHOUT TIME ZONE, 
	withdrawn_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_couple_plan_status CHECK (status in ('idea', 'proposed', 'planned', 'done')), 
	FOREIGN KEY(couple_id) REFERENCES couples (id) ON DELETE CASCADE, 
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE SET NULL
);
create index if not exists ix_couple_plans_couple_id ON public.couple_plans (couple_id);

-- Una carta enviada no se puede modificar: solo cambian su lectura, que cada quien la oculte de su
-- vista, que su autor la retire (cuando el libro está cerrado) y que el autor quede en NULL si borra
-- su cuenta. Un borrador sí se edita hasta que se envía; enviada, nunca vuelve a borrador.
create or replace function public.couple_letters_immutable() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if old.status = 'sent' and (
       new.status is distinct from old.status or new.subject is distinct from old.subject
       or new.content is distinct from old.content or new.dedication is distinct from old.dedication
       or new.stationery is distinct from old.stationery or new.seal is distinct from old.seal
       or new.sent_at is distinct from old.sent_at or new.author_name is distinct from old.author_name
       or new.couple_id is distinct from old.couple_id
       or (new.author_id is distinct from old.author_id and new.author_id is not null)) then
    raise exception 'Una carta enviada no se puede modificar' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists couple_letters_immutable on public.couple_letters;
create trigger couple_letters_immutable before update on public.couple_letters
  for each row execute function public.couple_letters_immutable();
revoke execute on function public.couple_letters_immutable() from public, anon, authenticated;

-- Seguridad: nada de esto es accesible desde la API pública.
alter table public.couples enable row level security;
alter table public.couple_chapters enable row level security;
alter table public.couple_letters enable row level security;
alter table public.couple_media enable row level security;
alter table public.couple_objects enable row level security;
alter table public.couple_plans enable row level security;
revoke all on public.couples, public.couple_chapters, public.couple_letters, public.couple_media, public.couple_objects, public.couple_plans from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
