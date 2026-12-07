"""E3/E4 · The workshop's index: saving only the structure, concurrency, stable ids, nothing lost,
«Sin colocar», short excerpts for the cards and the summary kept in `extra`. Temp database only."""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from models import BookItem, StudioBook, Writing, db  # noqa: E402
from tests.test_libros import count, leaf, new_book, put, sheet, write  # noqa: E402,F401
from tests.test_social import ANA, BEA, app, c, data  # noqa: E402,F401


def structure(c, book, items, base, tok=ANA):
    return c.put(tok, f"/api/studio/books/{book}/structure", json={"items": items, "baseVersion": base})


def ids_of(items):
    out = []
    for n in items:
        out.append((n["kind"], n.get("writingId"), n["id"]))
        out.extend(ids_of(n.get("children", [])))
    return out


def test_saving_the_structure_does_not_touch_the_rest_of_the_sheet(c):
    book = new_book(c, "Novela")["id"]
    w = [write(c, t, book) for t in ("Uno", "Dos")]
    s = data(put(c, book, {"baseVersion": 0, "title": "Título nuevo", "preface": "Hola"}))
    s2 = data(structure(c, book, [{"kind": "section", "title": "Parte I", "children": [leaf(w[1]), leaf(w[0])]}], s["version"]))
    assert s2["title"] == "Título nuevo" and s2["preface"] == "Hola"
    assert s2["structure"] == "items" and s2["version"] == s["version"] + 1
    assert [x["writingId"] for x in s2["chapters"]] == [w[1]["id"], w[0]["id"]]


def test_a_first_structure_on_a_book_without_a_sheet_keeps_its_name(c):
    book = new_book(c, "Sin ficha")["id"]
    w = write(c, "Uno", book)
    s = data(structure(c, book, [leaf(w)], 0))
    assert s["title"] == "Sin ficha" and s["version"] == 1 and s["edition"] == "clasica"


def test_an_old_base_version_is_refused_and_the_current_tree_comes_back(c):
    book = new_book(c, "Dos pestañas")["id"]
    w = [write(c, t, book) for t in ("A", "B")]
    first = data(structure(c, book, [leaf(w[0]), leaf(w[1])], 0))
    data(put(c, book, {"baseVersion": first["version"], "title": "Otro", "items": first["items"]}))  # the other tab
    r = structure(c, book, [leaf(w[1]), leaf(w[0])], first["version"])
    assert r.status_code == 409
    body = r.get_json()
    assert body["sheet"]["version"] == first["version"] + 1 and [n["writingId"] for n in body["sheet"]["items"]] == [w[0]["id"], w[1]["id"]]
    assert structure(c, book, [leaf(w[1])], None).status_code == 409  # no base version: never a blind write
    # the sheet route is still strict too, and still refuses the old flat list on a structured book
    assert put(c, book, {"baseVersion": first["version"], "title": "x"}).status_code == 409


def test_reordering_and_moving_keep_item_and_writing_ids(c):
    book = new_book(c, "Ids")["id"]
    w = [write(c, t, book) for t in ("Uno", "Dos", "Tres")]
    s = data(structure(c, book, [{"kind": "section", "title": "I", "children": [leaf(w[0]), leaf(w[1])]},
                                 {"kind": "section", "title": "II", "children": [leaf(w[2])]}], 0))
    before = set(ids_of(s["items"]))
    p1, p2 = s["items"]
    # Dos moves to part II, first; part II goes first
    moved = [{**p2, "children": [p1["children"][1], *p2["children"]]}, {**p1, "children": [p1["children"][0]]}]
    s2 = data(structure(c, book, moved, s["version"]))
    assert set(ids_of(s2["items"])) == before
    assert [n["title"] for n in s2["items"]] == ["II", "I"] and s2["items"][0]["children"][0]["writingId"] == w[1]["id"]


def test_taking_a_writing_out_never_deletes_it_and_it_waits_in_unplaced(app, c):
    book = new_book(c, "Bandeja")["id"]
    w = [write(c, t, book) for t in ("Uno", "Dos")]
    s = data(structure(c, book, [leaf(w[0]), leaf(w[1])], 0))
    assert s["unplaced"] == []
    s2 = data(structure(c, book, [s["items"][0]], s["version"]))
    assert [u["writingId"] for u in s2["unplaced"]] == [w[1]["id"]]
    assert count(app, Writing, id=w[1]["id"]) == 1
    # it is still read, at the end, until it gets a place: never invisible
    read = data(c.get(ANA, f"/api/studio/books/{book}/read"))
    assert [ch["title"] for ch in read["chapters"]] == ["Uno", "Dos"]
    # a writing created later (another tab, the editor) shows up there too
    w3 = write(c, "Tres", book)
    assert sorted(u["writingId"] for u in sheet(c, book)["unplaced"]) == sorted([w[1]["id"], w3["id"]])
    # a legacy book has nothing unplaced: the flat list holds every writing
    legacy = new_book(c, "Antiguo")["id"]
    write(c, "Suelto en antiguo", legacy)
    assert sheet(c, legacy)["unplaced"] == []


def test_other_peoples_writings_repeats_and_depth(c):
    book = new_book(c, "Reglas")["id"]
    mine = write(c, "Mía", book)
    other = write(c, "De Bea", tok=BEA)
    assert structure(c, book, [leaf(other)], 0).status_code == 404
    s = data(structure(c, book, [leaf(mine), leaf(mine)], 0))  # a writing shows once
    assert len(s["items"]) == 1
    deep = [{"kind": "section", "children": [{"kind": "section", "children": [{"kind": "section", "children": [leaf(mine)]}]}]}]
    r = structure(c, book, deep, s["version"])
    assert r.status_code == 422 and "3 niveles" in r.get_json()["error"]
    assert structure(c, book, "no", s["version"]).status_code == 400
    assert c.put(BEA, f"/api/studio/books/{book}/structure", json={"items": [], "baseVersion": 1}).status_code == 404
    # the older name answers the same
    assert c.put(ANA, f"/api/studio/categories/{book}/structure", json={"items": [leaf(mine)], "baseVersion": s["version"]}).status_code == 200


