"""
Offline tests for the dynamic taste system: time decay, background/moment mix,
shared book-poem space, MMR, Thompson sampling, events and privacy.
"""
import copy
import os
import sys
import tempfile
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from services import bandit, catalog, embeddings, recommender  # noqa: E402
from services.poetry import recommend as poetry_recommend  # noqa: E402
from services.rec_config import CONFIG, RecConfig  # noqa: E402
from services.taste import build_taste, decay  # noqa: E402
from services.taxonomy import detect_themes, poem_themes  # noqa: E402
from services.text import dedupe_key, subject_terms  # noqa: E402

NOW = datetime(2026, 12, 5, 12, 0, 0)
EMPTY = {"genres": [], "preferences": {}, "favoriteAuthors": []}


def book(title="El extranjero", author="Albert Camus", subjects=("Existentialism", "Philosophical novels"),
         genres=("filosofia",), days=10, rating=5, **kw):
    stamp = (NOW - timedelta(days=days)).date().isoformat()
    return {"id": kw.pop("id", title), "title": title, "authors": [author], "categories": list(subjects),
            "genres": list(genres), "description": "", "status": "read", "rating": rating, "finishedAt": stamp,
            **kw}


def candidate(title, subjects, genres, author=None, **kw):
    author = author or f"Autor {title}"
    terms = subject_terms(subjects)
    b = {"id": f"ol:{title}", "title": title, "authors": [author], "categories": list(subjects), "terms": terms,
         "genres": list(genres), "themes": detect_themes(terms), "description": "", "coverUrl": "x",
         "popularity": 500, "year": 1950, "dedupeKey": dedupe_key(title, [author])}
    b.update(kw)
    return b


def event(kind, key="ol:x", days=0.0, item_type="book", **kw):
    return {"itemKey": key, "itemType": item_type, "kind": kind, "value": kw.pop("value", None),
            "shelf": kw.pop("shelf", None), "at": NOW - timedelta(days=days), "title": kw.pop("title", key),
            "authors": kw.pop("authors", []), "genres": kw.pop("genres", []), "themes": kw.pop("themes", []),
            "terms": kw.pop("terms", []), "vector": None, "vectorModel": None}


SF = candidate("Solaris", ["Science fiction", "Space"], ["ciencia-ficcion"])
LOVE = candidate("Amor y mar", ["Love stories", "Romance"], ["romance"])


# ─── time ────────────────────────────────────────────────────────────────────


def test_decay_halves_every_half_life_and_respects_the_floor():
    assert decay(0, 30) == 1.0
    assert decay(30, 30) == pytest.approx(0.5)
    assert decay(60, 30) == pytest.approx(0.25)
    assert decay(3000, 30, floor=0.35) == 0.35
    assert decay(None, 30) == 1.0


def test_old_ratings_weigh_less_but_never_vanish():
    recent = build_taste(EMPTY, [book(days=1)], [], now=NOW)
    old = build_taste(EMPTY, [book(days=720)], [], now=NOW)
    ancient = build_taste(EMPTY, [book(days=9000)], [], now=NOW)
    assert recent.genre_w["filosofia"] > old.genre_w["filosofia"] > 0
    assert ancient.genre_w["filosofia"] == pytest.approx(1.6 * CONFIG.rated_floor)


def test_without_activity_there_is_no_moment():
    taste = build_taste(EMPTY, [book()], [], now=NOW)
    assert taste.moment is None and taste.mu == 0


def test_the_moment_mixes_in_and_fades():
    library = [book(days=60)]
    gestures = [event("open", f"ol:sf{i}", genres=["ciencia-ficcion"], themes=["cosmos"]) for i in range(4)]
    gestures.append(event("save", "ws.es.a", item_type="poem", title="Noche", themes=["cosmos"]))
    before = recommender.score_book(SF, build_taste(EMPTY, library, [], [], now=NOW))[0]
    now = build_taste(EMPTY, library, [], gestures, now=NOW)
    later = build_taste(EMPTY, library, [], gestures, now=NOW + timedelta(days=15))
    assert 0 < later.mu < now.mu <= CONFIG.moment_mix_max
    assert recommender.score_book(SF, now)[0] > before
    # the background still prefers what has been loved for months
    assert now.genre_w["filosofia"] > now.genre_w["ciencia-ficcion"]
    assert now.moment.genre_w["ciencia-ficcion"] > now.moment.genre_w.get("filosofia", 0)


