"""Atlas narrativo · Fase 3: reading the book, mentions with exact offsets, the run in small steps, the reconciler."""
import os
import sys
import time
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from services.atlas import text as T  # noqa: E402
from tests.test_atlas_api import base, ent, generated  # noqa: E402
from tests.test_book_structure import structure  # noqa: E402
from tests.test_libros import leaf, new_book, write  # noqa: E402
from tests.test_social import ANA, BEA, app, c, data  # noqa: E402,F401

MEDIA = "[[imagen:" + "a" * 32 + "|Retrato de Rosa]]"


# ── pure text ───────────────────────────────────────────────────────────────


def test_fold_keeps_length_and_offsets():
    s = "Ñandú ÁRBOL camión ﬁn"
    assert len(T.fold(s)) == len(s) and T.fold("Ñandú ÁRBOL") == "ñandu arbol"


def test_matcher_offsets_with_accents_plurals_and_titles():
    s = "Doña Rosa llegó. La tía Rosa y los Buendías vieron a Ana María; ANA lloró. Rosalía no cuenta."
    m = T.Matcher([("Rosa", 1, None), ("Ana María", 2, None), ("Ana", 3, None), ("Buendía", 4, 9)])
    got = [(s[a:b], e, al) for a, b, e, al in m.find(s)]
    assert got == [("Doña Rosa", 1, None), ("La tía Rosa", 1, None), ("Buendías", 4, 9), ("Ana María", 2, None), ("ANA", 3, None)]


def test_a_name_stored_with_its_title_also_answers_without_it():
    s = "Don Julián volvió. Julián no habló."
    m = T.Matcher([("Don Julián", 7, None)])
    assert [s[a:b] for a, b, *_ in m.find(s)] == ["Don Julián", "Julián"]


def test_media_lines_are_blanked_not_removed():
    s = "Rosa entra.\n" + MEDIA + "\nRosa sale."
    b = T.blank_media(s)
    assert len(b) == len(s) and "Retrato" not in b
    m = T.Matcher([("Rosa", 1, None)])
    assert [s[a:e] for a, e, *_ in m.find(b)] == ["Rosa", "Rosa"]


def test_segmentation():
    s = "Uno. Dos!\n\nTres.\n\n***\n\nCuatro.\n\n\n\nCinco."
    seg = T.segment(s)
    assert [s[a:b].strip() for a, b in seg["scenes"]] == ["Uno. Dos!\n\nTres.", "Cuatro.", "Cinco."]
    assert [s[a:b] for a, b in seg["sentences"]][:3] == ["Uno.", "Dos!", "Tres."]
    poem = "Verde que te quiero verde.\nVerde viento. Verdes ramas.\n\nEl barco sobre la mar"
    assert [poem[a:b] for a, b in T.segment(poem, poem=True)["sentences"]] == poem.replace("\n\n", "\n").split("\n")


def test_name_candidates_skip_sentence_starts_and_known_names():
    s = "Llegó con Macondo. Luego Macondo ardió. En Macondo vivía Juan Pérez con Juan Pérez y Juan Pérez. Ana, Ana y Ana."
    got = T.name_candidates(s, {"ana"})
    assert set(got) == {"macondo", "juan perez"} and got["macondo"][1] == 3


# ── through the API ─────────────────────────────────────────────────────────


def analyze(c, book, tok=ANA):
    res = c.post(tok, base(book) + "/analyze")
    assert res.status_code in (200, 202), res.get_json()
    run = res.get_json()["data"]
    for _ in range(500):
        if run["status"] not in ("queued", "running"):
            break
        run = data(c.get(tok, f"/api/atlas/runs/{run['id']}"))
    assert run["status"] == "done", run
    return run


def mentions(app, book):
    from atlas_models import AtlasMention
    from models import Writing, db

    with app.app_context():
        out = []
        for m in AtlasMention.query.filter_by(book_id=book).order_by(AtlasMention.writing_id, AtlasMention.start_pos).all():
            w = db.session.get(Writing, m.writing_id)
            out.append((m.writing_id, m.entity_id, w.content[m.start_pos:m.end_pos], m.item_id))
        return out


