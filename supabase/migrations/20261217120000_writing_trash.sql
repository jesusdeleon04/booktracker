-- BookTracker · Papelera: un escrito eliminado se guarda 30 días antes de borrarse.
-- Solo aditivo y re-ejecutable: una columna nueva, vacía en todos los escritos que ya existen.

ALTER TABLE public.studio_writings ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITHOUT TIME ZONE;