def test_cards_seen_and_left_unopened_lose_a_little():
    seen = [event("impression", SF["id"], days=d, shelf="for-you") for d in (1, 2, 3)]
    plain = build_taste(EMPTY, [book()], [], [], now=NOW)
    skipped = build_taste(EMPTY, [book()], [], seen, now=NOW)
    assert skipped.skips[SF["id"]] == 3
    assert recommender.score_book(SF, skipped)[0] < recommender.score_book(SF, plain)[0]
    opened = build_taste(EMPTY, [book()], [], seen + [event("open", SF["id"])], now=NOW)
    assert SF["id"] not in opened.skips


def test_score_book_is_pure():
    taste = build_taste(EMPTY, [book()], [], [event("open", "ol:z", genres=["romance"])], now=NOW)
    original = copy.deepcopy(LOVE)
    assert recommender.score_book(LOVE, taste)[0] == recommender.score_book(LOVE, taste)[0]
    assert LOVE == original


# ─── shared space ────────────────────────────────────────────────────────────


def test_plan_b_vectors_work_offline_and_across_languages(monkeypatch):
    spanish = embeddings.lexical("Soledad y silencio junto al mar", ["soledad"])
    english = embeddings.lexical("Alone in the silence of the sea", ["soledad"])
    other = embeddings.lexical("Habits of successful leaders", genres=["desarrollo-personal"])
    assert embeddings.similarity(spanish, english) > 0.4 > embeddings.similarity(spanish, other)
    assert embeddings.model_vector("cualquier texto") is None  # no model configured
    assert embeddings.unpack(embeddings.pack(spanish), "lex").keys() == spanish.keys()
    assert embeddings.similarity(spanish, [0.1, 0.2]) == 0.0  # different models never mix


def test_missing_model_degrades_to_lexical(monkeypatch):
    def boom():
        raise ImportError("fastembed no está instalado")

    monkeypatch.setattr(embeddings, "_load_model", boom)
    monkeypatch.setattr(embeddings, "_worker", None)
    monkeypatch.setattr(embeddings, "_disabled", False)
    onnx = RecConfig(embeddings="onnx")
    assert embeddings.model_vector("texto sin modelo", onnx) is None
    embeddings._pending.join()
    assert embeddings._disabled
    taste = build_taste(EMPTY, [book()], [], now=NOW, config=onnx)
    assert set(taste.centroids) == {"lex"}
    assert recommender.score_book(SF, taste, onnx)[0] is not None


def test_a_saved_poem_moves_book_suggestions():
    lonely = candidate("La isla", ["Loneliness", "Solitude"], ["contemporanea"])
    base = build_taste(EMPTY, [book()], [], [], now=NOW)
    poem = event("save", "ws.es.p", item_type="poem", title="Rima LIII", days=1,
                 themes=poem_themes("Rima", "solo en el silencio, mi soledad"))
    taste = build_taste(EMPTY, [book()], [], [poem], now=NOW)
    score, comps = recommender.score_book(lonely, taste)
    assert score > recommender.score_book(lonely, base)[0]
    reasons = recommender.explain(lonely, comps, taste)
    assert any("Rima LIII" in r and "guardaste" in r for r in reasons)


def _fake_poem(pid, title, author="Anónimo"):
    return {"id": pid, "title": title, "author": {"name": author}, "preview": None,
            "rights": {"status": "public_domain", "allowsFullText": True}}


def test_a_rated_novel_moves_poetry_suggestions(monkeypatch):
    asked = []

    def search(source, lang, jurisdiction, errors, theme=None, author=None):
        asked.append(theme or author)
        return {"muerte": [_fake_poem("ws.es.1", "A la muerte")],
                "tiempo": [_fake_poem("ws.es.2", "El reloj y las horas")]}.get(theme, [])

    monkeypatch.setattr(poetry_recommend, "_search", search)
    novel = book(subjects=["Existentialism", "Death"], themes=["existencialismo", "muerte"])
    out = poetry_recommend.for_you(build_taste(EMPTY, [novel], [], [], now=NOW))
    assert {"muerte", "tiempo"} & set(asked)
    items = out["forYou"]["items"]
    assert items and any("El extranjero" in i["reasons"][0] for i in items)
    assert out["because"] is None  # nothing saved yet


