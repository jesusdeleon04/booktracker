-- BookTracker · Writer's Studio: libros por categoría (la ficha de cada categoría leída como libro).
-- Solo aditivo: una tabla nueva. No toca ni borra datos. Re-ejecutable (idempotente).
-- Seguridad: igual que el resto. El servidor Flask es el único cliente de la tabla (RLS activado,
-- sin políticas, sin permisos para anon/authenticated). Los EPUB se generan bajo demanda y se guardan
-- en una caché de archivos del servidor; nunca en la base de datos.

CREATE TABLE IF NOT EXISTS public.studio_books (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	category_id INTEGER NOT NULL,
	title VARCHAR(200),
	subtitle VARCHAR(200),
	author VARCHAR(120),
	dedication TEXT,
	epigraph TEXT,
	preface TEXT,
	cover_image_id INTEGER,
	edition VARCHAR(24),
	chapters TEXT,
	version INTEGER NOT NULL,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	updated_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	CONSTRAINT uq_studio_book_category UNIQUE (user_id, category_id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(category_id) REFERENCES studio_categories (id) ON DELETE CASCADE,
	FOREIGN KEY(cover_image_id) REFERENCES studio_images (id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS ix_studio_books_user_id ON public.studio_books (user_id);
CREATE INDEX IF NOT EXISTS ix_studio_books_category_id ON public.studio_books (category_id);

alter table public.studio_books enable row level security;
revoke all on public.studio_books from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
