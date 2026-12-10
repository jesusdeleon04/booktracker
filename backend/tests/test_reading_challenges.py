"""Retos de lectura: catálogo, evaluadores auto, marcas manuales y estados (sin red)."""
import os
import sys
import tempfile
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from services import reading_challenges as rc  # noqa: E402


@pytest.fixture()
def app():
    from app import create_app

    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(prefix="challenges-"), "t.db"))


@pytest.fixture()
def client(app):
    return app.test_client()


def body(res, status=200):
    assert res.status_code == status, res.get_json()
    return res.get_json()["data"]


def by_key(client, key):
    return next(c for c in body(client.get("/api/challenges"))["challenges"] if c["key"] == key)


def add_book(app, **kw):
    from models import Book
    from services.users import current_user

    with app.test_request_context():
        uid = current_user().id
        from models import db

        data = dict(title="Libro", authors=["A"], status="read", genres=[], page_count=200)
        data.update(kw)
        b = Book(user_id=uid, **data)
        db.session.add(b)
        db.session.commit()
        return b.id


def test_the_catalog_is_well_formed():
    assert len(rc.CHALLENGES) == len({c["key"] for c in rc.CHALLENGES}) == 27
    for c in rc.CHALLENGES:
        assert c["branch"] in rc.BRANCH_KEYS and c["kind"] in ("auto", "manual") and c["goal"] >= 1
        assert c["title"] and c["blurb"] and c["requires"] == []
        assert c["kind"] == "manual" or c["key"] in rc.EVALUATORS


def test_the_list_starts_empty_and_every_challenge_is_available(client):
    data = body(client.get("/api/challenges"))
    assert len(data["challenges"]) == 27 and {c["state"] for c in data["challenges"]} == {None}
    assert [b["key"] for b in data["branches"]] == ["constancia", "exploracion", "mirada", "cuaderno", "compartir"]
    assert client.post("/api/challenges/nada/start").status_code == 404


def test_an_auto_challenge_counts_history_or_from_today(app, client):
    add_book(app, title="Viejo", finished_at="2020-05-01")
    assert by_key(client, "prologo")["historyCount"] == 1  # the history already gives it
    body(client.post("/api/challenges/prologo/start", json={"since": "today"}), 201)
    c = by_key(client, "prologo")
    assert c["state"] == "active" and c["count"] == 0 and c["since"]  # the old book does not count
    add_book(app, title="Nuevo", finished_at=datetime.utcnow().date().isoformat())
    c = by_key(client, "prologo")
    assert c["state"] == "done" and c["cycles"] == 1 and c["completedAt"] and c["evidence"][0]["title"] == "Nuevo"
    stamped = c["completedAt"]
    assert by_key(client, "prologo")["completedAt"] == stamped and by_key(client, "prologo")["cycles"] == 1  # once


def test_counting_the_history_completes_at_once(app, client):
    add_book(app, title="Viejo", finished_at="2020-05-01")
    body(client.post("/api/challenges/prologo/start", json={"since": "history"}), 201)
    assert by_key(client, "prologo")["state"] == "done"


def test_the_reading_evaluators(app, client):
    add_book(app, title="Fogata", started_at="2024-01-01", finished_at="2024-01-09", page_count=300)
    add_book(app, title="Aliento", started_at="2024-02-02", finished_at="2024-02-02", page_count=120)
    add_book(app, title="Tocho", started_at="2024-03-01", finished_at="2024-03-20", page_count=700)
    add_book(app, title="Ligero", finished_at="2024-03-25", page_count=150)
    for key in ("fogata", "un-solo-aliento", "texto-largo", "doble-o-nada"):
        client.post(f"/api/challenges/{key}/start", json={"since": "history"})
    got = {k: by_key(client, k) for k in ("fogata", "un-solo-aliento", "texto-largo", "doble-o-nada")}
    assert all(c["state"] == "done" for c in got.values()), {k: (c["state"], c["count"]) for k, c in got.items()}
    assert {e["title"] for e in got["doble-o-nada"]["evidence"]} == {"Tocho", "Ligero"}


