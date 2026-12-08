# Inteligencia propia para el Atlas narrativo — propuesta técnica y prototipo

Estado: **prototipo de laboratorio** (diciembre de 2026). No modifica la base de datos, no añade tablas,
no está registrado en `app.py` y no usa ninguna API comercial de IA.

---

## 1. Lo que hay hoy y dónde encaja

**Arquitectura actual (relevante para esta decisión)**

| Pieza | Situación | Consecuencia para el Atlas |
| --- | --- | --- |
| Backend | Flask monolítico, `gunicorn --workers 1 --threads 8` | Todo lo que se ejecute en una petición comparte proceso y RAM con el resto de la app. |
| Despliegue | Render, plan gratis: 512 MB, 0,1 CPU | Cualquier modelo de ML local (≥ 535 MB medidos) **no cabe** en el proceso web. |
| Datos | SQLite en local, Postgres (Supabase) en producción | Los análisis deben ser funciones puras sobre los datos de **un** usuario. |
| Esquema | `create_all()` + `_add_missing_columns()` al arrancar | **Riesgo:** registrar un modelo SQLAlchemy nuevo crea la tabla en la base a la que apunte `DATABASE_URL` en el siguiente arranque. Por eso el prototipo no define modelos. |
| Writer's Studio | `studio_writings` (texto plano), categorías, imágenes | Fuente de texto para el análisis temático. El Atlas (personajes, lugares, acontecimientos) **aún no existe** como datos. |
| Vectores | `services/embeddings.py`: léxico en Python puro; opcional FastEmbed (`BOOKTRACKER_EMBEDDINGS=onnx`) | Ya existe el patrón «determinista por defecto, ML opcional y en segundo plano». El prototipo lo sigue. |
| Temas | `services/taxonomy.py`: 23 temas con vocabulario es/en/fr/de | Se reutiliza (solo lectura) como capa léxica de temas. |

**Integración elegida (sin tocar nada existente)**

```
backend/services/atlas/      paquete nuevo, aislado (no importa models, ni SQLAlchemy, ni requests)
  schema.py                  formato del Atlas, fechas parciales, validación
  timeline.py                coherencia temporal (Red Temporal Simple)
  graph.py                   relaciones narrativas (grafos + reglas de parentesco)
  themes.py                  temas: TF-IDF, motivos, presencia; capa ML opcional
  report.py                  orquesta, limita tamaño, etiqueta cada hallazgo con su método
backend/routes/atlas_lab.py  POST /api/atlas-lab/analyze, sin estado, NO registrado
backend/scripts/atlas_lab.py CLI de prueba
backend/scripts/atlas_demo.json  Atlas ficticio con errores sembrados
backend/tests/test_atlas.py  19 tests (incluye que el paquete no carga models ni red)
```

El contrato es un diccionario JSON (ver `schema.py`). Cuando el Atlas tenga tablas, bastará un
adaptador «filas → diccionario»; los algoritmos no cambian.

---

## 2. Regla de honestidad: qué es cada cosa

Cada hallazgo del informe lleva un campo `method`:

| Método | Qué hace realmente | Qué **no** hace |
| --- | --- | --- |
| `regla` | Algoritmo determinista sobre los datos que escribió el autor. Reproducible. | No lee el manuscrito ni interpreta. |
| `estadistica` | Cuenta palabras y frecuencias. | No sabe de qué trata el texto. |
| `heuristica` | Regla aproximada sobre el texto (mayúsculas = nombre propio, nombre visible = presencia). | Falla con pronombres, apodos, inicios de verso. |
| `modelo` | Vectores de un modelo de ML entrenado por terceros: cercanía numérica entre pasajes. | No comprende, no interpreta, no explica por qué. |

Ningún mensaje del sistema dice «entiende» o «comprende»; hay un test que lo vigila.

---

## 3. Comparativa de alternativas

### 3.1 Relaciones narrativas

