"""Atlas · banderas de entorno: el análisis pesado y Gemini apagados (Render) o encendidos (local, Cloud Run)."""
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

import config  # noqa: E402
from tests.test_atlas_api import base, ent, err  # noqa: E402
from tests.test_libros import new_book  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

HEAVY = ("ATLAS_HEAVY_ANALYSIS_ENABLED", "ATLAS_GEMINI_ENABLED", "ATLAS_GEMINI", "RENDER", "BOOKTRACKER_ENV")


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for name in HEAVY:
        monkeypatch.delenv(name, raising=False)


@pytest.fixture()
def book(c):
    return new_book(c, "Novela del Atlas")["id"]


def off(monkeypatch):
    monkeypatch.setenv("ATLAS_HEAVY_ANALYSIS_ENABLED", "false")
    monkeypatch.setenv("ATLAS_GEMINI_ENABLED", "false")


# ── defaults ────────────────────────────────────────────────────────────────


def test_default_is_on_locally():
    assert config.atlas_heavy_enabled() and config.atlas_gemini_enabled()


@pytest.mark.parametrize("var,val", [("RENDER", "true"), ("BOOKTRACKER_ENV", "production")])
def test_default_is_off_when_published(monkeypatch, var, val):
    monkeypatch.setenv(var, val)
    assert not config.atlas_heavy_enabled() and not config.atlas_gemini_enabled()


def test_explicit_flag_beats_the_published_default(monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    monkeypatch.setenv("ATLAS_HEAVY_ANALYSIS_ENABLED", "true")  # Cloud Run / a bigger plan
    assert config.atlas_heavy_enabled() and not config.atlas_gemini_enabled()


def test_old_gemini_switch_still_works(monkeypatch):
    monkeypatch.setenv("ATLAS_GEMINI", "0")
    assert not config.atlas_gemini_enabled()
    monkeypatch.setenv("ATLAS_GEMINI_ENABLED", "1")  # the new name wins
    assert config.atlas_gemini_enabled()


def test_capabilities_endpoint(c, monkeypatch):
    got = data(c.get(ANA, "/api/atlas/capabilities"))
    assert got["heavyAnalysis"] is True and got["gemini"] is True
    off(monkeypatch)
    got = data(c.get(ANA, "/api/atlas/capabilities"))
    assert got["heavyAnalysis"] is False and got["gemini"] is False
    assert "versión local" in got["message"]


# ── flags off: heavy routes answer a controlled notice ──────────────────────


def test_heavy_routes_answer_503_with_notice_when_off(c, book, monkeypatch):
    card = ent(c, book, "Marta")
    off(monkeypatch)
    calls = [
        ("post", base(book) + "/analyze", {}),
        ("get", "/api/atlas/runs/1", None),
        ("get", base(book) + "/families", None),
        ("post", base(book) + "/families/suggest", {"entityId": card["id"]}),
        ("post", base(book) + f"/entities/{card['id']}/gemini", {}),
        ("post", base(book) + "/resonances/arc/gemini", {"entity": card["id"], "from": 1, "to": 2}),
    ]
    for verb, path, body in calls:
        res = getattr(c, verb)(ANA, path, **({"json": body} if body is not None else {}))
        out = err(res, 503)
        assert out["code"] == "analysis_disabled" and "versión local" in out["error"], path


def test_manual_atlas_keeps_working_when_off(c, book, monkeypatch):
    off(monkeypatch)
    marta = ent(c, book, "Marta")
    other = ent(c, book, "Luis")
    data(c.patch(ANA, base(book) + f"/entities/{marta['id']}", json={"summary": "Nota a mano"}))
    data(c.post(ANA, base(book) + "/relations", json={"type": "afecto", "sourceId": marta["id"], "targetId": other["id"]}), 201)
    data(c.post(ANA, base(book) + f"/entities/{marta['id']}/aliases", json={"form": "la Marta"}), 201)
    assert len(data(c.get(ANA, base(book) + "/entities"))["entities"]) == 2
    for view in ("", "/graph", "/timeline", "/relations", "/resonances", "/orphans", "/footprint", "/table", "/config"):
        assert c.get(ANA, base(book) + view).status_code == 200, view


# ── flags on: the engine still runs ─────────────────────────────────────────


def test_heavy_analyze_works_when_on(c, book):
    res = c.post(ANA, base(book) + "/analyze", json={})
    assert res.status_code in (200, 202), res.get_json()
    run = res.get_json()["data"]
    assert c.get(ANA, f"/api/atlas/runs/{run['id']}").status_code == 200


# ── the published import stays light ────────────────────────────────────────


def test_importing_the_app_does_not_load_the_engine_when_published(tmp_path):
    code = (
        "import sys; sys.path.insert(0, '.'); import app; "
        "heavy = [m for m in sys.modules if m.split('.')[0] in ('numpy', 'google', 'pydantic') "
        "or m in ('services.atlas_gemini', 'services.atlas_runner', 'services.atlas_families', 'services.atlas_graph', "
        "'services.atlas_scan', 'services.atlas_timeline', 'services.atlas.semantic')]; "
        "import threading; "
        "assert not heavy, heavy; "
        "assert not [t for t in threading.enumerate() if t.name == 'atlas-runner']"
    )
    env = {**os.environ, "RENDER": "true", "BOOKTRACKER_DATA_DIR": str(tmp_path),
           "DATABASE_URL": "sqlite:///" + str(tmp_path / "x.db"), "BOOKTRACKER_AUTH": ""}
    env.pop("PYTEST_CURRENT_TEST", None)
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out = subprocess.run([sys.executable, "-c", code], cwd=root, env=env, capture_output=True, text=True)
    assert out.returncode == 0, out.stderr[-800:]