def test_mentions_have_exact_offsets_in_a_legacy_book(app, c):
    book = new_book(c, "Novela antigua")["id"]
    w1 = write(c, "Uno", book, content="Doña Rosa abrió la puerta.\n" + MEDIA + "\nLos Buendías llegaron con Rosa.")
    w2 = write(c, "Dos", book, content="Árbol. Rosa miró el árbol.")
    rosa, buendia = ent(c, book, "Rosa"), ent(c, book, "Buendía", "personaje")
    arbol = ent(c, book, "árbol", "simbolo")
    analyze(c, book)
    got = mentions(app, book)
    assert got == [(w1["id"], rosa["id"], "Doña Rosa", None), (w1["id"], buendia["id"], "Buendías", None),
                   (w1["id"], rosa["id"], "Rosa", None), (w2["id"], arbol["id"], "Árbol", None),
                   (w2["id"], rosa["id"], "Rosa", None), (w2["id"], arbol["id"], "árbol", None)]
    fp = data(c.get(ANA, base(book) + "/footprint"))
    sheet = [ch["writingId"] for ch in data(c.get(ANA, f"/api/studio/books/{book}"))["chapters"]]
    assert [ch["writingId"] for ch in fp["chapters"]] == sheet          # the book's own reading order
    row = next(e for e in fp["entities"] if e["id"] == rosa["id"])
    assert dict(zip(sheet, row["counts"])) == {w1["id"]: 2, w2["id"]: 1} and row["total"] == 3


def test_reading_order_follows_the_tree_with_guests_and_trash_apart(app, c):
    book = new_book(c, "Con estructura")["id"]
    other = new_book(c, "Otro")["id"]
    a, b = write(c, "A", book, content="Rosa en A."), write(c, "B", book, content="Rosa en B.")
    guest = write(c, "Invitado", other, content="Rosa invitada.")
    loose = write(c, "Sin colocar", book, content="Rosa suelta.")
    data(structure(c, book, [{"kind": "section", "title": "Parte", "children": [leaf(b), leaf(guest)]}, leaf(a)], 0))
    ent(c, book, "Rosa")
    gone = write(c, "Papelera", book, content="Rosa borrada.")
    data(c.delete(ANA, f"/api/studio/writings/{gone['id']}"))
    analyze(c, book)
    fp = data(c.get(ANA, base(book) + "/footprint"))
    order = [ch["writingId"] for ch in fp["chapters"]]
    assert order[:3] == [b["id"], guest["id"], a["id"]] and loose["id"] in order[3:]
    assert gone["id"] not in order and fp["trashed"] == [gone["id"]]
    assert {m[0] for m in mentions(app, book)} == {a["id"], b["id"], guest["id"], loose["id"]}
    assert all(m[3] is not None for m in mentions(app, book) if m[0] != loose["id"])  # anchored to the structure item


def test_only_changed_writings_are_read_again(app, c):
    book = new_book(c, "Cambios")["id"]
    ws = [write(c, f"C{i}", book, content=f"Rosa en el capítulo {i}.") for i in range(4)]
    ent(c, book, "Rosa")
    first = analyze(c, book)
    assert first["total"] == 4
    assert analyze(c, book)["total"] == 0                               # nothing changed: nothing read
    data(c.patch(ANA, f"/api/studio/writings/{ws[2]['id']}", json={"content": "Rosa y Rosa."}))
    again = analyze(c, book)
    assert again["total"] == 1 and again["done"] == 1
    assert sum(1 for m in mentions(app, book) if m[0] == ws[2]["id"]) == 2
    ent(c, book, "capítulo", "tema")                                    # a new name: every writing is read for it
    assert analyze(c, book)["total"] == 4


