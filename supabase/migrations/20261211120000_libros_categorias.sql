-- BookTracker · Un libro es lo que antes era una categoría (mismo id). E1: datos y compatibilidad.
-- Solo aditivo: una tabla nueva y columnas nuevas con valores por defecto. No mueve, copia ni borra datos
-- (el orden y las secciones de un libro se guardan en `book_items` la primera vez que la persona edita su
-- estructura). Re-ejecutable (idempotente).
-- Seguridad: igual que el resto. El servidor Flask es el único cliente de la tabla (RLS activado, sin
-- políticas, sin permisos para anon/authenticated).
-- La profundidad máxima del árbol (3 niveles) la comprueba el servidor, no la base de datos.

-- Ficha del libro: tipo, estado, datos reservados (JSON en texto) y obra a la que pertenece (reservado).
alter table public.studio_books add column if not exists kind VARCHAR(24);
alter table public.studio_books add column if not exists state VARCHAR(16);
alter table public.studio_books add column if not exists extra TEXT;
alter table public.studio_books add column if not exists work_id INTEGER;

-- Escritos: tipo, etiquetas (JSON en texto) y estado (borrador | revisado | terminado).
alter table public.studio_writings add column if not exists kind VARCHAR(24);
alter table public.studio_writings add column if not exists tags TEXT;
alter table public.studio_writings add column if not exists status VARCHAR(12) NOT NULL DEFAULT 'draft';

-- Estructura del libro: escritos (propios o invitados, por referencia), secciones y piezas editoriales.
CREATE TABLE IF NOT EXISTS public.book_items (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	book_id INTEGER NOT NULL,
	parent_id INTEGER,
	kind VARCHAR(12) NOT NULL,
	writing_id INTEGER,
	matter_kind VARCHAR(24),
	zone VARCHAR(8),
	title VARCHAR(300),
	body TEXT,
	position INTEGER,
	included BOOLEAN NOT NULL,
	extra TEXT,
	created_at TIMESTAMP WITHOUT TIME ZONE,
	updated_at TIMESTAMP WITHOUT TIME ZONE,
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE,
	FOREIGN KEY(book_id) REFERENCES studio_categories (id) ON DELETE CASCADE,
	FOREIGN KEY(parent_id) REFERENCES book_items (id) ON DELETE CASCADE,
	FOREIGN KEY(writing_id) REFERENCES studio_writings (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_book_items_user_id ON public.book_items (user_id);
CREATE INDEX IF NOT EXISTS ix_book_items_book_id ON public.book_items (book_id);
CREATE INDEX IF NOT EXISTS ix_book_items_parent_id ON public.book_items (parent_id);
CREATE INDEX IF NOT EXISTS ix_book_items_writing_id ON public.book_items (writing_id);

alter table public.book_items enable row level security;
revoke all on public.book_items from anon, authenticated;
revoke usage on all sequences in schema public from anon, authenticated;