def test_three_realms_needs_three_different_genres(app, client):
    add_book(app, title="A", genres=["fantasia", "misterio"], finished_at="2024-01-01")
    add_book(app, title="B", genres=["fantasia"], finished_at="2024-01-02")
    client.post("/api/challenges/tres-reinos/start", json={"since": "history"})
    assert by_key(client, "tres-reinos")["count"] == 2  # A takes misterio, B takes fantasia
    add_book(app, title="C", genres=["historia"], finished_at="2024-01-03")
    assert by_key(client, "tres-reinos")["state"] == "done"


def test_outside_your_zone_and_classic_and_current(app, client):
    from models import db
    from services.users import current_profile

    with app.test_request_context():
        current_profile().genres = ["fantasia"]
        db.session.commit()
    add_book(app, title="Más fantasía", genres=["fantasia"], finished_at="2024-01-01", year=1940)
    client.post("/api/challenges/fuera-de-tu-zona/start", json={"since": "history"})
    client.post("/api/challenges/clasico-y-actual/start", json={"since": "history"})
    assert by_key(client, "fuera-de-tu-zona")["count"] == 0
    assert by_key(client, "clasico-y-actual")["count"] == 1
    add_book(app, title="Historia", genres=["historia"], finished_at="2024-01-02", year=1999)
    add_book(app, title="Reciente", genres=["fantasia"], finished_at="2024-01-03", year=2010)
    assert by_key(client, "fuera-de-tu-zona")["state"] == "done"
    assert by_key(client, "clasico-y-actual")["state"] == "done"


def test_notebook_challenges(app, client):
    from models import BookHighlight, db
    from services.users import current_user

    ids = [add_book(app, title=f"L{i}", finished_at="2024-01-0%d" % (i + 1), review="Una línea." if i < 5 else "") for i in range(5)]
    for k in ("frase-que-se-queda", "forjador-de-citas", "grimorio", "micro-reflexion"):
        client.post(f"/api/challenges/{k}/start", json={"since": "history"})
    assert by_key(client, "grimorio")["state"] == "done"  # five books with a review
    assert by_key(client, "micro-reflexion")["state"] == "done"
    with app.test_request_context():
        uid = current_user().id
        for i in range(5):  # five highlights, all in the same two books: not enough books yet
            db.session.add(BookHighlight(user_id=uid, book_id=ids[i % 2], locator={}, quote="q", note="n" if i == 0 else ""))
        db.session.commit()
    assert by_key(client, "frase-que-se-queda")["state"] == "done"
    f = by_key(client, "forjador-de-citas")
    assert f["state"] == "active" and f["count"] == 4
    with app.test_request_context():
        db.session.add(BookHighlight(user_id=uid, book_id=ids[2], locator={}, quote="q"))
        db.session.commit()
    assert by_key(client, "forjador-de-citas")["state"] == "done"


def test_seven_nights_is_automatic_only_with_activity_on(app, client):
    from models import ReaderEvent, ReaderProfile, db
    from services.users import current_profile, current_user

    with app.test_request_context():
        uid = current_user().id
        current_profile()  # learn_from_activity is on by default
        base = datetime(2024, 5, 1, 22, 0)
        for i in range(7):
            db.session.add(ReaderEvent(user_id=uid, client_id=f"e{i}", item_type="book", item_key="ol:x", kind="open",
                                       created_at=base + timedelta(days=i)))
        db.session.commit()
    assert by_key(client, "siete-noches")["kind"] == "auto"
    client.post("/api/challenges/siete-noches/start", json={"since": "history"})
    assert by_key(client, "siete-noches")["state"] == "done"

    with app.test_request_context():  # a reader who turned activity off gets seven manual marks
        from models import ReaderProfile

        ReaderProfile.query.filter_by(user_id=uid).update({"learn_from_activity": False})
        db.session.commit()
    c = by_key(client, "siete-noches")
    assert c["kind"] == "manual"