def test_a_run_cut_in_the_middle_resumes_where_it_was(app, c):
    from atlas_models import AtlasRun
    from models import db
    from services import atlas_runner

    book = new_book(c, "Corte")["id"]
    for i in range(6):
        write(c, f"C{i}", book, content=("Rosa camina. " * 50) + f"Fin {i}.")
    ent(c, book, "Rosa")
    with app.app_context():
        from models import StudioCategory

        user_id = db.session.get(StudioCategory, book).user_id
        run = atlas_runner.enqueue(user_id, book)
        run_id = run.id
        atlas_runner.step(run, budget_ms=0)          # plan only (a zero budget does one stage turn)
        while run.stage != "mentions":
            atlas_runner.step(run, budget_ms=0)
        atlas_runner.step(run, budget_ms=1)          # a writing or two
        run.lease_until = datetime.utcnow() + timedelta(hours=1)   # the process dies holding the lease
        db.session.commit()
        before = run.scope["done"]
    with app.app_context():
        run = db.session.get(AtlasRun, run_id)
        atlas_runner.step(run)
        assert run.status == "running" and run.scope["done"] == before   # leased: nobody touches it
        run.lease_until = datetime.utcnow() - timedelta(seconds=1)       # the lease runs out
        db.session.commit()
        atlas_runner.run_to_end(run)
        assert run.status == "done" and run.scope["done"] == 6
    got = mentions(app, book)
    assert len(got) == 6 * 50 and len(set((m[0], m[2]) for m in got)) == 6


