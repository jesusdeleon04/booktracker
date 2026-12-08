"""
Laboratorio del Atlas narrativo — endpoint SIN estado (prototipo).

    POST /api/atlas-lab/analyze   cuerpo: el Atlas en JSON  ->  informe

No lee ni escribe la base de datos: analiza lo que recibe y lo olvida. No está
registrado en `app.py`; para probarlo en desarrollo:

    # en create_app(), solo si se quiere probar:
    if os.environ.get("BOOKTRACKER_ATLAS_LAB") == "1":
        from routes import atlas_lab
        app.register_blueprint(atlas_lab.bp)

En modo multiusuario, `_require_login` de app.py ya exige sesión para /api/*.
La capa de ML no se ejecuta dentro de la petición salvo que se active
ATLAS_ML_IN_REQUEST=1 (necesita ~650 MB y varios segundos: ver docs/atlas-ia-propuesta.md).
"""
import os

from flask import Blueprint, request

from services.atlas import analyze
from services.atlas.report import AtlasTooLarge

from .common import fail, ok

bp = Blueprint("atlas_lab", __name__)


@bp.post("/api/atlas-lab/analyze")
def analyze_atlas():
    atlas = request.get_json(silent=True)
    if not isinstance(atlas, dict):
        return fail("Envía el Atlas como un objeto JSON.")
    want_ml = request.args.get("ml") == "1"
    if want_ml and os.environ.get("ATLAS_ML_IN_REQUEST") != "1":
        return fail("La capa de ML no está activada en este servidor.", 409)
    try:
        return ok(analyze(atlas, ml=want_ml))
    except AtlasTooLarge as exc:
        return fail(str(exc), 413)
