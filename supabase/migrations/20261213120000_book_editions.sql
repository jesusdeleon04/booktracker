-- BookTracker · Ediciones guardadas de un libro del Estudio: cada una es una copia congelada (book_copies)
-- con su número y una nota. Solo aditivo y re-ejecutable (idempotente): una tabla nueva.
-- Requiere 20261209120000_libros_tertulia.sql (book_copies) y 20261211120000_libros_categorias.sql.
-- Seguridad: igual que el resto. El servidor Flask es el único cliente (RLS activado, sin políticas, sin
-- permisos para anon/authenticated).

CREATE TABLE IF NOT EXISTS public.book_editions (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	copy_id INTEGER NOT NULL,
	number INTEGER NOT NULL,
	note VARCHAR(200),
	created_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_book_edition_number UNIQUE (book_id, number),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE,
	FOREIGN KEY(copy_id) REFERENCES book_copies (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_book_editions_user_id ON public.book_editions (user_id);
CREATE INDEX IF NOT EXISTS ix_book_editions_book_id ON public.book_editions (book_id);
CREATE INDEX IF NOT EXISTS ix_book_editions_copy_id ON public.book_editions (copy_id);

alter table public.book_editions enable row level security;
revoke all on public.book_editions from anon, authenticated;