| Opción | Tipo | Coste | Ventajas | Inconvenientes | Decisión |
| --- | --- | --- | --- | --- | --- |
| **Python puro** (BFS, Brandes, Tarjan, propagación de etiquetas, equilibrio estructural) | Determinista | 0 dependencias; < 40 MB con 300 personajes | Cabe en Render; explicable; testeable | Hay que mantener los algoritmos | **Elegida** |
| NetworkX | Determinista | Paquete Python puro, pocos MB | Cientos de algoritmos (Louvain, k-core, caminos) | Una dependencia más; misma velocidad | Fase 2, si hace falta Louvain |
| igraph | Determinista (C) | Rueda binaria | Muy rápido | GPL; innecesario a esta escala | No |
| Base de datos de grafos (Neo4j…) | Infraestructura | Servicio aparte | Consultas de caminos | Otro servidor, otra copia de datos privados | No |
| Predicción de enlaces con ML (GNN) | ML | Entrenamiento + GPU | Sugerir vínculos «probables» | No hay datos de entrenamiento; resultados inexplicables | No |

### 3.2 Coherencia temporal

| Opción | Tipo | Ventajas | Inconvenientes | Decisión |
| --- | --- | --- | --- | --- |
| **Red Temporal Simple (STN)** + Bellman-Ford | Determinista | Detecta incoherencias y **explica** cuáles datos chocan (el ciclo negativo); deduce ventanas de fechas no escritas | Solo restricciones de diferencia (no «A o B») | **Elegida** |
| Álgebra de intervalos de Allen | Determinista | Relaciones cualitativas («durante», «se solapa») | Consistencia general NP-completa | Fase 2, subconjunto tratable |
| Solver de restricciones (OR-Tools CP-SAT) | Determinista | Disyunciones, calendarios, duraciones | Dependencia nativa (~decenas de MB) | Si se necesitan disyunciones |
| Etiquetadores temporales (HeidelTime, Añotador, TEI2GO) | Reglas / ML | Extraer fechas del **texto** | Java + TreeTagger, o modelos; esperan prosa periodística | Fase 3: sugerir fechas al autor, nunca rellenar solas |

### 3.3 Análisis temático

| Opción | Tipo | Memoria aprox. | Ventajas | Inconvenientes | Decisión |
| --- | --- | --- | --- | --- | --- |
| **TF-IDF + n-gramas + vocabulario de la app** | Estadística | ~0 | Instantáneo, transparente, cabe en Render | No capta sinónimos ni metáforas | **Elegida (base)** |
| YAKE | Estadística | Pequeña | Palabras clave sin entrenamiento | Mismo techo semántico que TF-IDF | Opcional |
| spaCy `es_core_news_sm` | ML (modelo pequeño) | rueda de ~13 MB | Lemas, categorías gramaticales, entidades (personas, lugares) | NER entrenado con prensa; revisar la licencia del modelo antes de distribuir | Fase 3: sugerir personajes y lugares del texto |
| spaCy `md` / `lg` | ML | ~42 MB / ~570 MB | Vectores de palabras | `lg` no cabe en Render | No en web |
| **Sentence embeddings locales (FastEmbed + ONNX)** | ML | **656 MB medidos** (MiniLM multilingüe) | Agrupa pasajes parecidos aunque usen otras palabras; multilingüe; ya usado por la app | No cabe en 512 MB; parecido ≠ tema | **Elegida como capa opcional**, en worker |
| KeyBERT / BERTopic | ML | GB (PyTorch, UMAP, HDBSCAN) | Temas con etiquetas legibles | Pesado; resultados variables con poco texto | No; se imita con c-TF-IDF sobre los vectores de FastEmbed |
| LLM local (llama.cpp/Ollama, 1–8 B parámetros) | ML generativo | 2–8 GB | Puede redactar explicaciones | Alucina; caro; lento en CPU; difícil de auditar | No para detectar errores; quizá para redactar, más adelante |

---

## 4. Medidas (este prototipo)

Medidas en el entorno de desarrollo Linux, un hilo, orientativas:

| Escenario | Tiempo | RAM pico del proceso |
| --- | --- | --- |
| Atlas ficticio (10 personajes, 11 acontecimientos, 4 capítulos), determinista | 14 ms | 17 MB |
| Atlas sintético grande (300 personajes, 1.500 acontecimientos, 2.000 relaciones, 800 restricciones, 50 capítulos × 3.000 palabras), determinista | 5,5 s (relaciones 0,7; tiempo 1,5; temas 3,3) | 37 MB |
| Atlas ficticio + capa ML (MiniLM multilingüe, 13 pasajes) | 4 s (carga 1,8 + vectores 2,1) | 656 MB |

