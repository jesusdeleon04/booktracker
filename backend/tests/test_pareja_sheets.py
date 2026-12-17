"""Eros · «Pegar al libro»: pieces reference their original, and nothing synchronised ever writes over a person."""
import io
import json
import zipfile

from test_pareja import ANA, BEA, CARO, app, c, couple, data, draft  # noqa: F401  same stub accounts and fixtures

from models import db
from pareja_sheets_models import CouplePage, CouplePageItem

LAYOUT = ("x", "y", "rot", "size", "z", "fixStyle", "caption", "note", "locked", "authorFields")


def plan(c, tok=ANA, **kw):
    return data(c.post(tok, "/api/pareja/plans", json={"title": "Ver el mar", "note": "en tren", **kw}), 201)


def sheets(c, tok=ANA):
    return data(c.get(tok, "/api/pareja/sheets"))


def test_pasting_references_the_original_and_follows_its_state(c):
    couple(c)
    p = plan(c)
    item = data(c.post(ANA, "/api/pareja/items", json={"refKind": "plan", "refId": p["id"], "fixStyle": "alfiler"}), 201)
    assert item["origin"] == "synced" and item["source"]["status"] == "idea" and item["fixStyle"] == "alfiler"
    moved = data(c.patch(BEA, f"/api/pareja/items/{item['id']}", json={"x": 20, "y": 80, "rot": 9, "note": "lo quiero en mayo"}))
    assert {"x", "y", "rot", "note", "fixStyle"} <= set(moved["authorFields"])
    data(c.patch(ANA, f"/api/pareja/plans/{p['id']}", json={"action": "propose"}))
    data(c.patch(BEA, f"/api/pareja/plans/{p['id']}", json={"action": "accept"}))
    after = sheets(c)["pages"][0]["items"][0]
    assert after["source"]["status"] == "planned"
    assert {k: after[k] for k in LAYOUT} == {k: moved[k] for k in LAYOUT}


def test_a_withdrawn_original_marks_the_piece_and_keeps_the_collage(c):
    couple(c)
    p = plan(c)
    item = data(c.post(ANA, "/api/pareja/items", json={"refKind": "plan", "refId": p["id"], "caption": "nuestro"}), 201)
    data(c.patch(ANA, f"/api/pareja/items/{item['id']}", json={"note": "guardado", "locked": False, "rot": -7}))
    data(c.patch(ANA, f"/api/pareja/items/{item['id']}", json={"locked": True}))
    data(c.delete(ANA, f"/api/pareja/plans/{p['id']}"))
    after = sheets(c, BEA)["pages"][0]["items"][0]
    assert after["missing"] and after["source"] is None and after["syncState"] == "conflict"
    assert (after["caption"], after["note"], after["rot"], after["locked"]) == ("nuestro", "guardado", -7, True)


def test_a_locked_piece_cannot_be_moved_or_removed(c):
    couple(c)
    item = data(c.post(ANA, "/api/pareja/items", json={"refKind": "note", "note": "te guardo un sitio"}), 201)
    assert item["origin"] == "author"
    data(c.patch(ANA, f"/api/pareja/items/{item['id']}", json={"locked": True}))
    assert c.patch(BEA, f"/api/pareja/items/{item['id']}", json={"x": 10}).status_code == 409
    assert c.delete(BEA, f"/api/pareja/items/{item['id']}").status_code == 409
    data(c.patch(BEA, f"/api/pareja/items/{item['id']}", json={"locked": False, "x": 10, "front": True}))
    data(c.delete(BEA, f"/api/pareja/items/{item['id']}"))


def test_only_the_two_and_only_what_is_theirs_to_paste(c):
    couple(c)
    d = draft(c, ANA)
    assert c.post(ANA, "/api/pareja/items", json={"refKind": "letter", "refId": d["id"]}).status_code == 404  # a draft is private
    data(c.post(ANA, f"/api/pareja/letters/{d['id']}/send"))
    item = data(c.post(BEA, "/api/pareja/items", json={"refKind": "letter", "refId": d["id"]}), 201)
    assert c.get(CARO, "/api/pareja/sheets").status_code == 404
    assert c.patch(CARO, f"/api/pareja/items/{item['id']}", json={"x": 5}).status_code == 404
    assert c.post(ANA, "/api/pareja/items", json={"refKind": "plan", "refId": 999}).status_code == 404
    assert c.patch(ANA, f"/api/pareja/items/{item['id']}", json={"x": "a la izquierda"}).status_code == 400


def test_sheets_have_paper_and_the_copy_and_erasure_include_them(c, app):
    couple(c)
    page = data(c.post(ANA, "/api/pareja/sheets", json={"paper": "pergamino"}), 201)
    data(c.patch(ANA, f"/api/pareja/sheets/{page['id']}", json={"paper": "algodon"}))
    data(c.post(ANA, "/api/pareja/items", json={"refKind": "note", "note": "palabra por palabra", "pageId": page["id"]}), 201)
    assert c.delete(ANA, f"/api/pareja/sheets/{page['id']}").status_code == 409
    data(c.post(ANA, "/api/pareja/close"))
    assert c.post(ANA, "/api/pareja/sheets", json={}).status_code == 409
    res = c.get(ANA, "/api/pareja/farewell/export")
    copy = json.loads(zipfile.ZipFile(io.BytesIO(res.data)).read("datos.json"))
    assert copy["hojas"][0]["paper"] == "algodon" and copy["hojas"][0]["items"][0]["note"] == "palabra por palabra"
    data(c.post(ANA, "/api/pareja/farewell/confirm"))
    data(c.post(BEA, "/api/pareja/farewell/confirm"))
    with app.app_context():
        assert db.session.query(CouplePage).count() == 0 and db.session.query(CouplePageItem).count() == 0


def test_without_the_tables_the_book_still_works(c, monkeypatch):
    from services import pareja_sheets as H

    couple(c)
    monkeypatch.setattr(H, "ready", lambda table="couple_pages": False)
    assert sheets(c)["available"] is False
    assert c.post(ANA, "/api/pareja/sheets", json={}).status_code == 503
    data(c.post(ANA, "/api/pareja/close"))
    assert c.get(ANA, "/api/pareja/farewell/export").status_code == 200


def test_the_same_piece_is_not_pasted_twice_on_one_sheet(c):
    couple(c)
    memo = data(c.post(ANA, "/api/pareja/objects", json={"kind": "memory", "title": "uno"}), 201)
    first = data(c.post(ANA, "/api/pareja/items", json={"refKind": "object", "refId": memo["id"]}), 201)
    again = c.post(BEA, "/api/pareja/items", json={"refKind": "object", "refId": memo["id"], "pageId": first["pageId"]})
    assert again.status_code == 409
    data(c.post(ANA, "/api/pareja/items", json={"refKind": "object", "refId": memo["id"]}), 201)  # another sheet is fine
