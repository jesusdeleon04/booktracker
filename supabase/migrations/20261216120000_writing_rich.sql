-- BookTracker · Hoja con formato: el documento rico de un escrito, junto a su texto plano.
-- Solo aditivo y re-ejecutable: una columna nueva, vacía en todos los escritos que ya existen.
-- `content` (texto plano) sigue siendo el texto del escrito; `content_rich` (JSON) solo le da forma.

ALTER TABLE public.studio_writings ADD COLUMN IF NOT EXISTS content_rich TEXT;
