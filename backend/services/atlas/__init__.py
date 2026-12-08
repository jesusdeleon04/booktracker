"""
Atlas narrativo — laboratorio de análisis (prototipo).

Paquete aislado: no importa `models`, no abre la base de datos y no hace
peticiones de red. Recibe un Atlas como diccionario (personajes, lugares,
acontecimientos, relaciones, escritos) y devuelve hallazgos.

Cada hallazgo declara el método que lo produjo:

* "regla"        — algoritmo determinista sobre los datos que registró el escritor.
* "estadistica"  — recuento o frecuencia sobre el texto (sin modelo entrenado).
* "heuristica"   — regla aproximada que puede equivocarse (p. ej. mayúsculas = nombre).
* "modelo"       — vector de un modelo de ML local; mide cercanía, no comprensión.

Uso:
    from services.atlas import analyze
    report = analyze(atlas_dict)               # determinista
    report = analyze(atlas_dict, ml=True)      # + capa de ML local (opcional)
"""
from .report import analyze  # noqa: F401
