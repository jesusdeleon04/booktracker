"""Atlas narrativo · Fase 10: the optional ML layer lives in a worker. The web process never imports spaCy or
FastEmbed; with ML off the Atlas is exactly what the rules give; with a (fake) model, proposals go through the
same reconciler as everything else."""
import json
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from tests.test_atlas_api import base, ent  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEXT = "Rosa vio a Gervasio en Coyoacán. Gervasio no habló. Luego Gervasio volvió a Coyoacán con Rosa."


def test_the_web_process_never_imports_spacy_or_fastembed():
    data_dir = tempfile.mkdtemp()
    code = f"""
import os, sys, json
os.environ['BOOKTRACKER_DATA_DIR'] = {json.dumps(data_dir)}
os.environ['DATABASE_URL'] = 'sqlite:///' + os.path.join({json.dumps(data_dir)}, 'w.db')
os.environ['BOOKTRACKER_AUTH'] = ''
os.environ['ATLAS_ML'] = 'worker'
sys.path.insert(0, '.')
from app import create_app
a = create_app(os.environ['DATABASE_URL'])
c = a.test_client()
b = c.post('/api/studio/books', json={{'name': 'X'}}).get_json()['data']['id']
c.post('/api/studio/writings', json={{'title': 'Uno', 'content': {json.dumps(TEXT)}, 'bookId': b, 'clientKey': 'k1'}})
r = c.post(f'/api/atlas/books/{{b}}/analyze').get_json()['data']
while r['status'] in ('queued', 'running'):
    r = c.get(f"/api/atlas/runs/{{r['id']}}").get_json()['data']
print(json.dumps([m for m in ('spacy', 'fastembed', 'services.atlas_ml', 'onnxruntime') if m in sys.modules]))
"""
    out = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, capture_output=True, text=True, timeout=180)
    assert out.returncode == 0, out.stderr[-2000:]
    assert json.loads(out.stdout.strip().splitlines()[-1]) == []


def _snapshot(c, book):
    ents = sorted((e["name"], e["kind"], e["origin"], e["method"]) for e in data(c.get(ANA, base(book) + "/entities"))["entities"])
    rels = sorted((r["sourceId"], r["targetId"], r["type"]) for r in data(c.get(ANA, base(book) + "/relations"))["relations"])
    finds = sorted((f["code"], tuple(f["entityIds"])) for f in data(c.get(ANA, base(book) + "/findings"))["findings"])
    return ents, rels, finds


def test_with_ml_off_the_atlas_is_what_the_rules_give(app, c, monkeypatch):
    results = []
    for setting in (None, "off", "worker"):  # «worker» only marks the run: the web process adds nothing
        if setting is None:
            monkeypatch.delenv("ATLAS_ML", raising=False)
        else:
            monkeypatch.setenv("ATLAS_ML", setting)
        book = new_book(c, f"Libro {setting}")["id"]
        write(c, f"Uno {setting}", book, content=TEXT)
        ent(c, book, "Rosa")
        analyze(c, book)
        results.append(_snapshot(c, book))
    assert results[0] == results[1] == results[2]


def test_the_worker_proposes_through_the_reconciler(app, c, monkeypatch):
    from atlas_models import AtlasRun
    from models import db
    from services import atlas_ml

    monkeypatch.setenv("ATLAS_ML", "worker")
    book = new_book(c, "Con modelo")["id"]
    w1 = write(c, "Uno", book, content=TEXT)
    w2 = write(c, "Dos", book, content="Otra noche, lejos de todo.")
    ent(c, book, "Rosa")
    analyze(c, book)

    def fake_ner(text):
        out = []
        for word, label in (("Gervasio", "PER"), ("Coyoacán", "LOC"), ("Rosa", "PER")):
            i = text.find(word)
            while i >= 0:
                out.append((label, i, i + len(word)))
                i = text.find(word, i + 1)
        return out

    def fake_echoes(writings):
        a = {"writing": w1["id"], "chapter": 1, "text": TEXT}
        b = {"writing": w2["id"], "chapter": 2, "text": "Otra noche, lejos de todo."}
        return [(0.9, a, b)]

    with app.app_context():
        assert [r.id for r in atlas_ml.pending_runs()]
        run = atlas_ml.pending_runs()[0]
        stats = atlas_ml.analyze_run(run, ner=fake_ner, echoes=fake_echoes)
        assert stats["fichas"]["created"] >= 1 and stats["ecos"] == 1
        assert atlas_ml.pending_runs() == []                      # done once
        assert db.session.get(AtlasRun, run.id).scope["ml_done"] is True
    ents = {e["name"]: e for e in data(c.get(ANA, base(book) + "/entities"))["entities"]}
    model = [e for e in ents.values() if e["method"] == "modelo"]
    assert {(e["name"], e["kind"]) for e in model} >= {("Coyoacán", "lugar")}
    assert all(e["origin"] == "generated_unconfirmed" and e["stage"] == "buzon" for e in model)
    assert ents["Rosa"]["origin"] == "author_written" and ents["Rosa"]["method"] is None   # the author's card is untouched
    eco = [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == "eco"]
    assert eco and eco[0]["method"] == "modelo"
    arcs = data(c.get(ANA, base(book) + "/resonances"))["arcs"]
    assert any(a["kind"] == "eco" and a["method"] == "modelo" for a in arcs)
    # a dismissed model proposal does not come back on the next pass
    coy = next(e for e in model if e["name"] == "Coyoacán")
    data(c.post(ANA, f"{base(book)}/entities/{coy['id']}/dismiss"))
    with app.app_context():
        run = db.session.get(AtlasRun, run.id)
        scope = dict(run.scope)
        scope.pop("ml_done")
        run.scope = scope
        db.session.commit()
        atlas_ml.analyze_run(db.session.get(AtlasRun, run.id), ner=fake_ner, echoes=fake_echoes)
    names = [e["name"] for e in data(c.get(ANA, base(book) + "/entities"))["entities"] if e["method"] == "modelo"]
    assert "Coyoacán" not in names


def test_the_worker_does_nothing_unless_asked():
    out = subprocess.run([sys.executable, os.path.join(BACKEND, "scripts", "atlas_ml_worker.py"), "--once"], cwd=BACKEND,
                         capture_output=True, text=True, timeout=60, env={**os.environ, "ATLAS_ML": "off"})
    assert out.returncode == 0 and "no hay nada que hacer" in out.stderr
