"""Laboratorio del Atlas narrativo (offline, sin base de datos, sin modelo de ML)."""
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from services.atlas import analyze  # noqa: E402
from services.atlas.graph import articulation_points, betweenness, communities  # noqa: E402
from services.atlas.schema import parse_date  # noqa: E402

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEMO = os.path.join(BACKEND, "scripts", "atlas_demo.json")


@pytest.fixture(scope="module")
def report():
    with open(DEMO, encoding="utf-8") as fh:
        return analyze(json.load(fh))


def codes(rep, code):
    return [f for f in rep["findings"] if f["code"] == code]


def text(rep):
    return "\n".join(f["message"] + " " + " ".join(f["evidence"]) for f in rep["findings"])


# ── errores sembrados en los datos ficticios ────────────────────────────────

def test_detects_wrong_age(report):
    conflicts = codes(report, "conflicto_temporal")
    assert any("tiene 25 años" in " ".join(f["evidence"]) for f in conflicts)


def test_detects_dead_character_in_later_event(report):
    conflicts = codes(report, "conflicto_temporal")
    hit = [f for f in conflicts if "Tomás Ferrer muere" in " ".join(f["evidence"])]
    assert hit and "tomas" in hit[0]["entities"] and "faro_nuevo" in hit[0]["entities"]


def test_memory_role_is_not_a_conflict(report):
    # Tomás aparece en «La carta sin remite» (1933) como recuerdo: no es un error.
    assert not any("carta sin remite" in " ".join(f["evidence"]).lower() for f in codes(report, "conflicto_temporal"))


def test_detects_ordering_cycle(report):
    cyc = [f for f in codes(report, "conflicto_temporal") if "huida" in " ".join(f["evidence"]).lower()]
    assert cyc and len(cyc[0]["evidence"]) == 3


def test_implausible_parent_age_is_a_warning_not_an_error(report):
    soft = codes(report, "inverosimilitud_temporal")
    assert soft and soft[0]["severity"] == "aviso" and "Marta" in " ".join(soft[0]["evidence"])


def test_infers_undated_event_window(report):
    inferred = {f["entities"][0]: f["message"] for f in codes(report, "fecha_deducida")}
    assert "entre 1930-12-02 y 1931-03-14" in inferred["incendio"]  # tras la muerte de Julián + 30 días, Tomás vivo


def test_infers_birth_from_age(report):
    assert any("Osorio" in f["message"] and "1871" in f["message"] for f in codes(report, "nacimiento_deducido"))


def test_ubiquity_and_flashback(report):
    assert any("Madrid" in f["message"] for f in codes(report, "ubicuidad"))
    assert codes(report, "analepsis") and all(f["severity"] == "dato" for f in codes(report, "analepsis"))


def test_relation_contradictions(report):
    assert any("Lucía" in f["message"] for f in codes(report, "relaciones_incompatibles") if f["severity"] == "error")
    ambivalent = [f for f in codes(report, "relaciones_incompatibles") if "Clara" in f["message"]]
    assert ambivalent and ambivalent[0]["severity"] == "aviso"
    assert codes(report, "lugar_circular") and codes(report, "matrimonios_solapados")


def test_isolated_and_patterns(report):
    assert [f["entities"] for f in codes(report, "personaje_aislado")] == [["relojero"]]
    assert any("Puerto Ceniza" in f["message"] for f in codes(report, "lugar_sin_uso"))
    assert any(set(f["entities"]) == {"elena", "ignacio", "osorio"} for f in codes(report, "triangulo_en_tension"))
    assert any("Tomás Ferrer" in f["message"] for f in codes(report, "parentesco_implicito"))


