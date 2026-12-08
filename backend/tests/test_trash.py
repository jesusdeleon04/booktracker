"""Etapa 5 · the trash: hidden everywhere, back with its place and versions, erased after 30 days."""
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from models import BookItem, Writing, db  # noqa: E402
from services import trash  # noqa: E402
from tests.test_book_structure import structure  # noqa: E402
from tests.test_libros import leaf, new_book, write  # noqa: E402
from tests.test_social import ANA, BEA, app, c, data  # noqa: E402,F401


def make(c):
    book = new_book(c, "Papelera")["id"]
    one, two = write(c, "Uno", book), write(c, "Dos", book)
    data(structure(c, book, [{"kind": "section", "title": "Parte", "children": [leaf(one), leaf(two)]}], 0))
    return book, one, two


def titles(nodes):
    return [t for n in nodes for t in ([n["title"]] if n["kind"] == "writing" else titles(n["children"]))]


def test_deleting_moves_to_the_trash_and_hides_it_everywhere(app, c):
    book, one, two = make(c)
    data(c.post(ANA, f"/api/studio/writings/{one['id']}/snapshots", json={}), 201)
    data(c.delete(ANA, f"/api/studio/writings/{one['id']}"))
    assert c.get(ANA, f"/api/studio/writings/{one['id']}").status_code == 404
    assert [w["title"] for w in data(c.get(ANA, "/api/studio"))["writings"]] == ["Dos"]
    sheet = data(c.get(ANA, f"/api/studio/books/{book}"))
    assert titles(sheet["items"]) == ["Dos"]
    assert [ch["title"] for ch in data(c.get(ANA, f"/api/studio/books/{book}/read"))["chapters"]] == ["Dos"]
    assert data(c.get(ANA, f"/api/studio/books/{book}/impact"))["writings"] == 1
    shelf = next(b for b in data(c.get(ANA, "/api/studio/books"))["books"] if b["id"] == book)
    assert shelf["count"] == 1
    assert c.patch(ANA, f"/api/studio/writings/{one['id']}", json={"content": "x"}).status_code == 404
    assert data(c.get(ANA, f"/api/studio/writings/{one['id']}/state"))["trashed"] is True
    box = data(c.get(ANA, "/api/studio/trash"))
    assert [(w["title"], w["daysLeft"], w["book"]) for w in box["writings"]] == [("Uno", 30, "Papelera")]
    # somebody else sees none of it
    assert data(c.get(BEA, "/api/studio/trash"))["writings"] == []
    for method, url in (("post", f"/api/studio/trash/{one['id']}/restore"), ("delete", f"/api/studio/trash/{one['id']}")):
        assert getattr(c, method)(BEA, url).status_code == 404

    back = data(c.post(ANA, f"/api/studio/trash/{one['id']}/restore"))
    assert back["content"] == "Texto de Uno." and back["bookId"] == book
    assert titles(data(c.get(ANA, f"/api/studio/books/{book}"))["items"]) == ["Uno", "Dos"]  # its place too
    assert len(data(c.get(ANA, f"/api/studio/writings/{one['id']}/snapshots"))["snapshots"]) == 1


def test_saving_the_index_while_one_is_in_the_trash_works(c):
    book, one, two = make(c)
    data(c.delete(ANA, f"/api/studio/writings/{one['id']}"))
    sheet = data(c.get(ANA, f"/api/studio/books/{book}"))
    data(structure(c, book, sheet["items"], sheet["version"]))
    data(c.post(ANA, f"/api/studio/trash/{one['id']}/restore"))
    after = data(c.get(ANA, f"/api/studio/books/{book}"))
    assert titles(after["items"]) == ["Dos"] and [u["title"] for u in after["unplaced"]] == ["Uno"]  # still in its book


def test_erase_empty_and_thirty_days(app, c):
    book, one, two = make(c)
    data(c.delete(ANA, f"/api/studio/writings/{one['id']}"))
    data(c.delete(ANA, f"/api/studio/writings/{two['id']}"))
    data(c.delete(ANA, f"/api/studio/trash/{one['id']}"))
    with app.app_context():
        assert trash.everything().filter_by(id=one["id"]).first() is None
        assert BookItem.query.filter_by(writing_id=one["id"]).count() == 0
        w = trash.everything().filter_by(id=two["id"]).one()
        w.deleted_at = datetime.utcnow() - timedelta(days=31)
        db.session.commit()
        assert Writing.query.count() == 0
    assert data(c.get(ANA, "/api/studio/trash"))["writings"] == []
    with app.app_context():
        assert trash.everything().filter_by(id=two["id"]).first() is None
    assert data(c.delete(ANA, "/api/studio/trash"))["erased"] == 0
