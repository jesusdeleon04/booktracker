"""E1 · A book is what used to be a category: loose writings, the structure of a book, guests, deleting with
its consequences, the older URLs and bodies still working, and frozen copies that do not notice any of it (offline).
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from models import BookItem, StudioBook, db  # noqa: E402
from tests.test_book_tertulia import _env, make_book, media_urls, publish, send  # noqa: E402,F401
from tests.test_social import ANA, BEA, CARO, app, befriend, c, data, me  # noqa: E402,F401


def books(c, tok=ANA):
    return data(c.get(tok, "/api/studio/books"))


def new_book(c, name, tok=ANA):
    return data(c.post(tok, "/api/studio/books", json={"name": name}), 201)


def write(c, title, book=None, tok=ANA, **extra):
    body = {"title": title, "content": f"Texto de {title}.", "clientKey": f"k-{title}", **extra}
    if book is not None:
        body["bookId"] = book
    return data(c.post(tok, "/api/studio/writings", json=body), 201)


def put(c, book, body, tok=ANA):
    return c.put(tok, f"/api/studio/books/{book}", json=body)


def sheet(c, book, tok=ANA):
    return data(c.get(tok, f"/api/studio/books/{book}"))


def count(app, model, **filters):
    with app.app_context():
        return model.query.filter_by(**filters).count()


def leaf(w, **extra):
    return {"kind": "writing", "writingId": w["id"], **extra}


# ── what a new account starts with, and what loose means ──────────────────


def test_new_account_gets_four_ordinary_books_and_loose_writings_have_no_book(c):
    shelf = books(c)
    assert [b["name"] for b in shelf["books"]] == ["Poesía", "Pensamientos", "Reflexiones", "Relatos"] and shelf["loose"] == 0
    loose = write(c, "Suelto")
    assert loose["bookId"] is None and loose["categoryId"] is None
    assert books(c)["loose"] == 1
    # book to book and back to loose; the older field name does the same
    moved = data(c.patch(ANA, f"/api/studio/writings/{loose['id']}", json={"bookId": shelf["books"][0]["id"]}))
    assert moved["bookId"] == shelf["books"][0]["id"]
    back = data(c.patch(ANA, f"/api/studio/writings/{loose['id']}", json={"categoryId": None}))
    assert back["bookId"] is None
    assert c.patch(ANA, f"/api/studio/writings/{loose['id']}", json={"bookId": 99999}).status_code == 404


def test_deleting_every_book_keeps_the_writings_and_does_not_reseed_them(c):
    cats = data(c.get(ANA, "/api/studio"))["categories"]
    w = write(c, "Queda", cats[0]["id"])
    for cat in cats:
        data(c.delete(ANA, f"/api/studio/books/{cat['id']}"))
    overview = data(c.get(ANA, "/api/studio"))
    assert overview["categories"] == [] and overview["loose"] == 1
    assert data(c.get(ANA, f"/api/studio/writings/{w['id']}"))["bookId"] is None


def test_kind_tags_and_status_of_a_writing(c):
    w = write(c, "Con ficha", kind="poema", tags=["Mar", "mar", " noche "], status="revised")
    assert w["kind"] == "poema" and w["tags"] == ["Mar", "noche"] and w["status"] == "revised"
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"status": "final", "tags": []}))
    got = data(c.get(ANA, f"/api/studio/writings/{w['id']}"))
    assert got["status"] == "final" and got["tags"] == [] and got["version"] == 1  # not text: no new version
    assert c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"status": "perfecto"}).status_code == 400


def test_messages_say_book_never_category(c):
    assert "libro" in c.post(ANA, "/api/studio/books", json={"name": ""}).get_json()["error"].lower()
    assert "libro" in c.patch(ANA, "/api/studio/books/9999", json={"name": "x"}).get_json()["error"].lower()
    assert "libro" in c.get(ANA, "/api/studio/books/9999").get_json()["error"].lower()
    new_book(c, "Mío")
    assert "libro" in c.post(ANA, "/api/studio/categories", json={"name": "mío"}).get_json()["error"].lower()


# ── the structure of a book ───────────────────────────────────────────────


def test_reading_a_book_creates_no_rows_and_the_legacy_order_still_rules(app, c):
    book = new_book(c, "Antiguo")["id"]
    a, b = write(c, "A", book), write(c, "B", book)
    s = sheet(c, book)
    assert s["structure"] == "legacy" and s["items"] is None and [x["writingId"] for x in s["chapters"]] == [b["id"], a["id"]]
    assert count(app, BookItem) == 0
    assert count(app, StudioBook, category_id=book) == 0  # not even the sheet until the first save
    # the flat list saved the way the older page did keeps working
    data(put(c, book, {"baseVersion": 0, "chapters": [{"writingId": a["id"]}, {"writingId": b["id"], "included": False}]}))
    s = sheet(c, book)
    assert s["structure"] == "legacy" and [(x["writingId"], x["included"]) for x in s["chapters"]] == [(a["id"], True), (b["id"], False)]


def test_first_structure_save_moves_the_book_to_items_and_ids_are_stable(app, c):
    book = new_book(c, "Novela")["id"]
    w = [write(c, t, book) for t in ("Uno", "Dos", "Tres", "Cuatro")]
    tree = [
        {"kind": "section", "title": "Parte I", "children": [leaf(w[0]), {"kind": "section", "title": "Cap. 2", "children": [leaf(w[1]), leaf(w[2])]}]},
        leaf(w[3]),
    ]
    s = data(put(c, book, {"baseVersion": 0, "items": tree}))
    assert s["structure"] == "items"
    first = s["items"][0]
    assert first["kind"] == "section" and first["children"][1]["children"][0]["title"] == "Dos"
    assert [x["writingId"] for x in s["chapters"]] == [w[0]["id"], w[1]["id"], w[2]["id"], w[3]["id"]]
    ids = {first["id"], first["children"][0]["id"], first["children"][1]["id"], s["items"][1]["id"]}
    # saving again with the ids the page got back keeps them (the atlas will hang on them)
    again = data(put(c, book, {"baseVersion": s["version"], "items": s["items"]}))
    assert {again["items"][0]["id"], again["items"][0]["children"][0]["id"], again["items"][0]["children"][1]["id"], again["items"][1]["id"]} == ids
    assert count(app, BookItem, book_id=book) == 6
    # the legacy list stays in step, for anything that still reads it
    with app.app_context():
        row = StudioBook.query.filter_by(category_id=book).one()
        assert [x["writingId"] for x in json.loads(row.chapters)] == [w[0]["id"], w[1]["id"], w[2]["id"], w[3]["id"]]


def test_the_tree_is_limited_to_three_levels_in_code(c):
    book = new_book(c, "Hondo")["id"]
    w = write(c, "Hoja", book)
    ok3 = [{"kind": "section", "children": [{"kind": "section", "children": [leaf(w)]}]}]
    assert put(c, book, {"baseVersion": 0, "items": ok3}).status_code == 200
    too_deep = [{"kind": "section", "children": [{"kind": "section", "children": [{"kind": "section", "children": [leaf(w)]}]}]}]
    r = put(c, book, {"baseVersion": 1, "items": too_deep})
    assert r.status_code == 400 and "3 niveles" in r.get_json()["error"]
    # the limit is not in the database: it only holds because the code says so
    assert not any("depth" in (k.name or "") for k in BookItem.__table__.constraints)


def test_invalid_structures_are_refused(app, c):
    book = new_book(c, "Reglas")["id"]
    mine = write(c, "Mía", book)
    other = write(c, "De Bea", tok=BEA)
    assert put(c, book, {"baseVersion": 0, "items": [leaf(other)]}).status_code == 404  # somebody else's writing: not found, like any other
    assert put(c, book, {"baseVersion": 0, "items": [{"kind": "poster"}]}).status_code == 400  # a kind nobody knows
    assert put(c, book, {"baseVersion": 0, "items": [{**leaf(mine), "children": [leaf(mine)]}]}).status_code == 400
    assert put(c, book, {"baseVersion": 0, "items": [{"kind": "section", "children": [{"kind": "matter", "matterKind": "preface"}]}]}).status_code == 400
    assert put(c, book, {"baseVersion": 0, "items": "no"}).status_code == 400
    assert count(app, BookItem) == 0


def test_guests_by_reference_and_the_books_a_writing_is_in(c):
    a, b = new_book(c, "Primero")["id"], new_book(c, "Segundo")["id"]
    w = write(c, "Compartido", a)
    data(put(c, b, {"baseVersion": 0, "items": [leaf(w)]}))
    s = sheet(c, b)
    assert s["chapters"][0]["guest"] is True and s["items"][0]["guest"] is True
    assert data(c.get(ANA, f"/api/studio/writings/{w['id']}"))["bookId"] == a  # still lives in the first
    in_books = data(c.get(ANA, f"/api/studio/writings/{w['id']}/books"))["books"]
    assert [(x["id"], x["own"], x["guest"]) for x in in_books] == [(a, True, False), (b, False, True)]
    # the guest shows up in the second book's reading, text and all
    read = data(c.get(ANA, f"/api/studio/books/{b}/read"))
    assert [ch["title"] for ch in read["chapters"]] == ["Compartido"]
    # deleting the second book only removes the reference
    impact = data(c.get(ANA, f"/api/studio/books/{b}/impact"))
    assert impact["writings"] == 0 and impact["guests"] == 1
    data(c.delete(ANA, f"/api/studio/books/{b}"))
    assert data(c.get(ANA, f"/api/studio/writings/{w['id']}"))["bookId"] == a


def test_sections_and_hidden_items_shape_the_reading(c):
    book = new_book(c, "Lectura")["id"]
    w = [write(c, t, book) for t in ("Uno", "Dos", "Tres")]
    tree = [
        {"kind": "matter", "matterKind": "dedication", "zone": "front", "title": "Dedicatoria", "body": "Para quien lee."},
        {"kind": "section", "title": "Oculta", "included": False, "children": [leaf(w[0])]},
        leaf(w[1]),
        {"kind": "matter", "matterKind": "about", "zone": "back", "title": "Sobre la autora", "body": "Escribe."},
    ]
    data(put(c, book, {"baseVersion": 0, "items": tree}))
    read = data(c.get(ANA, f"/api/studio/books/{book}/read"))
    # Tres has no row of its own: it follows at the end, as every own writing always did
    assert [ch["title"] for ch in read["chapters"]] == ["Dos", "Tres"]
    assert read["front"]["items"][0]["text"] == "Para quien lee." and read["back"]["items"][0]["kind"] == "about"
    assert "dedication" in read["front"]  # the older keys are still there


def test_unknown_marks_are_ignored_safely(app, c):
    book = new_book(c, "Futuro")["id"]
    w = write(c, "Hoy", book)
    s = data(put(c, book, {"baseVersion": 0, "items": [{**leaf(w), "extra": {"atlas": {"mentions": [1, 2]}, "z": 1}}],
                           "extra": {"layout": {"trim": "a5"}}, "kind": "poemario", "state": "escribiendo", "workId": 7}))
    assert s["kind"] == "poemario" and s["state"] == "escribiendo" and s["extra"] == {"layout": {"trim": "a5"}} and s["workId"] == 7
    # a row written by a newer version, with a kind this code has never seen, is skipped, not a crash
    with app.app_context():
        db.session.add(BookItem(user_id=BookItem.query.first().user_id, book_id=book, kind="map", title="Mapa", position=9))
        db.session.commit()
    assert data(c.get(ANA, f"/api/studio/books/{book}/read"))["chapters"][0]["title"] == "Hoy"
    assert data(c.get(ANA, f"/api/studio/books/{book}"))["structure"] == "items"
    assert c.get(ANA, f"/api/studio/books/{book}/file.epub").status_code == 200
    assert put(c, book, {"baseVersion": 0, "state": "terminado"}).status_code == 409  # stale
    assert put(c, book, {"baseVersion": s["version"], "state": "nunca"}).status_code == 400


def test_an_older_page_cannot_flatten_a_structured_book(c):
    book = new_book(c, "Cuidado")["id"]
    w = write(c, "Uno", book)
    s = data(put(c, book, {"baseVersion": 0, "items": [{"kind": "section", "title": "Parte", "children": [leaf(w)]}]}))
    old = put(c, book, {"baseVersion": s["version"], "chapters": [{"writingId": w["id"]}]})
    assert old.status_code == 409
    assert sheet(c, book)["items"][0]["kind"] == "section"


# ── deleting ──────────────────────────────────────────────────────────────


def test_deleting_a_writing_says_where_it_was_and_leaves_every_book(app, c):
    a, b = new_book(c, "Casa")["id"], new_book(c, "Visita")["id"]
    w = write(c, "Viajera", a)
    data(put(c, b, {"baseVersion": 0, "items": [leaf(w)]}))
    gone = data(c.delete(ANA, f"/api/studio/writings/{w['id']}"))
    assert {x["id"] for x in gone["books"]} == {a, b}
    assert data(c.get(ANA, f"/api/studio/books/{b}"))["items"] == []  # gone from view at once
    data(c.delete(ANA, f"/api/studio/trash/{w['id']}"))  # and for good with the trash
    assert count(app, BookItem, writing_id=w["id"]) == 0
    assert data(c.get(ANA, f"/api/studio/books/{b}"))["chapters"] == []


def test_a_writing_that_leaves_its_book_loses_its_place_there(app, c):
    book = new_book(c, "Salida")["id"]
    w = write(c, "Se va", book)
    data(put(c, book, {"baseVersion": 0, "items": [leaf(w)]}))
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"bookId": None}))
    assert count(app, BookItem, book_id=book) == 0
    assert sheet(c, book)["chapters"] == []


def test_deleting_a_book_sends_its_writings_to_loose_and_says_what_it_touches(c):
    friend = befriend(c, ANA, BEA)
    book, _, _ = make_book(c, ANA, with_media=False)
    pb = data(publish(c, ANA, book), 201)
    gift = data(send(c, ANA, book, [friend]), 201)
    impact = data(c.get(ANA, f"/api/studio/books/{book}/impact"))
    assert impact["writings"] == 2 and impact["publication"]["id"] == pb["id"] and impact["publication"]["audience"] == "friends"
    before = data(c.get(BEA, f"/api/book-publications/{pb['id']}/read"))
    gift_before = data(c.get(BEA, f"/api/book-gifts/{gift['id']}/read-payload"))
    r = data(c.delete(ANA, f"/api/studio/books/{book}"))
    assert r["moved"] == 2 and r["retired"] is False and r["movedTo"] is None
    assert books(c)["loose"] == 2
    # nothing a reader can see changed: the copies were frozen
    assert data(c.get(BEA, f"/api/book-publications/{pb['id']}/read")) == before
    assert data(c.get(BEA, f"/api/book-gifts/{gift['id']}/read-payload")) == gift_before
    assert data(c.get(ANA, f"/api/book-publications/{pb['id']}"))["sourceBookId"] is None


def test_deleting_a_book_can_take_its_publication_down_too(c):
    befriend(c, ANA, BEA)
    book, _, _ = make_book(c, ANA, with_media=False)
    pb = data(publish(c, ANA, book), 201)
    sent = data(send(c, ANA, book, [me(c, BEA)["id"]], key="g9"), 201)
    r = data(c.delete(ANA, f"/api/studio/books/{book}?retire=1"))
    assert r["retired"] is True
    assert c.get(BEA, f"/api/book-publications/{pb['id']}/read").status_code == 404
    assert c.get(BEA, f"/api/book-gifts/{sent['id']}/read-payload").status_code == 200  # a gift already sent stays


# ── the older names, and copies that never notice ─────────────────────────


def test_an_existing_publication_and_gift_read_the_same_after_the_book_is_restructured(c):
    friend = befriend(c, ANA, BEA)
    book, img, aud = make_book(c, ANA)
    pb = data(publish(c, ANA, book), 201)  # with the older body: categoryId
    gift = data(send(c, ANA, book, [friend]), 201)
    pub_before = data(c.get(BEA, f"/api/book-publications/{pb['id']}/read"))
    gift_before = data(c.get(BEA, f"/api/book-gifts/{gift['id']}/read-payload"))
    s = sheet(c, book)
    ids = [x["writingId"] for x in s["chapters"]]
    data(put(c, book, {"baseVersion": s["version"], "title": "Otro título", "items": [
        {"kind": "matter", "matterKind": "preface", "title": "Prólogo", "body": "Hola."},
        {"kind": "section", "title": "Todo", "children": [{"kind": "writing", "writingId": i} for i in reversed(ids)]},
    ]}))
    assert data(c.get(BEA, f"/api/book-publications/{pb['id']}/read")) == pub_before
    assert data(c.get(BEA, f"/api/book-gifts/{gift['id']}/read-payload")) == gift_before
    assert len(media_urls(pub_before)) == 2


def test_the_new_names_work_where_the_old_ones_did(c):
    befriend(c, ANA, BEA)
    book, _, _ = make_book(c, ANA, with_media=False)
    pb = data(c.post(ANA, "/api/book-publications", json={"bookId": book, "audience": "friends", "clientKey": "nuevo"}), 201)
    assert data(c.get(ANA, f"/api/book-publications/by-book/{book}"))["publication"]["id"] == pb["id"]
    assert data(c.get(ANA, f"/api/book-publications/by-category/{book}"))["publication"]["id"] == pb["id"]
    assert data(c.get(ANA, f"/api/book-publications/{pb['id']}"))["sourceBookId"] == book
    g = data(c.post(ANA, "/api/book-gifts", json={"bookId": book, "recipients": [me(c, BEA)["id"]], "clientKey": "g-nuevo"}), 201)
    assert g["recipients"] == 1
    # and the old routes of the studio keep answering
    assert data(c.get(ANA, f"/api/studio/books/{book}"))["categoryId"] == book == data(c.get(ANA, f"/api/studio/books/{book}"))["bookId"]
    assert data(c.patch(ANA, f"/api/studio/categories/{book}", json={"name": "Renombrado"}))["name"] == "Renombrado"
    assert data(c.get(ANA, f"/api/studio/categories/{book}/impact"))["name"] == "Renombrado"


def test_other_peoples_books_are_not_found(c):
    mine = new_book(c, "Mío")["id"]
    assert c.get(BEA, f"/api/studio/books/{mine}").status_code == 404
    assert c.get(BEA, f"/api/studio/books/{mine}/impact").status_code == 404
    assert c.delete(BEA, f"/api/studio/books/{mine}").status_code == 404
    assert c.put(BEA, f"/api/studio/books/{mine}", json={"baseVersion": 0}).status_code == 404


def test_backup_carries_the_structure_and_older_backups_still_import(c):
    book = new_book(c, "Respaldo")["id"]
    w = write(c, "Uno", book, kind="cuento", tags=["a"], status="final")
    data(put(c, book, {"baseVersion": 0, "kind": "relatos", "items": [{"kind": "section", "title": "Parte", "children": [leaf(w)]}]}))
    backup = data(c.get(ANA, "/api/export"))
    studio = backup["studio"] if "studio" in backup else backup
    assert studio["books"][-1]["items"][0]["children"][0]["writingId"] == w["id"]
    # an older copy has no items, no kind, no tags, no status
    for wr in studio["writings"]:
        for key in ("kind", "tags", "status", "bookId"):
            wr.pop(key, None)
    for b in studio["books"]:
        for key in ("items", "kind", "state", "extra", "workId"):
            b.pop(key, None)
    assert c.post(ANA, "/api/import?replace=1", json=backup).status_code == 200
    overview = data(c.get(ANA, "/api/studio"))
    assert len(overview["writings"]) >= 1 and all(x["status"] == "draft" for x in overview["writings"])
