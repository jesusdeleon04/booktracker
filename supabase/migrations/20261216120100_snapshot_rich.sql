-- BookTracker · Las versiones guardadas conservan también el formato.
-- Solo aditivo y re-ejecutable. Va después de 20261215120000_writing_snapshots.

ALTER TABLE public.writing_snapshots ADD COLUMN IF NOT EXISTS content_rich TEXT;
