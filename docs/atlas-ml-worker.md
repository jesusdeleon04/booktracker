# Atlas narrativo · el worker de ML (opcional)

La capa de ML del Atlas es opcional y está apagada por defecto. Con ella apagada, el Atlas funciona entero con reglas y da exactamente el mismo resultado. Nada de esto está desplegado.

## Qué hace

- **spaCy `es_core_news_sm`** propone personas y lugares que las reglas no encontraron (con al menos 2 apariciones, nunca en poemas).
- **FastEmbed** (la capa que ya existe en `backend/services/atlas/themes.py`) señala ecos entre pasajes de capítulos distintos. Llegan como hallazgos `eco` y la vista de Resonancias los dibuja como arcos de tipo «eco».

Todo nace `generated_unconfirmed`, con método `modelo`, y pasa por el mismo reconciliador que las reglas. No toca nada que el autor haya editado o fijado, y lo descartado no vuelve. Los modelos se ejecutan en la propia máquina: los manuscritos no salen de ella.

## Por qué un proceso aparte

El servidor web nunca importa spaCy ni FastEmbed; lo vigila `backend/tests/test_atlas_ml.py`. Los modelos necesitan cerca de 1 GB de memoria, más de lo que tiene el plan del servidor web. Por eso viven en un worker con su propia memoria.

## Cómo se activa

1. En el servidor web y en el worker, `ATLAS_ML=worker`. Así cada análisis queda marcado para la capa de ML (`atlas_runs.ml = true`). El servidor web sigue sin ejecutarla.
2. En el worker, y solo en él:
   ```
   pip install spacy fastembed
   python -m spacy download es_core_news_sm
   ```
3. Arranca el worker con la misma `DATABASE_URL` que el servidor web:
   ```
   ATLAS_ML=worker python backend/scripts/atlas_ml_worker.py           # revisa cada 60 s
   ATLAS_ML=worker python backend/scripts/atlas_ml_worker.py --once    # una pasada
   ```
   Cada análisis terminado y marcado recibe su pasada de ML una sola vez (`scope.ml_done`).

## Despliegue sugerido (no hecho)

Un servicio en segundo plano (*background worker*) con al menos 1 GB de memoria, el mismo repositorio y las variables `DATABASE_URL` y `ATLAS_ML=worker`. Como orden de arranque, la del punto 3. Sin puertos públicos: no sirve peticiones.

Variables opcionales: `ATLAS_SPACY_MODEL` (por defecto `es_core_news_sm`) y `ATLAS_ML_MODEL` (el modelo de FastEmbed de `themes.py`).
