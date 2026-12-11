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


def test_plans_match_the_reader_and_the_rest_are_just_other_routes(client):
    nothing = body(client.get("/api/plans"))
    assert nothing["personal"] is False and not any(p["matched"] for p in nothing["plans"])
    # A romance and catholic-fiction reader: Greene is in the catholic plan, and the genre is romance.
    client.post("/api/books", json={"book": {"title": "Orgullo y prejuicio", "authors": ["Jane Austen"],
                                             "categories": ["Love stories", "Romance"], "genres": ["romance"]},
                                   "status": "read", "rating": 5})
    got = body(client.get("/api/plans"))
    assert got["personal"] is True
    first = got["plans"][0]
    assert first["key"] == "amores-de-novela" and first["matched"] and "Jane Austen" in first["reason"]
    far = next(p for p in got["plans"] if p["key"] == "ciencia-para-curiosos")
    assert far["matched"] is False


def test_a_finished_plan_gives_way_and_the_detail_says_where_to_start(client):
    client.post("/api/books", json={"book": {"title": "Nosotros", "authors": ["Yevgueni Zamiatin"], "genres": ["distopia"],
                                             "categories": ["Dystopias"]}, "status": "read", "rating": 5})
    d = body(client.get("/api/plans/distopias"))
    assert d["reason"]
    starts = [i for i in d["items"] if i["startHere"]]
    assert len(starts) == 1 and starts[0]["bookId"] is None  # never one you already have
    # read everything: the plan stops being recommended
    for t, a, *_ in reading_plans.PLAN_BY_KEY["distopias"]["works"]:
        client.post("/api/books", json={"book": {"title": t, "authors": [a]}, "status": "read"})
    got = body(client.get("/api/plans"))["plans"]
    done = next(p for p in got if p["key"] == "distopias")
    assert done["matched"] is False and done["reason"] == "Ya lo leíste completo."
    assert got[-1]["key"] == "distopias" or done["fit"] < got[0]["fit"]


def _fake_explore(monkeypatch):
    from services import recommender

    def item(n, pages):
        return {"id": f"ol:{n}", "title": f"Libro {n}", "authors": [f"Autora {n}"], "pageCount": pages, "year": 1990 + n,
                "coverUrl": "https://c/x.jpg", "reasons": [f"Porque te gusta el tema {n}."], "score": 1.0 - n / 100}

    monkeypatch.setattr(recommender, "explore", lambda kind, key, taste, page=1: [item(n, 500 - n * 40) for n in range(6)])
    monkeypatch.setattr(recommender, "_unexpected", lambda taste, seed: [])
    monkeypatch.setattr(recommender, "_authors", lambda taste, n=2: [])


def test_plans_are_made_from_the_readers_profile_and_can_be_added(client, monkeypatch):
    _fake_explore(monkeypatch)
    assert body(client.get("/api/plans/personal"))["plans"] == []  # nothing known: nothing invented
    client.post("/api/books", json={"book": {"title": "Orgullo y prejuicio", "authors": ["Jane Austen"],
                                             "categories": ["Romance"], "genres": ["romance"]}, "status": "read", "rating": 5})
    mine = body(client.get("/api/plans/personal"))["plans"]
    assert mine and all(p["personal"] and p["key"].startswith("para-ti.") for p in mine)
    assert mine[0]["title"] == "Tu ruta de romance"
    key = mine[0]["key"]
    d = body(client.get(f"/api/plans/{key}"))
    pages = [i["pageCount"] for i in d["items"]]
    assert pages == sorted(pages) and d["items"][0]["startHere"] and d["items"][0]["note"].startswith("Porque")
    res = body(client.post(f"/api/plans/{key}/add"), 201)
    assert res["added"] == len(d["items"])
    assert len(plan_list(client, "Tu ruta de romance")["bookIds"]) == len(d["items"])
    # after adding, the same plan still opens and shows what you have
    again = body(client.get(f"/api/plans/{key}"))
    assert again["inLibrary"] == len(d["items"])


def test_the_nobel_year_tells_how_many_pages_a_day(client):
    plan = reading_plans.PLAN_BY_KEY["nobel-en-un-ano"]
    assert plan["days"] == 365 and len(plan["works"]) >= 20
    d = body(client.get("/api/plans/nobel-en-un-ano"))
    sc = d["schedule"]
    assert sc["days"] == 365 and sc["books"] == len(plan["works"])
    assert sc["perDay"] == -(-sc["totalPages"] // 365) and 8 <= sc["perDay"] <= 40
    assert d["perDay"] == -(-sum(w[4] for w in plan["works"]) // 365)  # also known without opening the plan
    days = [(i["fromDay"], i["toDay"]) for i in d["items"]]
    assert days[0][0] == 1 and days[-1][1] == 365
    assert all(a[1] < b[0] or a[1] + 1 >= b[0] for a, b in zip(days, days[1:]))  # one book after another
    # an ordinary plan has no schedule
    assert "schedule" not in body(client.get("/api/plans/distopias"))
