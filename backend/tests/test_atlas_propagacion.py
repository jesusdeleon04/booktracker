"""Atlas narrativo · Bloque 4: creating or changing a card propagates at once and incrementally.

Creating, renaming, giving another name, splitting or merging a card looks for it in what is already written (mentions,
footprint, link proposals) without relaunching «Leer libro»; a writing that did not change is not folded again and no
chapter is segmented unless the card is named there next to another card; what the author wrote, confirmed or dismissed
is never touched; a quick note says which cards its text names; a book whose text changed since the last full reading
says so."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services import atlas_scan  # noqa: E402
from services.atlas import text as T  # noqa: E402
from tests.test_atlas_api import base, ent  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

TEXTS = [
    ("Uno", "Tomás volvió a Brava. En Brava, Tomás esperó el barco."),
    ("Dos", "Nadie habló aquella tarde. El mar seguía gris."),
    ("Tres", "Nadie en Brava recordaba a Tomás. El faro de Brava seguía apagado."),
]


def book_with(c, name):
    book = new_book(c, name)["id"]
    ids = [write(c, t, book, content=x)["id"] for t, x in reversed(TEXTS)][::-1]
    return book, ids


def vinculos(c, book):
    return [tuple(sorted(f["entityIds"])) for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == "vinculo_nuevo"]


def test_a_new_card_has_mentions_footprint_and_links_at_once(c):
    book, _ = book_with(c, "Al instante")
    tomas = ent(c, book, "Tomás")
    brava = ent(c, book, "Brava", "lugar")
    s = brava["scan"]
    assert (s["mentions"], s["writings"], s["first"], s["last"], s["longestGap"]) == (4, 2, 1, 3, [2, 2])
    assert [x["name"] for x in s["links"]] == ["Tomás"] and vinculos(c, book) == [tuple(sorted((tomas["id"], brava["id"])))]
    row = next(r for r in data(c.get(ANA, base(book) + "/footprint"))["entities"] if r["id"] == brava["id"])
    assert row["counts"] == [2, 0, 2]                                  # the footprint view sees it without a reading
    assert data(c.get(ANA, base(book)))["lastRun"] is None             # and no reading was launched


def test_rename_alias_split_merge_and_delete_propagate(c):
    book, _ = book_with(c, "Cambios")
    tomas = ent(c, book, "Tomás")
    puerto = ent(c, book, "Puerto Viejo", "lugar")
    assert puerto["scan"]["mentions"] == 0
    renamed = data(c.patch(ANA, f"{base(book)}/entities/{puerto['id']}", json={"name": "Brava"}))
    assert renamed["scan"]["mentions"] == 4 and renamed["scan"]["links"][0]["name"] == "Tomás"
    alias = data(c.post(ANA, f"{base(book)}/entities/{tomas['id']}/aliases", json={"form": "el faro"}), 201)
    assert alias["scan"]["mentions"] == 4                              # «Tomás» ×3 + «el faro»
    data(c.delete(ANA, f"{base(book)}/aliases/{alias['id']}"))
    assert len(data(c.get(ANA, f"{base(book)}/entities/{tomas['id']}/quotes"))["quotes"]) == 3
    mar = ent(c, book, "mar", "simbolo")
    merged = data(c.post(ANA, base(book) + "/entities/merge", json={"keepId": puerto["id"], "mergeIds": [mar["id"]]}))
    assert merged["id"] == puerto["id"]
    assert data(c.get(ANA, f"{base(book)}/entities/{puerto['id']}/quotes"))["total"] == 5          # Brava ×4 + mar
    data(c.delete(ANA, f"{base(book)}/entities/{puerto['id']}"))
    assert vinculos(c, book) == []                                                                # its link proposals went too


def test_the_author_keeps_what_they_decided(c):
    book, _ = book_with(c, "Soberana")
    tomas = ent(c, book, "Tomás")
    brava = ent(c, book, "Brava", "lugar")
    f = next(x for x in data(c.get(ANA, base(book) + "/findings"))["findings"] if x["code"] == "vinculo_nuevo")
    data(c.post(ANA, f"{base(book)}/findings/{f['id']}/dismiss"))
    data(c.patch(ANA, f"{base(book)}/entities/{brava['id']}", json={"name": "Brava del Sur"}))
    data(c.patch(ANA, f"{base(book)}/entities/{brava['id']}", json={"name": "Brava"}))                # renamed back
    assert vinculos(c, book) == []                                                                # dismissed: stays away
    mine = data(c.post(ANA, base(book) + "/relations", json={"sourceId": tomas["id"], "targetId": brava["id"], "type": "afecto"}), 201)
    data(c.post(ANA, f"{base(book)}/entities/{brava['id']}/scan"))
    rel = next(r for r in data(c.get(ANA, base(book) + "/relations"))["relations"] if r["id"] == mine["id"])
    assert rel["origin"] == "author_written" and rel["type"] == "afecto"


def test_propagation_is_incremental(c, monkeypatch):
    book = new_book(c, "Largo")["id"]
    for i in range(30):  # 30 chapters; the new card is named in one of them only
        extra = " Tomás llegó con Ivo. Tomás e Ivo cenaron." if i == 17 else ""
        write(c, f"C{i}", book, content=("Llovía sobre la ciudad. " * 60) + extra)
    ent(c, book, "Tomás")
    calls = {"fold": 0, "sentences": 0, "segment": 0}
    for name in calls:
        real = getattr(T, name)

        def counted(*a, _f=real, _n=name, **k):
            if _n != "fold" or len(a[0] or "") > 500:  # a chapter folded, not a name
                calls[_n] += 1
            return _f(*a, **k)

        monkeypatch.setattr(T, name, counted)
    from services import atlas_runner

    monkeypatch.setattr(atlas_runner, "analyze_writing", lambda *a, **k: (_ for _ in ()).throw(AssertionError("full reading")))
    ivo = ent(c, book, "Ivo")
    assert ivo["scan"]["mentions"] == 2 and ivo["scan"]["links"][0]["name"] == "Tomás"
    assert calls["fold"] == 0 and calls["segment"] == 0 and calls["sentences"] == 1   # cached folds; one chapter segmented


def test_a_quick_note_says_what_it_names_and_staleness_is_told(c):
    book, ids = book_with(c, "Notas")
    ent(c, book, "Tomás")
    analyze(c, book)
    note = data(c.post(ANA, base(book) + "/inbox", json={"text": "Idea: que Tomás no vuelva nunca a Brava\nY que el faro siga apagado."}), 201)
    assert [r["name"] for r in note["scan"]["refs"]] == ["Tomás", "Brava"] and note["scan"]["skipped"]   # «Brava»: the reading proposed it
    assert note["scan"]["changedSinceReading"] == 0
    data(c.patch(ANA, f"/api/studio/writings/{ids[1]}", json={"content": "Tomás miró el mar."}))
    s = data(c.post(ANA, base(book) + "/entities", json={"name": "mar", "kind": "simbolo"}), 201)["scan"]
    assert s["changedSinceReading"] == 1 and s["mentions"] == 1


def test_fold_cache_is_bounded():
    atlas_scan._FOLDED.clear()
    for i in range(atlas_scan._FOLDED_MAX + 5):
        atlas_scan.folded({"writing_id": i, "hash": "h", "text": "Á"})
    assert len(atlas_scan._FOLDED) == atlas_scan._FOLDED_MAX and atlas_scan.folded({"writing_id": 3, "hash": "x", "text": "É"}) == "e"
