"""Planes lectores: recorridos curados que se agregan completos (sin red: el catálogo está simulado)."""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from services import catalog, reading_plans  # noqa: E402
from services.text import dedupe_key  # noqa: E402


@pytest.fixture()
def client(monkeypatch):
    from app import create_app

    db_path = os.path.join(tempfile.mkdtemp(prefix="plans-"), "t.db")
    reading_plans._cache.clear()

    def fake_search(query, lang="es", limit=20):
        # The catalog answers with the right book for every work, plus a wrong-author namesake first.
        for plan in reading_plans.PLANS:
            for title, author, year, _ in plan["works"]:
                if query == f"{title} {author}":
                    return {"items": [
                        {"id": "ol:X", "title": title, "authors": ["Alguien Más"], "coverUrl": "wrong"},
                        {"id": f"ol:{abs(hash(title))}", "title": title, "authors": [author], "year": year,
                         "coverUrl": f"https://covers/{abs(hash(title))}.jpg", "pageCount": 200,
                         "dedupeKey": dedupe_key(title, [author])},
                    ], "sources": {}}
        return {"items": [], "sources": {}}

    monkeypatch.setattr(catalog, "search", fake_search)
    monkeypatch.setattr(catalog, "enrich", lambda *a, **k: None)
    return create_app("sqlite:///" + db_path).test_client()


def body(res, status=200):
    assert res.status_code == status, res.get_json()
    return res.get_json()["data"]


def plan_list(client, name):
    return next(l for l in body(client.get("/api/lists")) if l["name"] == name)


def test_every_plan_is_well_formed():
    assert len(reading_plans.PLANS) >= 5
    from services.taxonomy import GENRE_BY_KEY, THEME_BY_KEY

    for plan in reading_plans.PLANS:
        assert plan["works"], plan["key"]
        assert set(plan["genres"]) <= set(GENRE_BY_KEY) and set(plan["themes"]) <= set(THEME_BY_KEY)
        titles = [w[0] for w in plan["works"]]
        assert len(titles) == len(set(titles))
        assert all(w[1] and w[3] for w in plan["works"])


def test_the_list_of_plans_follows_the_readers_taste(client):
    plans = body(client.get("/api/plans"))["plans"]
    assert [p["key"] for p in plans] == [p["key"] for p in reading_plans.PLANS]  # nothing known: written order
    assert all(p["inLibrary"] == 0 for p in plans)
    # A reader of philosophy sees the philosophy plans first, with a reason.
    client.post("/api/books", json={"book": {"title": "El extranjero", "authors": ["Albert Camus"],
                                             "categories": ["Existentialism", "Philosophical fiction"], "genres": ["filosofia"]},
                                   "status": "read", "rating": 5})
    plans = body(client.get("/api/plans"))["plans"]
    assert plans[0]["key"] in ("existencialismo", "filosofia-primeros-pasos") and plans[0]["reason"]
    assert next(p for p in plans if p["key"] == "existencialismo")["inLibrary"] >= 1


def test_the_detail_picks_the_right_author_and_marks_what_you_have(client):
    d = body(client.get("/api/plans/distopias"))
    first = d["items"][0]
    assert first["title"] == "Nosotros" and first["coverUrl"].startswith("https://covers/")  # not the namesake
    assert d["inLibrary"] == 0 and d["shelfId"] is None
    assert client.get("/api/plans/no-existe").status_code == 404


def test_adding_a_plan_creates_one_list_and_all_the_books_as_want(client):
    n = len(reading_plans.PLAN_BY_KEY["distopias"]["works"])
    res = body(client.post("/api/plans/distopias/add"), 201)
    assert res["added"] == n and res["kept"] == 0 and res["newShelf"] is True
    books = body(client.get("/api/books"))
    assert len(books) == n and {b["status"] for b in books} == {"want"}
    mine = plan_list(client, "Distopías")  # next to the lists every reader starts with
    assert len(mine["bookIds"]) == n
    d = body(client.get("/api/plans/distopias"))
    assert d["inLibrary"] == n and d["shelfId"] == mine["id"]


def test_adding_twice_does_not_duplicate_and_keeps_what_you_already_did(client):
    client.post("/api/books", json={"book": {"title": "1984", "authors": ["George Orwell"]}, "status": "read", "rating": 5})
    first = body(client.post("/api/plans/distopias/add"), 201)
    assert first["kept"] == 1
    again = body(client.post("/api/plans/distopias/add"), 201)
    assert again["added"] == 0 and again["newShelf"] is False
    n = len(reading_plans.PLAN_BY_KEY["distopias"]["works"])
    assert len(body(client.get("/api/books"))) == n
    assert len(plan_list(client, "Distopías")["bookIds"]) == n  # the one you had joined the list
    assert [l["name"] for l in body(client.get("/api/lists"))].count("Distopías") == 1
    orwell = next(b for b in body(client.get("/api/books")) if b["title"] == "1984")
    assert orwell["status"] == "read" and orwell["rating"] == 5  # untouched


def test_a_work_the_catalog_does_not_know_is_still_added(client, monkeypatch):
    monkeypatch.setattr(catalog, "search", lambda *a, **k: {"items": [], "sources": {}})
    reading_plans._cache.clear()
    res = body(client.post("/api/plans/filosofia-primeros-pasos/add"), 201)
    assert res["added"] == len(reading_plans.PLAN_BY_KEY["filosofia-primeros-pasos"]["works"])
    assert client.post("/api/plans/nada/add").status_code == 404