def test_summary_and_unknown_keys_in_extra_survive_a_round_trip(c):
    book = new_book(c, "Fichas")["id"]
    w = write(c, "Uno", book)
    s = data(structure(c, book, [{**leaf(w), "extra": {"summary": "Llega el invierno.", "atlas": {"m": [1]}}}], 0))
    node = s["items"][0]
    assert node["extra"] == {"summary": "Llega el invierno.", "atlas": {"m": [1]}}
    # the page sends back what it got: nothing is lost
    s2 = data(structure(c, book, s["items"], s["version"]))
    assert s2["items"][0]["extra"]["atlas"] == {"m": [1]}


def test_excerpts_read_only_the_start_and_skip_pictures(c):
    book = new_book(c, "Resúmenes")["id"]
    body = "[[imagen:" + "a" * 32 + "|Pie]]\n\nEra   una noche\ncon lluvia. " + "palabra " * 400
    w = data(c.post(ANA, "/api/studio/writings", json={"title": "Largo", "content": body, "clientKey": "k-largo", "bookId": book}), 201)
    s = data(structure(c, book, [leaf(w)], 0))
    ex = s["items"][0]["excerpt"]
    assert ex.startswith("Era una noche con lluvia.") and ex.endswith("…") and len(ex) <= 141
    assert "imagen" not in ex
    assert s["chapters"][0]["excerpt"] == ex


def test_unknown_rows_survive_a_structure_save(app, c):
    book = new_book(c, "Futuro")["id"]
    w = write(c, "Hoy", book)
    s = data(structure(c, book, [leaf(w)], 0))
    with app.app_context():
        db.session.add(BookItem(user_id=BookItem.query.first().user_id, book_id=book, kind="map", title="Mapa", position=9))
        db.session.commit()
    known = [n for n in sheet(c, book)["items"] if n["kind"] in ("writing", "section", "matter")]
    data(structure(c, book, known, s["version"]))
    assert count(app, BookItem, book_id=book, kind="map") == 1


def test_a_hundred_chapters_in_three_parts_save_in_one_go(app, c):
    book = new_book(c, "Grande")["id"]
    ws = []
    for i in range(100):
        ws.append(write(c, f"Capítulo {i + 1}", book))
    parts = [{"kind": "section", "title": f"Parte {p + 1}", "children": [
        {"kind": "section", "title": f"Cap {p}-{k}", "children": [leaf(x) for x in ws[p * 34 + k * 17: p * 34 + (k + 1) * 17]]}
        for k in range(2)]} for p in range(3)]
    t0 = time.perf_counter()
    s = data(structure(c, book, parts, 0))
    took = time.perf_counter() - t0
    placed = [x for x in ids_of(s["items"]) if x[0] == "writing"]
    assert len(placed) == 100 and s["unplaced"] == []
    assert took < 5, took
    # a move of one chapter keeps the other 99 rows exactly
    before = {wid: iid for kind, wid, iid in ids_of(s["items"]) if kind == "writing"}
    items = json.loads(json.dumps(s["items"]))
    first = items[0]["children"][0]["children"].pop(0)
    items[2]["children"][1]["children"].append(first)
    s2 = data(structure(c, book, items, s["version"]))
    after = {wid: iid for kind, wid, iid in ids_of(s2["items"]) if kind == "writing"}
    assert after == before
    size = len(json.dumps(s2))
    assert size < 120_000, size  # the sheet is titles, counts and short excerpts: never the whole text


def test_atlas_contract_guarantees(app, c):
    """docs/atlas-contrato.md, «Guardar solo la estructura»: moving never changes ids nor the text of a writing."""
    book = new_book(c, "Contrato")["id"]
    ws = [write(c, t, book) for t in ("Uno", "Dos", "Tres", "Cuatro")]
    with app.app_context():
        texts = {w.id: (w.content, w.version) for w in Writing.query.filter(Writing.id.in_([x["id"] for x in ws])).all()}
    s = data(structure(c, book, [{"kind": "section", "title": "I", "children": [leaf(ws[0]), {"kind": "section", "title": "I.1", "children": [leaf(ws[1])]}]},
                                 leaf(ws[2]), {**leaf(ws[3]), "extra": {"summary": "Resumen", "atlas": {"k": 1}}}], 0))
    ids = set(ids_of(s["items"]))
    part, three, four = s["items"]
    chap = part["children"][1]
    # outdent a scene, indent a chapter into a part, reorder the first level, exclude a section
    moves = [
        [{**part, "children": [part["children"][0], {**chap, "children": []}, chap["children"][0]]}, three, four],
        [four, {**part, "included": False, "children": [part["children"][0], {**chap, "children": [three]}, chap["children"][0]]}],
    ]
    v = s["version"]
    for m in moves:
        r = data(structure(c, book, m, v))
        v = r["version"]
        assert set(ids_of(r["items"])) == ids
    assert r["items"][0]["extra"] == {"summary": "Resumen", "atlas": {"k": 1}}
    with app.app_context():
        assert {w.id: (w.content, w.version) for w in Writing.query.filter(Writing.id.in_(list(texts))).all()} == texts
    # labels are derived, never stored: nothing in a row says «part» or «scene»
    assert set(BookItem.__table__.columns.keys()) >= {"kind", "parent_id"} and "label" not in BookItem.__table__.columns.keys()
