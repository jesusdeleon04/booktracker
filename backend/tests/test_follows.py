"""Tertulia pública, fase 1: seguir (personas y poetas clásicos), perfil privado y poesía de lectores."""
import os
import tempfile

import pytest

import config
from services import auth
from tests.test_social import ANA, BEA, CARO, TOKENS, befriend, data, me, writing  # noqa: F401


@pytest.fixture()
def app(monkeypatch):
    from app import create_app

    monkeypatch.setattr(config, "AUTH_REQUIRED", True)
    monkeypatch.setattr(auth, "verify", lambda t: TOKENS.get(t))
    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "follows.db"))


@pytest.fixture()
def c(app):
    client = app.test_client()

    class Caller:
        def __getattr__(self, method):
            def call(token, path, **kw):
                return getattr(client, method)(path, headers={"Authorization": f"Bearer {token}"}, **kw)
            return call

    return Caller()


def follow(c, who, target_id, status=201):
    return data(c.post(who, "/api/social/follow", json={"userId": target_id}), status)


def poem(c, tok, title="Ante el mar", public=True, audience="friends", key="k1"):
    w = writing(c, tok, title=title, content="Sal en la boca,\nluz en la orilla.")
    return data(c.post(tok, "/api/publications", json={
        "writingId": w["id"], "audience": audience, "clientKey": key, "kind": "poema", "public": public}), 201)


# ── following people ──────────────────────────────────────────────────────


def test_following_an_open_profile_is_direct_and_one_way(c):
    bea = me(c, BEA)["id"]
    assert follow(c, ANA, bea)["state"] == "active"
    assert follow(c, ANA, bea, 200)["state"] == "active"  # idempotent
    person = data(c.get(ANA, f"/api/social/people/{me(c, BEA)['username']}"))
    assert person["following"] == "active" and person["followers"] == 1 and person["relationship"] == "none"
    assert data(c.get(BEA, "/api/social/followers"))["items"][0]["name"] == "Ana Lectora"
    assert data(c.get(ANA, "/api/social/following"))["items"][0]["name"] == "Bea Poeta"
    assert data(c.get(BEA, "/api/social/following"))["items"] == []  # not reciprocal
    kinds = [n["kind"] for n in data(c.get(BEA, "/api/social/notifications"))["items"]]
    assert kinds == ["follow"]
    data(c.delete(ANA, f"/api/social/follow/{bea}"))
    assert data(c.get(BEA, "/api/social/followers"))["items"] == []


def test_cannot_follow_yourself_or_a_stranger_id(c):
    ana = me(c, ANA)["id"]
    assert c.post(ANA, "/api/social/follow", json={"userId": ana}).status_code == 404
    assert c.post(ANA, "/api/social/follow", json={"userId": 99999}).status_code == 404


def test_private_profile_needs_approval(c):
    bea = me(c, BEA)
    data(c.patch(BEA, "/api/social/me", json={"privacy": {"isPrivate": True}}))
    assert follow(c, ANA, bea["id"])["state"] == "pending"
    assert data(c.get(ANA, f"/api/social/people/{bea['username']}"))["following"] == "pending"
    assert data(c.get(BEA, "/api/social/followers"))["items"] == []  # pending ones are not followers yet
    assert data(c.get(BEA, "/api/social/summary"))["followRequests"] == 1
    req = data(c.get(BEA, "/api/social/follow-requests"))[0]
    assert req["person"]["name"] == "Ana Lectora"
    assert c.post(CARO, f"/api/social/follow-requests/{req['id']}/accept").status_code == 404  # not theirs
    data(c.post(BEA, f"/api/social/follow-requests/{req['id']}/accept"))
    assert data(c.get(BEA, "/api/social/followers"))["items"][0]["name"] == "Ana Lectora"
    assert data(c.get(ANA, "/api/social/notifications"))["items"][0]["kind"] == "follow_accept"


def test_declining_leaves_no_trace_and_opening_the_profile_accepts_the_waiting(c):
    bea = me(c, BEA)["id"]
    data(c.patch(BEA, "/api/social/me", json={"privacy": {"isPrivate": True}}))
    follow(c, ANA, bea)
    req = data(c.get(BEA, "/api/social/follow-requests"))[0]
    data(c.post(BEA, f"/api/social/follow-requests/{req['id']}/decline"))
    assert data(c.get(ANA, f"/api/social/people/{me(c, BEA)['username']}"))["following"] == "none"
    follow(c, ANA, bea)
    follow(c, CARO, bea)
    data(c.patch(BEA, "/api/social/me", json={"privacy": {"isPrivate": False}}))
    assert len(data(c.get(BEA, "/api/social/followers"))["items"]) == 2


def test_friends_follow_a_private_profile_without_waiting(c):
    bea = befriend(c, ANA, BEA)
    data(c.patch(BEA, "/api/social/me", json={"privacy": {"isPrivate": True}}))
    assert follow(c, ANA, bea)["state"] == "active"


def test_blocking_ends_following_both_ways_and_forbids_it(c):
    ana, bea = me(c, ANA)["id"], me(c, BEA)["id"]
    follow(c, ANA, bea)
    follow(c, BEA, ana)
    data(c.post(BEA, "/api/social/blocks", json={"userId": ana}))
    assert data(c.get(ANA, "/api/social/following"))["items"] == []
    assert data(c.get(BEA, "/api/social/following"))["items"] == []
    assert c.post(ANA, "/api/social/follow", json={"userId": bea}).status_code == 404


# ── classic poets ─────────────────────────────────────────────────────────