El README ya recoge 535 MB para `multilingual-e5-small` int8. Conclusión: la capa ML **no puede** vivir en el
servicio web actual.

---

## 5. Escalar a muchos usuarios

1. **Determinista en la petición, ML fuera.** Las reglas son funciones puras: se pueden ejecutar en la
   petición con los límites de `report.py` (2.000 personajes, 5.000 acontecimientos, 2 M caracteres).
   Para atlas grandes, mejor como tarea en segundo plano.
2. **Worker de ML separado** (otro servicio con ≥ 1 GB): cola de trabajos, modelo precargado una vez,
   lotes, `HF_HUB_OFFLINE=1`. El proceso web nunca carga el modelo.
3. **Caché por contenido**: hash del Atlas + versión del algoritmo → informe. Si nada cambió, no se recalcula.
4. **Incrementalidad** (fase 2): solo reanalizar el capítulo editado; la STN admite comprobación incremental.
5. **Aislamiento**: cada análisis recibe los datos de un único usuario; no hay modelos entrenados con
   manuscritos de nadie.

## 6. Privacidad

* El paquete no importa `requests` ni el cliente HTTP de la app (lo comprueba un test).
* El modelo de ML se descarga una sola vez (pesos, de entrada) y se ejecuta en local. En producción:
  incluirlo en la imagen y fijar `HF_HUB_OFFLINE=1`.
* El endpoint de laboratorio no guarda nada. Cuando haya tablas del Atlas, heredarán el cierre RLS de
  `_lock_down_postgres()` y la regla de «todo por `user_id`».
* No se registran textos en logs; los informes citan como mucho 140 caracteres del propio usuario.

## 7. Hoja de ruta

| Fase | Qué | Requisito previo |
| --- | --- | --- |
| 0 (hecho) | Laboratorio aislado con datos ficticios | — |
| 1 | Tablas del Atlas (`atlas_characters`, `atlas_places`, `atlas_events`, `atlas_relations`…) **por migración revisada de Supabase**, no por `create_all()` | Tu aprobación del esquema |
| 2 | Panel «Revisión del Atlas» en el Estudio: hallazgos por gravedad y método, cronología deducida, grafo | Fase 1 |
| 3 | Extracción asistida: spaCy propone personajes/lugares/fechas; el autor confirma | Evaluar licencia y precisión en prosa literaria |
| 4 | Worker de ML: grupos semánticos, ecos entre capítulos, búsqueda por parecido | Servicio con ≥ 1 GB |
| 5 | Evaluación con atlas reales anotados a mano (precisión/cobertura por tipo de hallazgo) | Datos de prueba consentidos |

## 8. Cómo probarlo

```bash
python backend/scripts/atlas_lab.py                  # informe legible del Atlas ficticio
python backend/scripts/atlas_lab.py --json           # informe completo
python backend/scripts/atlas_lab.py mi_atlas.json    # tu propio Atlas
pip install -r backend/requirements-embeddings.txt   # opcional, para:
python backend/scripts/atlas_lab.py --ml
python -m pytest backend/tests/test_atlas.py -q
```

## Fuentes

* Dechter, Meiri y Pearl (1991), *Temporal constraint networks* — base de la STN.
* Brandes (2001), *A faster algorithm for betweenness centrality*.
* Raghavan, Albert y Kumara (2007), propagación de etiquetas.
* Cartwright y Harary (1956), equilibrio estructural.
* [Modelos de spaCy para español](https://spacy.io/models/es) · [es_core_news_lg en Hugging Face](https://huggingface.co/spacy/es_core_news_lg)
* [FastEmbed](https://github.com/qdrant/fastembed) · [Modelos soportados](https://qdrant.tech/documentation/embeddings/fastembed/)
* [HeidelTime](https://github.com/HeidelTime/heideltime) · [py_heideltime](https://pypi.org/project/py-heideltime)
* [Benchmark de extracción de palabras clave en español (SEPLN 2024)](https://besaya.infor.uva.es/sepln24/paper12.pdf)