def test_because_you_saved_a_poem(monkeypatch):
    def search(source, lang, jurisdiction, errors, theme=None, author=None):
        return [_fake_poem(f"ws.es.{theme}{i}", f"Poema {theme} {i}", f"Voz {i}") for i in range(3)] if theme else []

    monkeypatch.setattr(poetry_recommend, "_search", search)
    monkeypatch.setattr(poetry_recommend, "CONFIG", RecConfig(poem_shelf_size=2))
    saved = event("favorite", "ws.es.mine", item_type="poem", title="Nocturno", themes=["soledad"])
    out = poetry_recommend.for_you(build_taste(EMPTY, [], [], [saved], now=NOW))
    assert out["because"]["title"] == "Porque guardaste «Nocturno»"
    ids = {i["id"] for i in out["because"]["items"]}
    assert "ws.es.mine" not in ids and not ids & {i["id"] for i in out["forYou"]["items"]}


def test_searching_gives_its_own_reason():
    taste = build_taste(EMPTY, [], [], [event("explore", "genre:ciencia-ficcion", item_type="topic")], now=NOW)
    _, comps = recommender.score_book(SF, taste)
    assert "Lo has estado buscando estos días." in recommender.explain(SF, comps, taste)


# ─── variety ─────────────────────────────────────────────────────────────────


def _scored(*rows):
    return [(score, candidate(title, subjects, genres, author=author), {}) for score, title, subjects, genres, author in rows]


def test_mmr_prefers_variety_over_near_duplicates():
    scored = _scored((0.90, "Marte rojo", ["Science fiction", "Space"], ["ciencia-ficcion"], "A"),
                     (0.89, "Marte rojo vuelve", ["Science fiction", "Space"], ["ciencia-ficcion"], "B"),
                     (0.80, "Cartas de amor", ["Love stories"], ["romance"], "C"),
                     (0.10, "Relleno", ["History"], ["historia"], "D"))
    greedy = recommender.mmr_select(scored, 2, max_per_author=1, genre_penalty=0, lam=1.0)
    varied = recommender.mmr_select(scored, 2, max_per_author=1, genre_penalty=0, lam=0.5)
    assert [b["title"] for _, _, b, _ in greedy] == ["Marte rojo", "Marte rojo vuelve"]
    assert [b["title"] for _, _, b, _ in varied] == ["Marte rojo", "Cartas de amor"]


def test_mmr_keeps_the_author_and_title_limits():
    scored = _scored(*[(1 - i / 10, f"Libro {i}", ["History"], ["historia"], "Misma Autora") for i in range(5)])
    assert len(recommender.mmr_select(scored, 5, max_per_author=2, genre_penalty=0.04, lam=0.75)) == 2


# ─── exploration ─────────────────────────────────────────────────────────────


def _history(n=12):
    out = []
    for i in range(n):
        out.append(event("impression", f"c{i}", days=1, shelf="classics"))
        out.append(event("open", f"c{i}", days=1, shelf="classics"))
        out.append(event("impression", f"u{i}", days=1, shelf="unexpected"))
    return out


def test_thompson_sampling_is_reproducible_and_learns():
    stats = bandit.arms(_history(), NOW)
    shelves = ["unexpected", "classics"]

    def run(seed):
        return bandit.order(shelves, lambda k: ("shelf", k), stats, bandit.rng_for("1", "2026-12-05", seed, "plan"))

    assert run(0) == run(0)
    assert sum(run(seed)[0] == "classics" for seed in range(50)) >= 48


def test_thompson_keeps_the_editorial_order_without_evidence_and_forgets():
    few = bandit.arms(_history(2), NOW)
    assert bandit.order(["b", "a"], lambda k: ("shelf", k), few, bandit.rng_for("1", "d", 0, "p")) == ["b", "a"]
    assert bandit.explore_share(few, bandit.rng_for("1", "d", 0, "p")) is None
    fresh = bandit.arms(_history(), NOW)[("shelf", "classics")][0]
    stale = bandit.arms(_history(), NOW + timedelta(days=120))[("shelf", "classics")][0]
    assert stale < fresh / 10
    share = bandit.explore_share(bandit.arms(_history(), NOW), bandit.rng_for("1", "d", 0, "p"))
    assert CONFIG.explore_share_min <= share <= CONFIG.explore_share_max


# ─── API: events and privacy ─────────────────────────────────────────────────


def _app():
    from app import create_app

    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "signals.db"))


@pytest.fixture()
def app():
    return _app()


@pytest.fixture()
def client(app):
    return app.test_client()