def test_themes_are_labelled_by_method(report):
    motifs = [m["term"] for m in report["themes"]["motifs"]]
    assert "reloj" in motifs  # «relojes» y «reloj» se agrupan
    assert any(p["phrase"] == "olor a sal" for p in report["themes"]["phrases"])
    assert any("Bruno" in f["message"] for f in codes(report, "nombre_no_registrado"))
    for f in report["findings"]:
        if f["area"] == "temas":
            assert f["method"] in ("estadistica", "heuristica", "modelo")
    assert "modelo" not in report["byMethod"]  # sin ml=True no se usa ningún modelo


def test_no_understanding_claims(report):
    words = text(report).lower()
    for claim in ("entiende", "comprende", "la ia sabe", "significa que"):
        assert claim not in words


# ── algoritmos ──────────────────────────────────────────────────────────────

def test_graph_algorithms():
    # dos triángulos unidos por «x»
    adj = {"a": {"b": 1, "x": 1}, "b": {"a": 1, "x": 1}, "x": {"a": 1, "b": 1, "c": 1, "d": 1},
           "c": {"x": 1, "d": 1}, "d": {"x": 1, "c": 1}}
    assert articulation_points(adj) == {"x"}
    bc = betweenness(adj)
    assert max(bc, key=bc.get) == "x" and bc["a"] == 0
    assert sorted(map(len, communities(adj))) in ([2, 3], [5])


def test_parse_date_precision():
    lo, hi, p = parse_date("1925-02")
    assert hi - lo == 27 and p == "mes"
    with pytest.raises(ValueError):
        parse_date("hace mucho")


def test_bad_input_is_reported_not_raised():
    rep = analyze({"characters": [{"id": "a", "name": "A", "born": "ayer"}],
                   "events": [{"id": "e", "participants": ["fantasma"], "place": "nada"}],
                   "relations": [{"source": "a", "target": "a", "type": "amigo_de"}]})
    found = {f["code"] for f in rep["findings"]}
    assert {"fecha_invalida", "referencia_rota", "autorrelacion"} <= found


def test_empty_atlas():
    rep = analyze({})
    assert rep["summary"]["error"] == 0 and rep["timeline"] == []


# ── aislamiento: no toca la app ni la base de datos ────────────────────────

def test_package_does_not_import_models_or_network():
    code = ("import sys; sys.path.insert(0, '.'); import services.atlas as a; "
            "bad = [m for m in ('models', 'flask_sqlalchemy', 'sqlalchemy', 'requests', 'services.http_client', "
            "'fastembed') if m in sys.modules]; print(','.join(bad))")
    out = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, capture_output=True, text=True, check=True)
    assert out.stdout.strip() == ""


def test_lab_endpoint_is_stateless_and_not_registered_by_default():
    from flask import Flask

    from app import create_app
    from routes import atlas_lab

    main = create_app("sqlite://")
    assert "atlas_lab" not in main.blueprints

    lab = Flask(__name__)
    lab.register_blueprint(atlas_lab.bp)
    c = lab.test_client()
    with open(DEMO, encoding="utf-8") as fh:
        r = c.post("/api/atlas-lab/analyze", json=json.load(fh))
    assert r.status_code == 200 and r.get_json()["data"]["summary"]["error"] >= 5
    assert c.post("/api/atlas-lab/analyze", data="x", content_type="text/plain").status_code == 400
    assert c.post("/api/atlas-lab/analyze?ml=1", json={}).status_code == 409
    big = {"characters": [{"id": f"c{i}"} for i in range(2001)]}
    assert c.post("/api/atlas-lab/analyze", json=big).status_code == 413


def test_ml_layer_degrades_gracefully_without_package():
    import importlib.util

    if importlib.util.find_spec("fastembed") is not None:
        pytest.skip("fastembed instalado: este test comprueba el caso sin él")
    with open(DEMO, encoding="utf-8") as fh:
        rep = analyze(json.load(fh), ml=True)
    assert rep["themes"]["ml"]["available"] is False
    assert codes(rep, "ml_no_disponible") and rep["summary"]["error"] >= 5  # el resto del análisis sigue