def test_a_300000_word_book_is_analysed_in_steps_in_under_a_minute(app, c):
    from models import StudioCategory, User, Writing, db
    from services import atlas_runner

    book = new_book(c, "Largo")["id"]
    ent(c, book, "Rosa")
    ent(c, book, "Lima", "lugar")
    ent(c, book, "la herencia", "tema")
    sentence = "Rosa caminaba por Lima pensando en la herencia de su padre y en el mar gris de la mañana. "
    words = len(sentence.split())
    with app.app_context():
        user_id = db.session.get(StudioCategory, book).user_id
        per = 300000 // 30
        for i in range(30):
            db.session.add(Writing(user_id=user_id, category_id=book, title=f"Cap {i}", content=sentence * (per // words + 1),
                                   version=1, status="draft", position=i))
        db.session.commit()
        t0 = time.monotonic()
        run = atlas_runner.enqueue(user_id, book)
        steps = 0
        while run.status in atlas_runner.ACTIVE:
            atlas_runner.step(run, budget_ms=300)
            steps += 1
        elapsed = time.monotonic() - t0
        assert run.status == "done", run.error
        assert elapsed < 60, elapsed
        assert steps > 1                              # done in tramos, not in one go
        from atlas_models import AtlasMention

        assert AtlasMention.query.filter_by(book_id=book).count() >= 30 * 3 * (per // words)


def test_name_proposals_never_come_from_poems_and_a_dismissal_sticks(app, c):
    book = new_book(c, "Prosa y verso")["id"]
    write(c, "Prosa", book, content="Vino Macondo. Luego Macondo ardió. Y en Macondo llovía. Se fue a Macondo.")
    write(c, "Poema", book, kind="poema", content="Llueve sobre Valparaíso\ny en Valparaíso llueve\nsobre Valparaíso el mar\ncanta Valparaíso")
    analyze(c, book)
    inbox = data(c.get(ANA, base(book) + "/entities?stage=buzon"))["entities"]
    # Bloque 2: the kind is suggested from countable signals («en Macondo», «a Macondo»), still unconfirmed, in the inbox
    assert [(e["name"], e["origin"], e["kind"], e["method"]) for e in inbox] == [("Macondo", "generated_unconfirmed", "lugar", "heuristica")]
    assert inbox[0]["attrs"]["apariciones"] == 4 and inbox[0]["attrs"]["tipo"]["señales"]["lugar"] == 2
    data(c.post(ANA, f"{base(book)}/entities/{inbox[0]['id']}/dismiss"))
    analyze(c, book)
    assert data(c.get(ANA, base(book) + "/entities?stage=buzon"))["entities"] == []
    # the author may still create it by hand
    ent(c, book, "Macondo", "lugar")


def test_the_engine_never_overrides_what_the_author_touched(app, c):
    book = new_book(c, "Soberanía")["id"]
    w = write(c, "Prosa", book, content="Vino Macondo. Luego Macondo ardió. Y en Macondo llovía.")
    analyze(c, book)
    prop = data(c.get(ANA, base(book) + "/entities?stage=buzon"))["entities"][0]
    data(c.patch(ANA, f"{base(book)}/entities/{prop['id']}", json={"attrs": {"nota": "mío"}}))
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": "Ya no hay nombres aquí. Nada."}))
    analyze(c, book)
    kept = data(c.get(ANA, f"{base(book)}/entities/{prop['id']}"))     # not deleted, not rewritten
    assert kept["attrs"] == {"nota": "mío"} and kept["origin"] == "generated_confirmed" and kept["locked"] is True
    gid = generated(app, book, kind="sin_asignar", name="Fantasma", stage="buzon")
    analyze(c, book)
    assert c.get(ANA, f"{base(book)}/entities/{gid}").status_code == 404   # its own unconfirmed proposal, gone from the text: removed


def test_seed_radar_and_finding_dismissal_until_the_text_changes(app, c):
    book = new_book(c, "Semillas")["id"]
    w = write(c, "Uno", book, content="Nadie habló del pozo. El pozo seguía allí.")
    seed = ent(c, book, "pozo", "simbolo", stage="semilla")
    analyze(c, book)
    found = data(c.get(ANA, base(book) + "/findings"))["findings"]
    assert [(f["code"], f["method"], f["entityIds"]) for f in found] == [("semilla_mencionada", "regla", [seed["id"]])]
    ev = found[0]["evidence"][0]
    assert ev["writingId"] == w["id"] and "pozo" in ev["quote"] and ev["end"] - ev["start"] == 4
    data(c.post(ANA, f"{base(book)}/findings/{found[0]['id']}/postpone"))
    assert data(c.get(ANA, base(book) + "/findings"))["findings"][0]["status"] == "pospuesto"
    analyze(c, book)
    assert data(c.get(ANA, base(book) + "/findings"))["findings"][0]["status"] == "pospuesto"  # the engine keeps the author's choice
    fid = data(c.get(ANA, base(book) + "/findings"))["findings"][0]["id"]
    data(c.post(ANA, f"{base(book)}/findings/{fid}/dismiss"))
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": "Nadie habló del pozo. El pozo seguía allí. Otra frase."}))
    analyze(c, book)
    assert data(c.get(ANA, base(book) + "/findings"))["findings"] == []                         # same passage: stays away
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": "Al fondo, el pozo. Nadie habló."}))
    analyze(c, book)
    assert len(data(c.get(ANA, base(book) + "/findings"))["findings"]) == 1                   # the passage changed: back


def test_drawer_and_ownership(app, c):
    book = new_book(c, "Cajón")["id"]
    w = write(c, "Uno", book, content="Rosa y Lima. Rosa otra vez.")
    rosa, lima = ent(c, book, "Rosa"), ent(c, book, "Lima", "lugar")
    ent(c, book, "el pozo", "simbolo", stage="semilla")
    run = analyze(c, book)
    d = data(c.get(ANA, f"/api/atlas/writings/{w['id']}/drawer"))
    assert [(e["id"], e["count"]) for e in d["entities"]] == [(rosa["id"], 2), (lima["id"], 1)]
    assert d["entities"][0]["originLabel"] == "Escrito por ti" and [s["here"] for s in d["seeds"]] == [False]
    assert [w["content"][a:b] for a, b, _e in d["mentions"]] == ["Rosa", "Lima", "Rosa"]
    assert c.get(BEA, f"/api/atlas/writings/{w['id']}/drawer").status_code == 404
    assert c.get(BEA, f"/api/atlas/runs/{run['id']}").status_code == 404
    assert c.post(BEA, base(book) + "/analyze").status_code == 404
    assert c.get(BEA, base(book) + "/footprint").status_code == 404
    assert c.get(BEA, base(book) + "/findings").status_code == 404


def test_the_text_of_the_writings_is_never_touched(app, c):
    book = new_book(c, "Intacto")["id"]
    content = "Doña Rosa abrió.\n" + MEDIA + "\nRosa cerró. Macondo, Macondo y Macondo."
    w = write(c, "Uno", book, content=content)
    ent(c, book, "Rosa")
    before = data(c.get(ANA, f"/api/studio/writings/{w['id']}"))
    analyze(c, book)
    after = data(c.get(ANA, f"/api/studio/writings/{w['id']}"))
    assert after["content"] == content and after["version"] == before["version"]


def test_background_is_off_under_pytest():
    from services import atlas_runner

    assert atlas_runner.start_background(None) is None