def _rows(app):
    from models import ReaderEvent, ReaderItem

    with app.app_context():
        return ([(e.kind, e.item_key, e.value) for e in ReaderEvent.query.order_by(ReaderEvent.id)],
                {r.item_key: r for r in ReaderItem.query.all()})


POEM = {"id": "a1", "type": "poem", "kind": "save", "key": "ws.es.p",
        "item": {"title": "Rima", "author": "Bécquer", "lines": ["Solo en el silencio", "mi soledad secreta"]}}


def test_events_are_idempotent_capped_and_never_keep_poem_text(app, client):
    assert client.post("/api/events", json={"events": [POEM]}).get_json()["data"]["stored"] == 1
    assert client.post("/api/events", json={"events": [POEM, {**POEM, "id": "a2"}]}).get_json()["data"]["stored"] == 0
    opens = [{"id": f"o{i}", "type": "book", "kind": "open", "key": "ol:1", "item": {"title": "T"}} for i in range(9)]
    assert client.post("/api/events", json={"events": opens}).get_json()["data"]["stored"] == CONFIG.daily_caps["open"]
    forged = [{"id": "f", "type": "book", "kind": "finish", "key": "ol:1"}, {"type": "topic", "kind": "explore", "key": "theme:nope"}]
    assert client.post("/api/events", json={"events": forged}).get_json()["data"]["stored"] == 0
    _, items = _rows(app)
    poem = items["ws.es.p"]
    assert "soledad" in poem.themes and poem.vector
    assert not any("silencio" in str(getattr(poem, c.name)) for c in poem.__table__.columns if c.name != "vector")
    client.post("/api/events", json={"events": [{"type": "poem", "kind": "unsave", "key": "ws.es.p"}]})
    assert "save" not in [k for k, _, _ in _rows(app)[0]]


def test_library_changes_and_reflections_become_signals(app, client):
    payload = {"book": {"title": "Rayuela", "authors": ["Julio Cortázar"], "pageCount": 600}, "status": "want"}
    bid = client.post("/api/books", json=payload).get_json()["data"]["id"]
    client.patch(f"/api/books/{bid}", json={"status": "reading", "currentPage": 300})
    client.patch(f"/api/books/{bid}", json={"status": "read", "rating": 5, "review": "Sí"})
    client.post("/api/studio/writings", json={"title": "r", "inspiration": {
        "poemId": "ws.es.abc", "title": "Rima", "url": "https://example.org/x", "kind": "reflection"}})
    events = _rows(app)[0]
    assert [k for k, _, _ in events] == ["want", "progress", "finish", "rate", "note", "reflect"]
    assert dict((k, v) for k, _, v in events)["progress"] == pytest.approx(0.5)
    client.delete(f"/api/books/{bid}")
    assert [k for k, _, _ in _rows(app)[0]] == ["reflect"]


def test_learning_can_be_switched_off(app, client):
    r = client.patch("/api/profile", json={"learnFromActivity": False})
    assert r.get_json()["data"]["profile"]["learnFromActivity"] is False
    assert client.post("/api/events", json={"events": [POEM]}).get_json()["data"]["stored"] == 0
    client.post("/api/books", json={"book": {"title": "X", "authors": ["Y"]}, "status": "want"})
    assert _rows(app)[0] == []


def test_export_import_and_delete_include_the_history(app, client):
    client.post("/api/events", json={"events": [POEM]})
    backup = client.get("/api/export").get_json()["data"]
    assert [e["kind"] for e in backup["events"]] == ["save"] and backup["readerItems"][0]["vector"]
    client.delete("/api/data")
    events, items = _rows(app)
    assert events == [] and items == {}
    # what the browser still remembers from before the deletion is not re-imported
    old = {**POEM, "id": "late", "at": (datetime.utcnow() - timedelta(days=2)).isoformat() + "Z"}
    assert client.post("/api/events", json={"events": [old]}).get_json()["data"]["stored"] == 0
    assert client.post("/api/import?replace=1", json=backup).status_code == 200
    events, items = _rows(app)
    assert [k for k, _, _ in events] == ["save"] and "soledad" in items["ws.es.p"].themes


