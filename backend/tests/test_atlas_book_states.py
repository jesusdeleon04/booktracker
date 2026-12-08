"""Atlas narrativo · a real book that the Atlas never read opens EMPTY, never as «not found» (the bug reported
on 8 Dec 2026). Covers a legacy book (no book_items), a book with structure, local mode and Supabase mode."""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from tests.test_atlas_api import base  # noqa: E402
from tests.test_book_structure import structure  # noqa: E402
from tests.test_libros import leaf, new_book, write  # noqa: E402
from tests.test_social import ANA, BEA, app, c, data  # noqa: E402,F401


def _empty_atlas_opens(get, book):
    s = get(base(book))
    assert s["entities"] == 0 and s["relations"] == 0 and s["findings"] == 0
    assert s["analyzed"] is False and s["lastRun"] is None and s["title"]
    assert get(base(book) + "/entities")["entities"] == []
    assert get(base(book) + "/findings")["findings"] == []
    assert get(base(book) + "/orphans")["orphans"] == []
    fp = get(base(book) + "/footprint")
    assert fp["entities"] == []
    return s


def test_a_legacy_book_never_analysed_opens_empty_in_supabase_mode(c):
    book = new_book(c, "Libro antiguo")["id"]
    write(c, "Uno", book, content="Rosa en el puerto.")
    s = _empty_atlas_opens(lambda path: data(c.get(ANA, path)), book)
    assert s["title"] == "Libro antiguo"
    # somebody else's book stays «not found»
    assert c.get(BEA, base(book)).status_code == 404


def test_a_book_with_structure_never_analysed_opens_empty(c):
    book = new_book(c, "Con índice")["id"]
    w = write(c, "Uno", book, content="Texto.")
    data(structure(c, book, [leaf(w)], 0))
    _empty_atlas_opens(lambda path: data(c.get(ANA, path)), book)


def test_a_book_without_writings_opens_empty_and_can_be_analysed(c):
    book = new_book(c, "Vacío")["id"]
    _empty_atlas_opens(lambda path: data(c.get(ANA, path)), book)
    run = c.post(ANA, base(book) + "/analyze").get_json()["data"]
    while run["status"] in ("queued", "running"):
        run = data(c.get(ANA, f"/api/atlas/runs/{run['id']}"))
    assert run["status"] == "done" and data(c.get(ANA, base(book)))["analyzed"] is True


@pytest.fixture()
def local():
    from app import create_app

    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "local.db")).test_client()


def test_local_mode_without_login(local):
    book = local.post("/api/studio/books", json={"name": "Local"}).get_json()["data"]["id"]

    def get(path):
        r = local.get(path)
        assert r.status_code == 200, (r.status_code, r.get_json())
        return r.get_json()["data"]

    _empty_atlas_opens(get, book)
    assert local.get(base(book + 999)).status_code == 404
