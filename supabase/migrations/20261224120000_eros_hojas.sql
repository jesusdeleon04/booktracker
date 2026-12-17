-- Eros · «Pegar al libro»: las hojas del álbum y las piezas pegadas en ellas. Solo tablas nuevas.
-- El servidor Flask es el único cliente y comprueba quién pregunta. RLS sin políticas y sin permisos para anon/authenticated.
-- SIN APLICAR: esta migración no se ha ejecutado contra ninguna base remota.
create table if not exists public.couple_pages (
	id SERIAL NOT NULL, 
	couple_id INTEGER NOT NULL, 
	author_id INTEGER, 
	position INTEGER NOT NULL, 
	paper VARCHAR(12) NOT NULL, 
	chapter_id INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_couple_page_paper CHECK (paper in ('kraft', 'marfil', 'cuaderno', 'cartulina', 'pergamino', 'algodon')), 
	FOREIGN KEY(couple_id) REFERENCES couples (id) ON DELETE CASCADE, 
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(chapter_id) REFERENCES couple_chapters (id) ON DELETE SET NULL
);
create index if not exists ix_couple_pages_chapter_id on public.couple_pages (chapter_id);
create index if not exists ix_couple_pages_couple_id on public.couple_pages (couple_id);
create table if not exists public.couple_page_items (
	id SERIAL NOT NULL, 
	couple_id INTEGER NOT NULL, 
	page_id INTEGER NOT NULL, 
	author_id INTEGER, 
	ref_kind VARCHAR(10) NOT NULL, 
	ref_id INTEGER, 
	x FLOAT NOT NULL, 
	y FLOAT NOT NULL, 
	rot FLOAT NOT NULL, 
	z INTEGER NOT NULL, 
	size FLOAT NOT NULL, 
	fix_style VARCHAR(12) NOT NULL, 
	caption VARCHAR(200) NOT NULL, 
	note TEXT NOT NULL, 
	locked BOOLEAN NOT NULL, 
	author_fields TEXT, 
	origin VARCHAR(8) NOT NULL, 
	sync_state VARCHAR(10) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_couple_item_ref CHECK (ref_kind in ('plan', 'letter', 'object', 'keepsake', 'note')), 
	CONSTRAINT ck_couple_item_fix CHECK (fix_style in ('washi', 'esquineras', 'clip', 'alfiler', 'boleto', 'marco', 'marcapaginas', 'sobre')), 
	CONSTRAINT ck_couple_item_origin CHECK (origin in ('author', 'synced')), 
	CONSTRAINT ck_couple_item_sync CHECK (sync_state in ('clean', 'dirty', 'conflict')), 
	FOREIGN KEY(couple_id) REFERENCES couples (id) ON DELETE CASCADE, 
	FOREIGN KEY(page_id) REFERENCES couple_pages (id) ON DELETE CASCADE, 
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE SET NULL
);
create index if not exists ix_couple_page_items_couple_id on public.couple_page_items (couple_id);
create index if not exists ix_couple_page_items_page_id on public.couple_page_items (page_id);
alter table public.couple_pages enable row level security;
alter table public.couple_page_items enable row level security;
revoke all on public.couple_pages, public.couple_page_items from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
