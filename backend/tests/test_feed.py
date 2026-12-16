"""Tertulia pública, fases 2–4: feeds «Para ti» y «Siguiendo», formatos, lectores sugeridos, silenciar, ocultar y denunciar."""
import os
import tempfile

import pytest

import config
from services import auth
from tests.test_follows import follow, poem  # noqa: F401
from tests.test_social import ANA, BEA, CARO, TOKENS, befriend, data, me, writing

DANI = "tok-dani"
TOKENS[DANI] = {"uid": "dddddddd-0000-0000-0000-000000000004", "email": "dani@example.com", "name": "Dani Lector", "picture": None}
ERNA = "tok-erna"
TOKENS[ERNA] = {"uid": "eeeeeeee-0000-0000-0000-000000000005", "email": "erna@example.com", "name": "Erna Lectora", "picture": None}


@pytest.fixture()
def app(monkeypatch):
    from app import create_app

    monkeypatch.setattr(config, "AUTH_REQUIRED", True)
    monkeypatch.setattr(auth, "verify", lambda t: TOKENS.get(t))
    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "feed.db"))


@pytest.fixture()
def c(app):
    client = app.test_client()

    class Caller:
        def __getattr__(self, method):
            def call(token, path, **kw):
                return getattr(client, method)(path, headers={"Authorization": f"Bearer {token}"}, **kw)
            return call

    return Caller()


def publish(c, tok, title, kind="escrito", public=True, audience="friends"):
    w = writing(c, tok, title=title, content=f"Texto de {title}")
    return data(c.post(tok, "/api/publications", json={
        "writingId": w["id"], "audience": audience, "clientKey": f"k-{title}", "kind": kind, "public": public}), 201)


def titles(c, tok, tab="para-ti"):
    return [i["title"] for i in data(c.get(tok, f"/api/feed?tab={tab}"))["items"]]


def test_following_feed_shows_followed_and_friends_only(c):
    bea, caro = me(c, BEA)["id"], me(c, CARO)["id"]
    publish(c, BEA, "De Bea")
    publish(c, CARO, "De Caro")
    publish(c, DANI, "Íntimo de Dani", public=False)
    assert titles(c, ANA, "siguiendo") == []
    follow(c, ANA, bea)
    assert titles(c, ANA, "siguiendo") == ["De Bea"]
    befriend(c, ANA, DANI)
    assert set(titles(c, ANA, "siguiendo")) == {"De Bea", "Íntimo de Dani"}
    assert "De Caro" not in titles(c, ANA, "siguiendo")
    reasons = {i["title"]: i["reasons"] for i in data(c.get(ANA, "/api/feed?tab=siguiendo"))["items"]}
    assert reasons["De Bea"] == ["Sigues a su autor"] and reasons["Íntimo de Dani"] == ["Es amigo tuyo"]


def test_for_you_is_public_work_with_reasons_and_never_your_own(c):
    bea = me(c, BEA)["id"]
    publish(c, BEA, "Reseña de Bea", kind="resena")
    publish(c, CARO, "Carta de Caro", kind="carta")
    publish(c, ANA, "Mío")
    publish(c, DANI, "Privado de Dani", public=False)
    assert set(titles(c, ANA)) == {"Reseña de Bea", "Carta de Caro"}
    follow(c, ANA, bea)
    items = data(c.get(ANA, "/api/feed?tab=para-ti"))["items"]
    assert items[0]["title"] == "Reseña de Bea" and "Sigues a su autor" in items[0]["reasons"]  # followed author ranks first
    assert all(i["reasons"] for i in items) and {i["kind"] for i in items} == {"resena", "carta"}


def test_feeds_respect_blocks_mutes_private_profiles_and_hides(c):
    bea, caro = me(c, BEA)["id"], me(c, CARO)["id"]
    pb = publish(c, BEA, "De Bea")
    publish(c, CARO, "De Caro")
    data(c.post(ANA, "/api/social/mutes", json={"userId": bea}))
    assert titles(c, ANA) == ["De Caro"]
    data(c.delete(ANA, f"/api/social/mutes/{bea}"))
    assert set(titles(c, ANA)) == {"De Bea", "De Caro"}
    data(c.post(ANA, "/api/feed/hide", json={"publicationId": pb["id"]}))
    assert titles(c, ANA) == ["De Caro"]
    data(c.delete(ANA, f"/api/feed/hide/{pb['id']}"))
    data(c.patch(CARO, "/api/social/me", json={"privacy": {"isPrivate": True}}))
    assert titles(c, ANA) == ["De Bea"]  # private profile: closed to people who are not approved
    data(c.post(BEA, "/api/social/blocks", json={"userId": me(c, ANA)["id"]}))
    assert titles(c, ANA) == []
    assert caro


def test_three_reports_take_a_public_publication_out_of_circulation(c):
    pub = publish(c, BEA, "Dudosa", kind="poema")
    assert data(c.get(ANA, "/api/social/poets"))
    for tok in (ANA, ANA, CARO):  # the second one of Ana is idempotent: still two readers
        data(c.post(tok, "/api/reports", json={"publicationId": pub["id"], "reason": "spam"}), 201)
    assert titles(c, ERNA) == ["Dudosa"]
    data(c.post(DANI, "/api/reports", json={"publicationId": pub["id"], "reason": "spam"}), 201)
    assert titles(c, ERNA) == [] and data(c.get(ERNA, "/api/social/poets")) == []
    assert c.get(ERNA, f"/api/publications/{pub['id']}").status_code == 404
    assert data(c.get(BEA, f"/api/publications/{pub['id']}"))["title"] == "Dudosa"  # the author keeps it


