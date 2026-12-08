"""Etapa D · editions of a book (frozen, numbered), snapshots of a writing, and the data of a book."""
import io
import os
import sys
import zipfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from models import WritingSnapshot  # noqa: E402
from social_models import BookCopy, BookEdition  # noqa: E402
from tests.test_book_structure import structure  # noqa: E402
from tests.test_book_tertulia import publish  # noqa: E402
from tests.test_libros import count, leaf, new_book, write  # noqa: E402
from tests.test_social import ANA, BEA, app, befriend, c, data  # noqa: E402,F401


def editions(c, book, tok=ANA):
    return c.get(tok, f"/api/studio/books/{book}/editions")


def test_an_edition_never_changes_and_only_its_author_sees_it(app, c):
    book = new_book(c, "Novela")["id"]
    w = write(c, "Uno", book)
    data(structure(c, book, [{"kind": "matter", "matterKind": "credits", "zone": "front", "body": "© Ana"}, leaf(w)], 0))
    data(c.patch(ANA, f"/api/studio/books/{book}/design", json={"trim": "6x9"}))
    data(c.patch(ANA, f"/api/studio/books/{book}/meta", json={"description": "Primera.", "tags": ["lluvia", "Lluvia", " "], "collaborators": [{"name": "Bea", "role": "proofreading"}, {"name": ""}]}))
    first = data(c.post(ANA, f"/api/studio/books/{book}/editions", json={"note": "  la  primera "}), 201)
    assert first["number"] == 1 and first["note"] == "la primera" and first["chapters"] == 1
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": "Reescrito."}))
    data(c.patch(ANA, f"/api/studio/books/{book}/design", json={"trim": "5x8"}))
    second = data(c.post(ANA, f"/api/studio/books/{book}/editions", json={}), 201)
    assert second["number"] == 2
    old = data(c.get(ANA, f"/api/studio/editions/{first['id']}/read"))
    assert old["chapters"][0]["blocks"][0]["text"] == "Texto de Uno." and old["design"] == {"trim": "6x9"}
    assert old["front"]["items"][0]["text"] == "© Ana"
    assert old["meta"] == {"description": "Primera.", "tags": ["lluvia"], "collaborators": [{"name": "Bea", "role": "proofreading"}]}
    assert [e["number"] for e in data(editions(c, book))["editions"]] == [2, 1]
    # its EPUB carries the data and the pieces
    r = c.get(ANA, f"/api/studio/editions/{first['id']}/file.epub")
    assert r.status_code == 200
    z = zipfile.ZipFile(io.BytesIO(r.data))
    opf = z.read("OEBPS/content.opf").decode()
    assert "<dc:description>Primera.</dc:description>" in opf and "<dc:subject>lluvia</dc:subject>" in opf and ">pfr<" in opf
    assert any("© Ana" in z.read(n).decode() for n in z.namelist() if n.endswith(".xhtml"))
    # nobody else, not even a friend
    befriend(c, ANA, BEA)
    for path in (f"/api/studio/editions/{first['id']}/read", f"/api/studio/editions/{first['id']}/file.epub"):
        assert c.get(BEA, path).status_code == 404
    assert editions(c, book, BEA).status_code == 404
    assert c.post(BEA, f"/api/studio/books/{book}/editions", json={}).status_code == 404
    assert c.delete(BEA, f"/api/studio/editions/{first['id']}").status_code == 404
    assert c.patch(ANA, f"/api/studio/editions/{first['id']}", json={}).status_code in (404, 405)  # there is no way to edit one
    data(c.delete(ANA, f"/api/studio/editions/{first['id']}"))
    assert count(app, BookEdition) == 1 and count(app, BookCopy) == 1


def test_editions_are_limited_and_leave_with_their_book(app, c):
    book = new_book(c, "Corto")["id"]
    write(c, "Uno", book)
    for _ in range(10):
        data(c.post(ANA, f"/api/studio/books/{book}/editions", json={}), 201)
    assert c.post(ANA, f"/api/studio/books/{book}/editions", json={}).status_code == 409
    assert data(c.get(ANA, f"/api/studio/books/{book}/impact"))["editions"] == 10
    data(c.delete(ANA, f"/api/studio/books/{book}"))
    assert count(app, BookEdition) == 0 and count(app, BookCopy) == 0