def test_gestures_reorder_cached_candidates_at_once(app, client, monkeypatch):
    calls = []
    pool = [candidate(f"Libro {i}", ["Science fiction"], ["ciencia-ficcion"]) for i in range(5)]

    def run_parallel(requests):
        calls.append(len(requests))
        return [[dict(b) for b in pool]]

    monkeypatch.setattr(catalog, "run_parallel", run_parallel)
    monkeypatch.setattr(catalog, "describe_many", lambda books, limit=12: books)
    recommender._pools.clear()
    first = client.get("/api/discover/section?key=for-you").get_json()["data"]["items"]
    client.post("/api/feedback", json={"item": first[0], "kind": "dismiss"})
    again = client.get("/api/discover/section?key=for-you").get_json()["data"]["items"]
    assert first[0]["id"] not in [i["id"] for i in again] and len(again) == len(first) - 1
    assert len(calls) == 1  # candidates came from the cache; only the ranking was redone
    recommender._pools.clear()


# ─── retention ───────────────────────────────────────────────────────────────


def _old_activity(app):
    """Two accounts that never send anything again, with activity from two years ago."""
    from models import ReaderEvent, ReaderItem, User, db

    past = datetime.utcnow() - timedelta(days=CONFIG.retention_days + 30)
    recent = datetime.utcnow() - timedelta(days=CONFIG.retention_days - 30)
    with app.app_context():
        for uid in (101, 102):
            db.session.add(User(id=uid, handle=f"u{uid}"))
        db.session.flush()
        rows = [(101, "ol:viejo", "open", past), (101, "ws.es.guardado", "save", past),
                (101, "ws.es.guardado", "open", past), (101, "ol:reciente", "open", recent),
                (102, "ol:viejo", "finish", past)]
        for n, (uid, key, kind, at) in enumerate(rows):
            db.session.add(ReaderEvent(user_id=uid, client_id=str(n), item_type="book", item_key=key, kind=kind,
                                       created_at=at))
        for uid, key in {(r[0], r[1]) for r in rows}:
            db.session.add(ReaderItem(user_id=uid, item_key=key, item_type="book", title=key))
        db.session.commit()


def _left(app):
    from models import ReaderEvent, ReaderItem

    with app.app_context():
        return (sorted((e.user_id, e.item_key, e.kind) for e in ReaderEvent.query),
                sorted((r.user_id, r.item_key) for r in ReaderItem.query))


KEPT = ([(101, "ol:reciente", "open"), (101, "ws.es.guardado", "save")],
        [(101, "ol:reciente"), (101, "ws.es.guardado")])


def test_expired_activity_is_deleted_even_for_inactive_accounts(app):
    from services import signals

    _old_activity(app)
    with app.app_context():
        assert signals.purge_expired() == 3
    assert _left(app) == KEPT


def test_expired_activity_is_not_read_or_exported_before_the_purge(app):
    from services import signals

    _old_activity(app)
    with app.app_context():
        assert [e["itemKey"] for e in signals.event_dicts(102)] == []
        events, items = signals.export_signals(101)
    assert sorted(e["kind"] for e in events) == ["open", "save"]
    assert sorted(i["itemKey"] for i in items) == ["ol:reciente", "ws.es.guardado"]


def test_the_purge_runs_at_start_up_and_once_a_day(app, client, monkeypatch):
    from services import signals

    _old_activity(app)
    monkeypatch.setattr(signals, "_purged_on", None)
    client.get("/api/meta")  # first request of the day
    assert _left(app) == KEPT
    with app.app_context():
        assert signals.purge_if_due() is False  # already done today
        assert signals.purge_if_due(datetime.utcnow() + timedelta(days=1)) is True
    path = app.config["SQLALCHEMY_DATABASE_URI"]
    other = _app()
    _old_activity(other)
    from app import create_app

    create_app(other.config["SQLALCHEMY_DATABASE_URI"])  # a restart
    assert _left(other) == KEPT and path != other.config["SQLALCHEMY_DATABASE_URI"]


def test_an_old_poem_in_the_collection_is_still_accepted(app, client):
    old = (datetime.utcnow() - timedelta(days=800)).isoformat() + "Z"
    assert client.post("/api/events", json={"events": [{**POEM, "at": old}]}).get_json()["data"]["stored"] == 1
    stale = {"id": "s", "type": "book", "kind": "open", "key": "ol:1", "at": old}
    assert client.post("/api/events", json={"events": [stale]}).get_json()["data"]["stored"] == 0


def _save(key, at=None, kind="save"):
    ev = {**POEM, "id": key + kind, "key": key, "kind": kind}
    return {**ev, "at": at.isoformat() + "Z"} if at else ev


