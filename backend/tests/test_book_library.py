"""E5 · The library inside a book: your writings from other books come in as guests, by reference,
never copied. Somebody else's book or writing is simply not found (404). Frozen copies do not move."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from models import Writing  # noqa: E402
from tests.test_book_structure import structure  # noqa: E402
from tests.test_libros import count, leaf, new_book, write  # noqa: E402
from tests.test_book_tertulia import publish  # noqa: E402,F401
from tests.test_social import befriend  # noqa: E402
from tests.test_social import ANA, BEA, app, c, data  # noqa: E402,F401


def library(c, book, tok=ANA, **params):
    qs = "&".join(f"{k}={v}" for k, v in params.items())
    return c.get(tok, f"/api/studio/books/{book}/library{'?' + qs if qs else ''}")


def test_the_library_lists_your_writings_lightly_and_marks_what_is_already_here(c):
    novel, poems = new_book(c, "Novela")["id"], new_book(c, "Versos")["id"]
    own = write(c, "Capítulo propio", novel)
    poem = write(c, "Lluvia de agosto", poems)
    loose = write(c, "Lluvia suelta")
    got = data(library(c, novel))["writings"]
    by = {w["writingId"]: w for w in got}
    assert by[own["id"]]["inThisBook"] is True and by[own["id"]]["own"] is True
    assert {k: v for k, v in by[poem["id"]].items() if k != "words"} == {
        "writingId": poem["id"], "title": "Lluvia de agosto", "status": "draft", "bookId": poems, "bookName": "Versos", "inThisBook": False, "own": False}
    assert "content" not in by[poem["id"]]  # titles and counts, never the text
    assert by[loose["id"]]["bookId"] is None
    # search and filters
    assert {w["writingId"] for w in data(library(c, novel, q="lluvia"))["writings"]} == {poem["id"], loose["id"]}
    assert [w["writingId"] for w in data(library(c, novel, **{"from": "loose"}))["writings"]] == [loose["id"]]
    assert [w["writingId"] for w in data(library(c, novel, **{"from": poems}))["writings"]] == [poem["id"]]


def test_a_guest_comes_in_by_reference_and_is_marked_as_here(app, c):
    novel, poems = new_book(c, "Novela")["id"], new_book(c, "Versos")["id"]
    poem = write(c, "Poema", poems)
    s = data(structure(c, novel, [leaf(poem)], 0))
    assert s["items"][0]["guest"] is True and s["items"][0]["home"] == "Versos"
    assert count(app, Writing, title="Poema") == 1  # one text, two books
    assert next(w for w in data(library(c, novel))["writings"] if w["writingId"] == poem["id"])["inThisBook"] is True
    # editing the guest edits the one text: both books read the same words
    data(c.patch(ANA, f"/api/studio/writings/{poem['id']}", json={"content": "Otra versión."}))
    for b in (novel, poems):
        read = data(c.get(ANA, f"/api/studio/books/{b}/read"))
        assert read["chapters"][0]["blocks"][0]["text"] == "Otra versión."


def test_somebody_elses_things_are_not_found(c):
    novel = new_book(c, "Novela")["id"]
    other_book = new_book(c, "De Bea", tok=BEA)["id"]
    theirs = write(c, "De Bea", other_book, tok=BEA)
    assert library(c, other_book).status_code == 404
    assert library(c, novel, **{"from": other_book}).status_code == 404
    assert library(c, novel, **{"from": 999999}).status_code == 404
    r = structure(c, novel, [leaf(theirs)], 0)
    assert r.status_code == 404 and "Bea" not in r.get_data(as_text=True)
    assert structure(c, novel, [leaf({"id": 999999})], 0).status_code == 404  # same answer as somebody else's
    assert c.get(ANA, f"/api/studio/writings/{theirs['id']}").status_code == 404
    assert c.patch(ANA, f"/api/studio/writings/{theirs['id']}", json={"title": "x"}).status_code == 404
    mine = write(c, "Mío", novel)
    assert c.patch(ANA, f"/api/studio/writings/{mine['id']}", json={"bookId": other_book}).status_code == 404
    # Bea's library never shows Ana's writings
    assert all(w["title"] != "De Bea" for w in data(library(c, novel))["writings"])


def test_editing_a_guest_never_changes_a_frozen_copy(c):
    befriend(c, ANA, BEA)
    novel, poems = new_book(c, "Novela")["id"], new_book(c, "Versos")["id"]
    poem = write(c, "Poema", poems)
    data(structure(c, novel, [leaf(poem)], 0))
    pb = data(publish(c, ANA, novel), 201)
    path = f"/api/book-publications/{pb['id']}/read"
    before = data(c.get(BEA, path))
    data(c.patch(ANA, f"/api/studio/writings/{poem['id']}", json={"content": "Cambiado después de publicar."}))
    assert data(c.get(BEA, path))["chapters"] == before["chapters"]  # until the author updates it


def test_a_chapter_written_inside_the_book_goes_right_after_the_one_you_were_on(c):
    novel = new_book(c, "Novela")["id"]
    a, b = write(c, "Uno", novel), write(c, "Dos", novel)
    s = data(structure(c, novel, [{"kind": "section", "title": "I", "children": [leaf(a), leaf(b)]}], 0))
    first = s["items"][0]["children"][0]["id"]
    body = {"title": "Uno y medio", "content": "x", "clientKey": "k-medio", "bookId": novel, "after": first}
    new = data(c.post(ANA, "/api/studio/writings", json=body), 201)
    again = data(c.post(ANA, "/api/studio/writings", json=body))  # same key: same writing, placed once
    assert again["id"] == new["id"]
    s2 = data(c.get(ANA, f"/api/studio/books/{novel}"))
    assert [n["title"] for n in s2["items"][0]["children"]] == ["Uno", "Uno y medio", "Dos"]
    assert s2["version"] == s["version"] + 1 and s2["unplaced"] == []
    # an item that is not this book's: the writing waits in «Sin colocar», never lost
    other = new_book(c, "Otra")["id"]
    lost = data(c.post(ANA, "/api/studio/writings", json={"title": "Fuera", "content": "y", "clientKey": "k-f", "bookId": other, "after": first}), 201)
    assert lost["bookId"] == other
    assert data(c.get(ANA, f"/api/studio/books/{other}"))["structure"] == "legacy"


def test_the_personal_dictionary_lives_in_the_profile_and_is_cleaned(c):
    r = data(c.patch(ANA, "/api/profile", json={"preferences": {"dictionary": ["Xiomara", "xiomara", "Macondo", "<script>", "a" * 80, "O'Neill"]}}))
    words = r["profile"]["preferences"]["dictionary"]
    assert words == ["xiomara", "macondo", "o'neill"]  # one each, lower case, letters only, never markup
    # other preferences stay as they were
    data(c.patch(ANA, "/api/profile", json={"preferences": {"language": "en"}}))
    prefs = data(c.get(ANA, "/api/profile"))["profile"]["preferences"]
    assert prefs["dictionary"] == ["xiomara", "macondo", "o'neill"] and prefs["language"] == "en"