def test_published_copies_now_carry_pieces_and_design(c):
    befriend(c, ANA, BEA)
    book = new_book(c, "Publicado")["id"]
    w = write(c, "Uno", book)
    data(structure(c, book, [leaf(w), {"kind": "matter", "matterKind": "acknowledgements", "zone": "back", "body": "Gracias."}], 0))
    data(c.patch(ANA, f"/api/studio/books/{book}/design", json={"backText": "Detrás."}))
    pb = data(publish(c, ANA, book), 201)
    got = data(c.get(BEA, f"/api/book-publications/{pb['id']}/read"))
    assert got["back"]["items"][0]["text"] == "Gracias." and got["design"]["backText"] == "Detrás."


def test_snapshots_keep_versions_without_touching_the_writing(app, c):
    w = write(c, "Poema")
    url = f"/api/studio/writings/{w['id']}/snapshots"
    first = data(c.post(ANA, url, json={"label": "antes de podar"}), 201)
    again = data(c.post(ANA, url, json={"auto": True}))  # same text: the same snapshot, still a saved one
    assert again["id"] == first["id"] and again["auto"] is False
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": "Otra cosa."}))
    data(c.post(ANA, url, json={"auto": True}), 201)
    got = data(c.get(ANA, f"/api/studio/snapshots/{first['id']}"))
    assert got["content"] == "Texto de Poema." and got["writingId"] == w["id"]
    assert data(c.get(ANA, f"/api/studio/writings/{w['id']}"))["content"] == "Otra cosa."
    assert [s["label"] for s in data(c.get(ANA, url))["snapshots"]] == ["", "antes de podar"]
    for method, path in ((c.get, url), (c.get, f"/api/studio/snapshots/{first['id']}"), (c.delete, f"/api/studio/snapshots/{first['id']}")):
        assert method(BEA, path).status_code == 404
    assert c.post(BEA, url, json={}).status_code == 404


def test_a_full_list_drops_automatic_snapshots_never_the_saved_ones(app, c):
    w = write(c, "Largo")
    url = f"/api/studio/writings/{w['id']}/snapshots"
    for i in range(30):
        data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": f"v{i}"}))
        data(c.post(ANA, url, json={"auto": i == 3}), 201)
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": "otra"}))
    data(c.post(ANA, url, json={}), 201)  # the one automatic (v3) makes room
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": "una más"}))
    assert c.post(ANA, url, json={}).status_code == 409
    assert count(app, WritingSnapshot) == 30
    data(c.delete(ANA, f"/api/studio/writings/{w['id']}"))
    assert c.delete(ANA, f"/api/studio/trash/{w['id']}").status_code == 200  # for good
    assert count(app, WritingSnapshot) == 0


def test_book_data_is_checked_and_keeps_the_rest(c):
    book = new_book(c, "Datos")["id"]
    url = f"/api/studio/books/{book}/meta"
    data(c.patch(ANA, url, json={"description": "Una."}))
    got = data(c.patch(ANA, url, json={"tags": ["a" * 60] + [str(i) for i in range(20)]}))["meta"]
    assert got["description"] == "Una." and len(got["tags"]) == 12 and len(got["tags"][0]) == 40
    assert data(c.patch(ANA, url, json={"goal": 50000}))["meta"]["goal"] == 50000
    assert "goal" not in data(c.patch(ANA, url, json={"goal": -3}))["meta"]
    assert c.patch(ANA, url, json={"tags": "no"}).status_code == 400
    assert c.patch(ANA, url, json={"isbn": "x"}).status_code == 400
    assert c.patch(BEA, url, json={"description": "x"}).status_code == 404
    assert data(c.get(ANA, f"/api/studio/books/{book}/read"))["meta"]["description"] == "Una."


def test_the_sheet_carries_each_writings_tags(c):
    book = new_book(c, "Etiquetas")["id"]
    w = write(c, "Uno", book, tags=["mar", "noche"])
    got = data(c.get(ANA, f"/api/studio/books/{book}"))
    assert got["chapters"][0]["tags"] == ["mar", "noche"]
    data(structure(c, book, [leaf(w)], 0))
    assert data(c.get(ANA, f"/api/studio/books/{book}"))["items"][0]["tags"] == ["mar", "noche"]