def test_removing_an_old_poem_deletes_it_even_with_learning_off(app, client):
    old = datetime.utcnow() - timedelta(days=800)
    client.post("/api/events", json={"events": [_save("ws.es.viejo", old)]})
    client.patch("/api/profile", json={"learnFromActivity": False})
    client.post("/api/events", json={"events": [{"type": "poem", "kind": "unsave", "key": "ws.es.viejo"}]})
    assert _rows(app)[0] == []


def test_old_saves_no_longer_in_the_collection_are_deleted(app, client):
    old = datetime.utcnow() - timedelta(days=800)
    client.post("/api/events", json={"events": [
        _save("ws.es.sigue", old), _save("ws.es.quitado", old), _save("ws.es.sigue", old, "favorite")]})
    res = client.post("/api/events/collection", json={"saved": ["ws.es.sigue"], "favorites": []})
    assert res.get_json()["data"]["removed"] == 2
    events, items = _rows(app)
    assert [(k, key) for k, key, _ in events] == [("save", "ws.es.sigue")]
    assert list(items) == ["ws.es.sigue"]
    assert client.post("/api/events/collection", json={}).status_code == 400  # a missing list is not "empty"
    client.post("/api/events/collection", json={"saved": [], "favorites": []})
    assert _rows(app) == ([], {})


def test_collection_sync_only_touches_its_own_account(accounts):
    _, client = accounts
    for name in ("ana", "bea"):
        client.post("/api/events", json={"events": [POEM]}, headers=_h(name))
    assert client.post("/api/events/collection", json={"saved": [], "favorites": []}).status_code == 401
    client.post("/api/events/collection", json={"saved": [], "favorites": []}, headers=_h("ana"))
    assert len(client.get("/api/export", headers=_h("bea")).get_json()["data"]["events"]) == 1


# ─── accounts and friends ────────────────────────────────────────────────────

UIDS = {name: f"{i}" * 8 + "-0000-0000-0000-000000000000" for i, name in enumerate(["me", "ana", "bea", "cris"], 1)}


@pytest.fixture()
def accounts(monkeypatch):
    import config
    from services import auth

    monkeypatch.setattr(config, "AUTH_REQUIRED", True)
    monkeypatch.setattr(auth, "verify", lambda t: {"uid": UIDS[t], "email": f"{t}@example.com", "name": t} if t in UIDS else None)
    application = _app()
    client = application.test_client()
    for name in UIDS:
        client.get("/api/books", headers=_h(name))
    return application, client


def _h(name):
    return {"Authorization": f"Bearer {name}"}


def test_events_need_a_session_and_stay_in_their_account(accounts):
    application, client = accounts
    assert client.post("/api/events", json={"events": [POEM]}).status_code == 401
    assert client.get("/api/recommend/poems").status_code == 401
    client.post("/api/events", json={"events": [POEM]}, headers=_h("ana"))
    assert client.get("/api/export", headers=_h("bea")).get_json()["data"]["events"] == []
    assert len(client.get("/api/export", headers=_h("ana")).get_json()["data"]["events"]) == 1


def test_friends_signal_needs_opt_in_numbers_and_respects_blocks(accounts):
    from models import Book, User, db
    from services.collab import liked_by_friends
    from social_models import FriendLink, SocialProfile, UserBlock

    application, _ = accounts
    with application.app_context():
        ids = {name: User.query.filter_by(supabase_uid=uid).first().id for name, uid in UIDS.items()}
        me = ids.pop("me")
        for name, uid in ids.items():
            lo, hi = sorted((me, uid))
            db.session.add(FriendLink(user_low=lo, user_high=hi, requested_by=me, status="accepted"))
            db.session.add(SocialProfile(user_id=uid, username=name + "_x", share_taste=False))
            liked = "comun" if name != "cris" else "solo"
            db.session.add(Book(user_id=uid, title=liked, dedupe_key=liked, status="read", rating=5))
        db.session.commit()
        assert liked_by_friends(me) == set()  # nobody opted in
        for profile in SocialProfile.query.all():
            profile.share_taste = True
        db.session.commit()
        assert liked_by_friends(me) == {"comun"}  # never the book only one person liked
        db.session.add(UserBlock(blocker_id=ids["cris"], blocked_id=me))
        db.session.commit()
        assert liked_by_friends(me) == set()  # two contributors are too few to stay anonymous