def test_following_classic_poets(c):
    data(c.post(ANA, "/api/social/poet-follows", json={"qid": "q1234"}), 201)
    data(c.post(ANA, "/api/social/poet-follows", json={"qid": "Q1234"}), 201)  # no duplicates
    assert data(c.get(ANA, "/api/social/poet-follows")) == ["Q1234"]
    assert data(c.get(BEA, "/api/social/poet-follows")) == []
    assert c.post(ANA, "/api/social/poet-follows", json={"qid": "<script>"}).status_code == 400
    data(c.delete(ANA, "/api/social/poet-follows/Q1234"))
    assert data(c.get(ANA, "/api/social/poet-follows")) == []


# ── poems beside the classics ─────────────────────────────────────────────


def test_a_public_poem_makes_the_reader_a_poet_visible_to_strangers(c):
    pub = poem(c, BEA)
    assert pub["kind"] == "poema" and pub["public"] is True
    poets = data(c.get(ANA, "/api/social/poets"))
    assert [(p["kind"], p["name"], p["poemCount"], p["followers"]) for p in poets] == [("user", "Bea Poeta", 1, 0)]
    # Ana is not Bea's friend, yet she can read the poem and sees it on Bea's card.
    assert data(c.get(ANA, f"/api/publications/{pub['id']}"))["content"].startswith("Sal en la boca")
    person = data(c.get(ANA, f"/api/social/people/{me(c, BEA)['username']}"))
    assert person["isPoet"] and [p["title"] for p in person["poems"]] == ["Ante el mar"]
    assert person["writings"] if "writings" in person else True
    # A friends-only writing of Bea stays hidden from Ana.
    w = writing(c, BEA, title="Íntimo", content="Solo para amigos")
    data(c.post(BEA, "/api/publications", json={"writingId": w["id"], "audience": "friends", "clientKey": "k2"}), 201)
    titles = [p["title"] for p in data(c.get(ANA, f"/api/social/people/{me(c, BEA)['username']}"))["poems"]]
    assert titles == ["Ante el mar"]
    assert c.get(ANA, "/api/publications/2").status_code == 404


def test_a_non_public_poem_is_not_in_the_selection(c):
    pub = poem(c, BEA, public=False)
    assert data(c.get(ANA, "/api/social/poets")) == []
    assert c.get(ANA, f"/api/publications/{pub['id']}").status_code == 404


def test_any_format_can_be_public_but_not_when_private_or_unknown(c):
    w = writing(c, BEA)
    bad = c.post(BEA, "/api/publications", json={"writingId": w["id"], "audience": "private", "clientKey": "b", "kind": "poema", "public": True})
    assert bad.status_code == 400
    bad = c.post(BEA, "/api/publications", json={"writingId": w["id"], "audience": "friends", "clientKey": "c", "kind": "novela"})
    assert bad.status_code == 400
    ok = data(c.post(BEA, "/api/publications", json={"writingId": w["id"], "audience": "friends", "clientKey": "a", "kind": "resena", "public": True}), 201)
    assert ok["kind"] == "resena" and ok["public"] is True
    assert data(c.get(ANA, "/api/social/poets")) == []  # only poems list a reader among the poets


def test_withdrawing_removes_the_poem_from_the_selection(c):
    pub = poem(c, BEA)
    data(c.patch(BEA, f"/api/publications/{pub['id']}", json={"audience": "private"}))
    assert data(c.get(ANA, "/api/social/poets")) == []
    assert c.get(ANA, f"/api/publications/{pub['id']}").status_code == 404


def test_private_profile_poems_are_for_approved_followers_only(c):
    pub = poem(c, BEA)
    bea = me(c, BEA)
    data(c.patch(BEA, "/api/social/me", json={"privacy": {"isPrivate": True}}))
    assert data(c.get(CARO, "/api/social/poets")) == []
    assert c.get(CARO, f"/api/publications/{pub['id']}").status_code == 404
    follow(c, ANA, bea["id"])  # pending
    assert c.get(ANA, f"/api/publications/{pub['id']}").status_code == 404
    req = data(c.get(BEA, "/api/social/follow-requests"))[0]
    data(c.post(BEA, f"/api/social/follow-requests/{req['id']}/accept"))
    assert data(c.get(ANA, f"/api/publications/{pub['id']}"))["title"] == "Ante el mar"
    assert [p["name"] for p in data(c.get(ANA, "/api/social/poets"))] == ["Bea Poeta"]


def test_blocked_people_do_not_see_each_others_poems(c):
    pub = poem(c, BEA)
    data(c.post(BEA, "/api/social/blocks", json={"userId": me(c, ANA)["id"]}))
    assert c.get(ANA, f"/api/publications/{pub['id']}").status_code == 404
    assert data(c.get(ANA, "/api/social/poets")) == []


def test_strangers_react_but_do_not_open_a_thread(c):
    pub = poem(c, BEA)
    data(c.post(ANA, f"/api/publications/{pub['id']}/react", json={"reaction": "conmovido"}))
    assert c.post(ANA, f"/api/publications/{pub['id']}/comments", json={"body": "hola"}).status_code == 403
    befriend(c, ANA, BEA)
    data(c.post(ANA, f"/api/publications/{pub['id']}/comments", json={"body": "hola"}), 201)


def test_classic_poet_cards_carry_their_kind(monkeypatch):
    from services.poetry import catalog, curated

    monkeypatch.setattr(catalog, "_people", lambda qids, errors=None: {})  # no network
    key = next(iter(curated.POETS))
    assert catalog.poets([key])[0]["kind"] == "classic"
