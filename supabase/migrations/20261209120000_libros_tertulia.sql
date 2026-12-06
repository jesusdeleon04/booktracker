-- BookTracker · Tertulia: libros del Estudio publicados y enviados (Etapa 3).
-- Solo aditivo: tablas nuevas. No toca ni borra datos. Re-ejecutable (idempotente).
-- Seguridad: igual que el resto de la Tertulia. El servidor Flask es el único cliente (RLS activado,
-- sin políticas, sin permisos para anon/authenticated). La copia congelada guarda los medios en la base
-- (el bucket del estudio es privado de cada autor y el servidor no usa service_role).

CREATE TABLE IF NOT EXISTS public.book_copies (
	id SERIAL NOT NULL,
	owner_id INTEGER,
	title VARCHAR(300) NOT NULL,
	subtitle VARCHAR(300),
	author_name VARCHAR(200),
	dedication TEXT,
	epigraph TEXT,
	preface TEXT,
	edition VARCHAR(24) NOT NULL,
	chapters TEXT,
	cover_data BYTEA,
	cover_mime VARCHAR(40),
	cover_width INTEGER,
	cover_height INTEGER,
	word_count INTEGER,
	chapter_count INTEGER,
	media_bytes BIGINT,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(owner_id) REFERENCES users (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_book_copies_owner_id ON public.book_copies (owner_id);

CREATE TABLE IF NOT EXISTS public.book_copy_media (
	id SERIAL NOT NULL,
	copy_id INTEGER NOT NULL,
	token VARCHAR(40) NOT NULL,
	kind VARCHAR(8) NOT NULL,
	mime VARCHAR(40),
	ext VARCHAR(8),
	width INTEGER,
	height INTEGER,
	size_bytes BIGINT,
	data BYTEA NOT NULL,
	PRIMARY KEY (id),
	UNIQUE (token),
	CONSTRAINT ck_book_media_kind CHECK (kind in ('image', 'audio')),
	FOREIGN KEY(copy_id) REFERENCES book_copies (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_book_copy_media_copy_id ON public.book_copy_media (copy_id);

CREATE TABLE IF NOT EXISTS public.published_books (
	id SERIAL NOT NULL,
	author_id INTEGER NOT NULL,
	copy_id INTEGER NOT NULL,
	source_category_id INTEGER,
	client_key VARCHAR(64) NOT NULL,
	audience VARCHAR(8) NOT NULL,
	download_allowed BOOLEAN NOT NULL DEFAULT FALSE,
	published_at TIMESTAMP WITHOUT TIME ZONE,
	updated_at TIMESTAMP WITHOUT TIME ZONE,
	withdrawn_at TIMESTAMP WITHOUT TIME ZONE,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_published_book_once UNIQUE (author_id, client_key),
	CONSTRAINT ck_published_book_audience CHECK (audience in ('private', 'friends')),
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(copy_id) REFERENCES book_copies (id) ON DELETE RESTRICT,
	FOREIGN KEY(source_category_id) REFERENCES studio_categories (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_published_books_author_id ON public.published_books (author_id);
CREATE INDEX IF NOT EXISTS ix_published_books_copy_id ON public.published_books (copy_id);
CREATE INDEX IF NOT EXISTS ix_published_books_source_category_id ON public.published_books (source_category_id);
CREATE INDEX IF NOT EXISTS ix_published_books_published_at ON public.published_books (published_at);

CREATE TABLE IF NOT EXISTS public.published_book_reactions (
	id SERIAL NOT NULL,
	book_id INTEGER NOT NULL,
	user_id INTEGER NOT NULL,
	reaction VARCHAR(16) NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_published_book_reaction UNIQUE (book_id, user_id),
	FOREIGN KEY(book_id) REFERENCES published_books (id) ON DELETE CASCADE,
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_published_book_reactions_book_id ON public.published_book_reactions (book_id);
CREATE INDEX IF NOT EXISTS ix_published_book_reactions_user_id ON public.published_book_reactions (user_id);

CREATE TABLE IF NOT EXISTS public.published_book_comments (
	id SERIAL NOT NULL,
	book_id INTEGER NOT NULL,
	thread_user_id INTEGER NOT NULL,
	author_id INTEGER NOT NULL,
	body VARCHAR(1000) NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(book_id) REFERENCES published_books (id) ON DELETE CASCADE,
	FOREIGN KEY(thread_user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_published_book_comments_book_id ON public.published_book_comments (book_id);
CREATE INDEX IF NOT EXISTS ix_published_book_comments_thread_user_id ON public.published_book_comments (thread_user_id);
CREATE INDEX IF NOT EXISTS ix_published_book_comments_created_at ON public.published_book_comments (created_at);

CREATE TABLE IF NOT EXISTS public.book_gifts (
	id SERIAL NOT NULL,
	sender_id INTEGER,
	sender_name VARCHAR(120) NOT NULL,
	sender_username VARCHAR(30),
	copy_id INTEGER NOT NULL,
	client_key VARCHAR(64) NOT NULL,
	note VARCHAR(500),
	download_allowed BOOLEAN NOT NULL DEFAULT FALSE,
	sent_at TIMESTAMP WITHOUT TIME ZONE,
	sender_hidden_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_book_gift_once UNIQUE (sender_id, client_key),
	FOREIGN KEY(sender_id) REFERENCES users (id) ON DELETE SET NULL,
	FOREIGN KEY(copy_id) REFERENCES book_copies (id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS ix_book_gifts_sender_id ON public.book_gifts (sender_id);
CREATE INDEX IF NOT EXISTS ix_book_gifts_copy_id ON public.book_gifts (copy_id);
CREATE INDEX IF NOT EXISTS ix_book_gifts_sent_at ON public.book_gifts (sent_at);

CREATE TABLE IF NOT EXISTS public.book_gift_recipients (
	id SERIAL NOT NULL,
	gift_id INTEGER NOT NULL,
	recipient_id INTEGER NOT NULL,
	recipient_name VARCHAR(120) NOT NULL,
	delivered_at TIMESTAMP WITHOUT TIME ZONE,
	read_at TIMESTAMP WITHOUT TIME ZONE,
	hidden_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_book_gift_recipient UNIQUE (gift_id, recipient_id),
	FOREIGN KEY(gift_id) REFERENCES book_gifts (id) ON DELETE CASCADE,
	FOREIGN KEY(recipient_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_book_gift_recipients_gift_id ON public.book_gift_recipients (gift_id);
CREATE INDEX IF NOT EXISTS ix_book_gift_recipients_recipient_id ON public.book_gift_recipients (recipient_id);
CREATE INDEX IF NOT EXISTS ix_book_gift_recipients_delivered_at ON public.book_gift_recipients (delivered_at);

alter table public.book_copies enable row level security;
alter table public.book_copy_media enable row level security;
alter table public.published_books enable row level security;
alter table public.published_book_reactions enable row level security;
alter table public.published_book_comments enable row level security;
alter table public.book_gifts enable row level security;
alter table public.book_gift_recipients enable row level security;
revoke all on public.book_copies, public.book_copy_media, public.published_books, public.published_book_reactions,
	public.published_book_comments, public.book_gifts, public.book_gift_recipients from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