def test_manual_marks_and_states(client, app):
    key = "mapa-de-lugares"
    assert client.post(f"/api/challenges/{key}/mark", json={}).status_code == 404  # not accepted yet
    body(client.post(f"/api/challenges/{key}/start"), 201)
    assert body(client.post(f"/api/challenges/{key}/start"))["state"] == "active"  # idempotent
    book = add_book(app, title="Mapa")
    body(client.post(f"/api/challenges/{key}/mark", json={"note": "  La casa  ", "bookId": book}), 201)
    c = by_key(client, key)
    assert c["count"] == 1 and c["marks"][0]["note"] == "La casa" and c["marks"][0]["bookId"] == book
    assert client.post(f"/api/challenges/{key}/mark", json={"bookId": 9999}).status_code == 404

    body(client.post(f"/api/challenges/{key}/pause"))
    assert by_key(client, key)["state"] == "paused" and by_key(client, key)["count"] == 1  # nothing lost
    assert client.post(f"/api/challenges/{key}/mark", json={}).status_code == 409
    body(client.post(f"/api/challenges/{key}/resume"))
    body(client.post(f"/api/challenges/{key}/mark", json={}), 201)
    assert client.delete(f"/api/challenges/{key}/marks/7").status_code == 404
    assert body(client.delete(f"/api/challenges/{key}/marks/0"))["count"] == 1
    body(client.post(f"/api/challenges/{key}/mark", json={}), 201)
    body(client.post(f"/api/challenges/{key}/mark", json={}), 201)
    c = by_key(client, key)
    assert c["state"] == "done" and c["cycles"] == 1 and c["completedAt"]
    assert client.post(f"/api/challenges/{key}/mark", json={}).status_code == 409
    assert client.post(f"/api/challenges/{key}/pause").status_code == 409
    assert client.delete(f"/api/challenges/{key}/marks/0").status_code == 409


def test_reset_keeps_the_earned_seals(client):
    key = "a-ciegas"
    client.post(f"/api/challenges/{key}/start")
    client.post(f"/api/challenges/{key}/mark", json={"note": "sin contraportada"})
    assert by_key(client, key)["cycles"] == 1
    c = body(client.post(f"/api/challenges/{key}/reset"))
    assert c["state"] == "active" and c["marks"] == [] and c["cycles"] == 1 and c["completedAt"] is None
    client.post(f"/api/challenges/{key}/mark", json={})
    assert by_key(client, key)["cycles"] == 2
    assert client.post("/api/challenges/prologo/reset").status_code == 404  # never accepted


def test_an_auto_challenge_cannot_be_marked(client):
    client.post("/api/challenges/prologo/start")
    assert client.post("/api/challenges/prologo/mark", json={}).status_code == 409


def test_echo_needs_two_different_books(client, app):
    a, b = add_book(app, title="A"), add_book(app, title="B")
    client.post("/api/challenges/eco-entre-mundos/start")
    assert client.post("/api/challenges/eco-entre-mundos/mark", json={}).status_code == 400
    body(client.post("/api/challenges/eco-entre-mundos/mark", json={"bookId": a}), 201)
    assert client.post("/api/challenges/eco-entre-mundos/mark", json={"bookId": a}).status_code == 409
    body(client.post("/api/challenges/eco-entre-mundos/mark", json={"bookId": b}), 201)
    assert by_key(client, "eco-entre-mundos")["state"] == "done"


def test_the_messenger_counts_a_recommendation_of_a_finished_book(app, client):
    from models import db
    from social_models import SharedBook
    from services.users import current_user
    from models import User

    add_book(app, title="El extranjero", finished_at="2024-01-01")
    client.post("/api/challenges/mensajero/start", json={"since": "history"})
    assert by_key(client, "mensajero")["state"] == "active"
    with app.test_request_context():
        uid = current_user().id
        friend = User(handle="amigo")
        db.session.add(friend)
        db.session.flush()
        db.session.add(SharedBook(sender_id=uid, recipient_id=friend.id, client_key="k1", title="El Extranjero"))
        db.session.commit()
    assert by_key(client, "mensajero")["state"] == "done"
