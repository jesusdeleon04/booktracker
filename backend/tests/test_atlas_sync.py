"""Atlas narrativo · Fase 6: quotes stay anchored — edit, trash, restore, delete, take out of the book —
and nothing confirmed disappears."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services import atlas_sync  # noqa: E402
from tests.test_atlas_api import base, ent  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_book_structure import structure  # noqa: E402
from tests.test_libros import leaf, new_book, write  # noqa: E402
from tests.test_social import ANA, BEA, app, c, data  # noqa: E402,F401

TEXT = "La casa del puerto tenía tres ventanas. Rosa vivió allí veinte años."


def setup(c):
    book = new_book(c, "Anclas")["id"]
    w = write(c, "Uno", book, content=TEXT)
    rosa = ent(c, book, "Rosa")
    start = TEXT.index("Rosa vivió")
    ev = data(c.post(ANA, f"{base(book)}/entities/{rosa['id']}/evidence", json={"writingId": w["id"], "start": start, "end": len(TEXT)}), 201)
    return book, w, rosa, ev


def quotes(c, book, rosa):
    return data(c.get(ANA, f"{base(book)}/entities/{rosa['id']}/evidence"))["evidence"]


def test_find_again():
    assert atlas_sync.find_again("abc Rosa vivió allí. x", "Rosa vivió allí.") == (4, 20, True)
    s, e, exact = atlas_sync.find_again("Al final Rosa vivió ahí muchos años.", "Rosa vivió allí muchos años.")
    assert not exact and s > 0
    assert atlas_sync.find_again("Nada que ver con nada.", "Rosa vivió allí veinte años.") is None


def test_adding_a_quote(c):
    book, w, rosa, ev = setup(c)
    assert ev["quote"] == "Rosa vivió allí veinte años." and ev["origin"] == "author_written" and ev["syncState"] == "ok"
    assert c.post(ANA, f"{base(book)}/entities/{rosa['id']}/evidence", json={"writingId": w["id"], "start": 5, "end": 900}).status_code == 400
    assert c.post(BEA, f"{base(book)}/entities/{rosa['id']}/evidence", json={"writingId": w["id"], "start": 0, "end": 4}).status_code == 404


def test_an_edit_moves_the_anchor_or_marks_it_altered(c):
    book, w, rosa, ev = setup(c)
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": "Prólogo nuevo. " + TEXT}))
    analyze(c, book)
    q = quotes(c, book, rosa)[0]
    assert q["syncState"] == "ok" and q["start"] == ev["start"] + len("Prólogo nuevo. ")
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": "La casa del puerto. Rosa vivió ahí veinte años largos."}))
    analyze(c, book)
    q = quotes(c, book, rosa)[0]
    assert q["syncState"] == "ref_altered" and q["syncLabel"] == "El pasaje cambió" and q["quote"] == "Rosa vivió allí veinte años."
    assert data(c.get(ANA, f"{base(book)}/entities/{rosa['id']}"))["syncState"] == "ref_altered"


def test_trash_restore_and_delete(c):
    book, w, rosa, ev = setup(c)
    data(c.delete(ANA, f"/api/studio/writings/{w['id']}"))
    analyze(c, book)
    q = quotes(c, book, rosa)[0]
    assert q["syncState"] == "ref_trashed" and q["writingId"] == w["id"]           # in the trash: not an orphan
    data(c.post(ANA, f"/api/studio/trash/{w['id']}/restore"))
    analyze(c, book)
    assert quotes(c, book, rosa)[0]["syncState"] == "ok"
    data(c.delete(ANA, f"/api/studio/writings/{w['id']}"))
    data(c.delete(ANA, f"/api/studio/trash/{w['id']}"))                            # deleted for good
    tray = data(c.get(ANA, f"{base(book)}/orphans"))["orphans"]
    assert [(o["syncState"], o["writingId"], o["quote"]) for o in tray] == [("orphan", None, "Rosa vivió allí veinte años.")]
    assert data(c.get(ANA, f"{base(book)}/entities/{rosa['id']}"))["name"] == "Rosa"   # the card is still there


def test_taking_a_writing_out_of_the_book(c):
    book, w, rosa, ev = setup(c)
    other = new_book(c, "Otro")["id"]
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"categoryId": other}))
    tray = data(c.get(ANA, f"{base(book)}/orphans"))["orphans"]
    assert [o["syncState"] for o in tray] == ["out_of_book"] and tray[0]["syncLabel"] == "Fuera de este libro"
    # it comes back as a guest: in the book again
    data(structure(c, book, [leaf(w)], data(c.get(ANA, f"/api/studio/books/{book}"))["version"]))
    assert data(c.get(ANA, f"{base(book)}/orphans"))["orphans"] == []


def test_orphan_tray_actions_keep_reassign_unlink(c):
    book, w, rosa, ev = setup(c)
    w2 = write(c, "Dos", book, content="Rosa volvió al puerto.")
    lima = ent(c, book, "Lima", "lugar")
    ev2 = data(c.post(ANA, f"{base(book)}/entities/{lima['id']}/evidence", json={"writingId": w["id"], "start": 0, "end": 18}), 201)
    data(c.delete(ANA, f"/api/studio/writings/{w['id']}"))
    data(c.delete(ANA, f"/api/studio/trash/{w['id']}"))
    assert len(data(c.get(ANA, f"{base(book)}/orphans"))["orphans"]) == 2
    kept = data(c.post(ANA, f"{base(book)}/orphans/{ev['id']}/keep"))
    assert kept["free"] is True and kept["syncState"] == "ok" and kept["quote"] == "Rosa vivió allí veinte años."
    moved = data(c.post(ANA, f"{base(book)}/orphans/{ev2['id']}/reassign", json={"writingId": w2["id"], "start": 0, "end": 4}))
    assert moved["writingId"] == w2["id"] and moved["quote"] == "Rosa" and moved["syncState"] == "ok"
    assert data(c.get(ANA, f"{base(book)}/orphans"))["orphans"] == []
    analyze(c, book)
    assert data(c.get(ANA, f"{base(book)}/orphans"))["orphans"] == []               # free canon stays free
    data(c.post(ANA, f"{base(book)}/orphans/{ev2['id']}/unlink"))
    assert data(c.get(ANA, f"{base(book)}/entities/{lima['id']}/evidence"))["evidence"] == []
    assert c.post(BEA, f"{base(book)}/orphans/{ev['id']}/keep").status_code == 404


def test_book_impact_counts_the_atlas(c):
    book, w, rosa, ev = setup(c)
    impact = data(c.get(ANA, f"/api/studio/books/{book}/impact"))
    assert impact["atlas"] == {"entities": 1, "relations": 0, "order": 0, "quotes": 1, "confirmed": 1}
    assert impact["writings"] == 1  # the existing contract is untouched