def test_reports_need_a_readable_publication_a_reason_and_not_your_own(c):
    pub = publish(c, BEA, "X")
    private = publish(c, BEA, "Y", public=False)
    assert c.post(BEA, "/api/reports", json={"publicationId": pub["id"], "reason": "spam"}).status_code == 400
    assert c.post(ANA, "/api/reports", json={"publicationId": pub["id"], "reason": "nada"}).status_code == 400
    assert c.post(ANA, "/api/reports", json={"publicationId": private["id"], "reason": "spam"}).status_code == 404
    assert len(data(c.get(ANA, "/api/reports/reasons"))) == 6


def test_feed_paginates(c):
    for i in range(5):
        publish(c, BEA, f"T{i}")
    first = data(c.get(ANA, "/api/feed?tab=para-ti&limit=2"))
    assert len(first["items"]) == 2 and first["more"] and first["next"] == 2
    last = data(c.get(ANA, "/api/feed?tab=para-ti&limit=2&offset=4"))
    assert len(last["items"]) == 1 and not last["more"]


def test_suggested_readers_explain_why_and_skip_followed_blocked_and_self(c):
    bea, caro = me(c, BEA)["id"], me(c, CARO)["id"]
    poem(c, BEA)
    me(c, CARO), me(c, DANI)
    follow(c, ANA, caro)
    names = {p["name"]: p for p in data(c.get(ANA, "/api/social/readers/suggested"))}
    assert "Bea Poeta" in names and "Publica poesía en Lectio" in names["Bea Poeta"]["reasons"]
    assert "Caro Extraña" not in names and "Ana Lectora" not in names and "Dani Lector" not in names  # no reason, no suggestion
    data(c.post(ANA, "/api/social/blocks", json={"userId": bea}))
    assert "Bea Poeta" not in {p["name"] for p in data(c.get(ANA, "/api/social/readers/suggested"))}
    # Caro is followed by Dani and Erna; Ana follows Dani, so Caro's circle reason shows up for Ana's friends-of-follows.
    follow(c, ANA, me(c, DANI)["id"])
    follow(c, ERNA, caro)
    follow(c, DANI, me(c, ERNA)["id"])
    data(c.delete(ANA, f"/api/social/follow/{caro}"))
    reasons = {p["name"]: p["reasons"] for p in data(c.get(ANA, "/api/social/readers/suggested"))}
    assert any("tu círculo" in r for r in reasons.get("Erna Lectora", []))


def test_profile_grid_lists_what_the_viewer_may_read(c):
    publish(c, BEA, "Pública", kind="poema")
    publish(c, BEA, "Solo amigos", public=False)
    w = writing(c, BEA, title="Privada", content="x")
    data(c.post(BEA, "/api/publications", json={"writingId": w["id"], "audience": "private", "clientKey": "p"}), 201)
    username = me(c, BEA)["username"]
    stranger = data(c.get(ANA, f"/api/social/people/{username}"))
    assert [p["title"] for p in stranger["posts"]] == ["Pública"] and stranger["postCount"] == 1
    befriend(c, ANA, BEA)
    assert {p["title"] for p in data(c.get(ANA, f"/api/social/people/{username}"))["posts"]} == {"Pública", "Solo amigos"}
    own = data(c.get(BEA, f"/api/social/people/{username}"))
    assert own["postCount"] == 3 and {p["audience"] for p in own["posts"]} == {"friends", "private"}  # the owner sees their private ones
    data(c.patch(BEA, "/api/social/me", json={"privacy": {"isPrivate": True}}))
    assert data(c.get(CARO, f"/api/social/people/{username}"))["posts"] == []


def test_profile_shows_chosen_poems(app, c):
    from models import db
    from social_models import SharedPoem

    ana_id, bea_id, caro_id = (me(c, t)["id"] for t in (ANA, BEA, CARO))
    with app.app_context():
        for rid, text in ((ana_id, "Verso uno\nverso dos"), (caro_id, None)):
            db.session.add(SharedPoem(sender_id=bea_id, recipient_id=rid, client_key=f"k{rid}", poem_id="gutenberg:1", title="Rima",
                                      author_name="Becquer", rights_status="public_domain", text=text))
        db.session.commit()
    username = me(c, BEA)["username"]
    own = data(c.get(BEA, f"/api/social/people/{username}"))
    assert [p["title"] for p in own["sharedPoems"]] == ["Rima"] and own["books"] == []  # one per poem, however many friends got it
    befriend(c, ANA, BEA)
    assert data(c.get(ANA, f"/api/social/people/{username}"))["sharedPoems"][0]["lines"] == ["Verso uno", "verso dos"]
    befriend(c, ERNA, BEA)
    assert data(c.get(ERNA, f"/api/social/people/{username}"))["sharedPoems"] == []  # only what was sent to them
