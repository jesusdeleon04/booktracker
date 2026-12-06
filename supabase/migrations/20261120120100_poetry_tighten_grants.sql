-- BookTracker · poesía: el catálogo es de solo inserción para los usuarios.
-- Segunda mitad de la migración poetry_library (aplicada como poetry_tighten_grants). Re-ejecutable.

-- The catalog is append-only for users; nobody may truncate through the API roles.
revoke update, delete, truncate, references, trigger on public.poetry_authors, public.poetry_poems from authenticated;
revoke truncate, references, trigger on public.poetry_categories, public.poetry_collection, public.poetry_notes from authenticated;
