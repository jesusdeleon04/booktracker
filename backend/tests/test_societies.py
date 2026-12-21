"""Secret Societies: private groups by invitation, with chat, roles and votes (anthem and emblem)."""
import io
import os
import tempfile

import pytest

import config
from services import auth
from services import pareja_music as M

ANA, BEA, CARO = "tok-ana", "tok-bea", "tok-caro"
TOKENS = {
    ANA: {"uid": "aaaaaaaa-0000-0000-0000-000000000001", "email": "ana@example.com", "name": "Ana Lectora", "picture": None},
    BEA: {"uid": "bbbbbbbb-0000-0000-0000-000000000002", "email": "bea@example.com", "name": "Bea Poeta", "picture": None},
    CARO: {"uid": "cccccccc-0000-0000-0000-000000000003", "email": "caro@example.com", "name": "Caro Extraña", "picture": None},
}
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


@pytest.fixture()
def app(monkeypatch):
    from app import create_app

    monkeypatch.setattr(config, "AUTH_REQUIRED", True)
    monkeypatch.setattr(auth, "verify", lambda t: TOKENS.get(t))
    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "societies.db"))


@pytest.fixture()
def c(app):
    client = app.test_client()

    class Caller:
        def __getattr__(self, method):
            def call(token, path, **kw):
                return getattr(client, method)(path, headers={"Authorization": f"Bearer {token}"}, **kw)
            return call

    return Caller()


def data(res, status=200):
    assert res.status_code == status, (res.status_code, res.get_json())
    return res.get_json()["data"]


def found(c, tok=ANA, **kw):
    return data(c.post(tok, "/api/sociedades", json={"name": "Los Poetas Vivos", "motto": "Carpe diem", "topics": ["Muerte", "Amor", "Tiempo"], **kw}), 201)


def invite(c, sid, tok=ANA, **kw):
    return data(c.post(tok, f"/api/sociedades/{sid}/invites", json=kw), 201)["code"]


def join(c, tok, code):
    return c.post(tok, "/api/sociedades/join", json={"code": code})


def with_members(c):
    s = found(c)
    code = invite(c, s["id"], uses=5)
    data(join(c, BEA, code), 201)
    data(join(c, CARO, code), 201)
    return s["id"]


def general(c, sid, tok=ANA):
    return next(t["id"] for t in data(c.get(tok, f"/api/sociedades/{sid}"))["topics"] if t["general"])


def test_needs_accounts_and_founding(c):
    s = found(c)
    assert s["role"] == "captain" and s["name"] == "Los Poetas Vivos"
    assert [t["name"] for t in s["topics"]] == ["General", "Muerte", "Amor", "Tiempo"]
    assert [m["role"] for m in s["roster"]] == ["captain"]
    assert c.post(ANA, "/api/sociedades", json={"name": "x"}).status_code == 400
    assert data(c.get(ANA, "/api/sociedades"))["societies"][0]["name"] == "Los Poetas Vivos"


def test_private_to_members_and_invitation_flow(c):
    s = found(c)
    sid = s["id"]
    for path in ("", "/messages", "/events", "/invites"):
        assert c.get(BEA, f"/api/sociedades/{sid}{path}").status_code == 404
    code = invite(c, sid, uses=1)
    assert data(c.get(BEA, f"/api/sociedades/invite/{code}"))["name"] == "Los Poetas Vivos"
    joined = data(join(c, BEA, code), 201)
    assert joined["role"] == "member" and len(joined["roster"]) == 2
    assert join(c, CARO, code).status_code == 404  # one use only
    assert c.get(BEA, f"/api/sociedades/{sid}/invites").status_code == 403  # members cannot invite
    assert c.post(BEA, f"/api/sociedades/{sid}/invites", json={}).status_code == 403
    assert c.get(CARO, "/api/sociedades/invite/nope").status_code == 404


def test_revoked_and_expired_invites_do_not_work(c, app):
    from datetime import timedelta
    from models import db
    from societies_models import SocietyInvite

    sid = found(c)["id"]
    code = invite(c, sid)
    inv = data(c.get(ANA, f"/api/sociedades/{sid}/invites"))[0]
    assert c.delete(ANA, f"/api/sociedades/{sid}/invites/{inv['id']}").status_code == 200
    assert join(c, BEA, code).status_code == 404
    code2 = invite(c, sid)
    with app.app_context():
        row = SocietyInvite.query.filter_by(code=code2).first()
        row.expires_at = row.expires_at - timedelta(days=30)
        db.session.commit()
    assert join(c, BEA, code2).status_code == 404


def test_limits_on_members_and_societies(c, monkeypatch):
    from services import societies as X

    monkeypatch.setattr(X, "MAX_MEMBERS", 2)
    sid = found(c)["id"]
    code = invite(c, sid, uses=5)
    assert join(c, BEA, code).status_code == 201
    assert join(c, CARO, code).status_code == 409
    monkeypatch.setattr(X, "MAX_SOCIETIES_PER_PERSON", 1)
    assert c.post(ANA, "/api/sociedades", json={"name": "Otra más"}).status_code == 409


def test_roles_guardians_and_expulsion(c):
    sid = with_members(c)
    roster = data(c.get(ANA, f"/api/sociedades/{sid}"))["roster"]
    bea = next(m for m in roster if m["name"] == "Bea Poeta")["userId"]
    caro = next(m for m in roster if m["name"] == "Caro Extraña")["userId"]
    assert c.patch(BEA, f"/api/sociedades/{sid}/members/{caro}", json={"role": "guardian"}).status_code == 403
    data(c.patch(ANA, f"/api/sociedades/{sid}/members/{bea}", json={"role": "guardian"}))
    # a guardian invites and expels members, but not the captain
    assert c.post(BEA, f"/api/sociedades/{sid}/invites", json={}).status_code == 201
    ana = next(m for m in roster if m["role"] == "captain")["userId"]
    assert c.delete(BEA, f"/api/sociedades/{sid}/members/{ana}").status_code == 403
    assert c.delete(BEA, f"/api/sociedades/{sid}/members/{caro}").status_code == 200
    assert c.get(CARO, f"/api/sociedades/{sid}").status_code == 404
    # captain hands over the captaincy
    data(c.patch(ANA, f"/api/sociedades/{sid}/members/{bea}", json={"role": "captain"}))
    assert data(c.get(ANA, f"/api/sociedades/{sid}"))["role"] == "guardian"


def test_leaving_passes_the_captaincy_and_the_last_one_closes_the_door(c):
    sid = found(c)["id"]
    data(join(c, BEA, invite(c, sid)), 201)
    data(c.post(ANA, f"/api/sociedades/{sid}/leave"))
    assert data(c.get(BEA, f"/api/sociedades/{sid}"))["role"] == "captain"
    data(c.post(BEA, f"/api/sociedades/{sid}/leave"))
    assert c.get(BEA, f"/api/sociedades/{sid}").status_code == 404


def test_dissolving_needs_the_exact_name(c):
    sid = found(c)["id"]
    assert c.post(ANA, f"/api/sociedades/{sid}/dissolve", json={"confirm": "no"}).status_code == 400
    data(c.post(ANA, f"/api/sociedades/{sid}/dissolve", json={"confirm": "Los Poetas Vivos"}))
    assert c.get(ANA, f"/api/sociedades/{sid}").status_code == 404


def test_chat_messages_replies_seals_pins_and_deletion(c):
    sid = with_members(c)
    gid = general(c, sid)
    first = data(c.post(ANA, f"/api/sociedades/{sid}/messages", json={"topicId": gid, "body": "Hola, poetas", "clientKey": "k1"}), 201)
    again = data(c.post(ANA, f"/api/sociedades/{sid}/messages", json={"topicId": gid, "body": "Hola, poetas", "clientKey": "k1"}))
    assert again["id"] == first["id"]  # a retried send does not duplicate
    poem = data(c.post(BEA, f"/api/sociedades/{sid}/messages", json={"topicId": gid, "kind": "poem", "body": "verso uno\nverso dos",
                                                                    "meta": {"title": "Rima", "author": "Bécquer"}, "replyTo": first["id"]}), 201)
    assert poem["kind"] == "poem" and poem["meta"]["author"] == "Bécquer" and poem["replyTo"] == first["id"]
    assert c.post(BEA, f"/api/sociedades/{sid}/messages", json={"topicId": gid, "body": "   "}).status_code == 400
    # seals: toggle
    m = data(c.post(CARO, f"/api/sociedades/{sid}/messages/{poem['id']}/seals", json={"seal": "candle"}))
    assert m["seals"] == {"candle": 1} and m["mySeals"] == ["candle"]
    assert c.post(CARO, f"/api/sociedades/{sid}/messages/{poem['id']}/seals", json={"seal": "like"}).status_code == 400
    m = data(c.post(CARO, f"/api/sociedades/{sid}/messages/{poem['id']}/seals", json={"seal": "candle"}))
    assert m["seals"] == {}
    # the mesa de lecturas lists only readings
    readings = data(c.get(CARO, f"/api/sociedades/{sid}/messages?kind=reading"))["messages"]
    assert [r["id"] for r in readings] == [poem["id"]]
    # polling: only what is newer
    newer = data(c.get(ANA, f"/api/sociedades/{sid}/messages?after={first['id']}"))["messages"]
    assert [x["id"] for x in newer if x["kind"] != "system"] == [poem["id"]]
    # pin: guardians only
    assert c.post(BEA, f"/api/sociedades/{sid}/messages/{first['id']}/pin", json={}).status_code == 403
    data(c.post(ANA, f"/api/sociedades/{sid}/messages/{first['id']}/pin", json={}))
    assert data(c.get(BEA, f"/api/sociedades/{sid}/messages?topic={gid}"))["pinned"]["id"] == first["id"]
    # delete: own message, or a guardian's hand; never somebody else's as a plain member
    assert c.delete(CARO, f"/api/sociedades/{sid}/messages/{poem['id']}").status_code == 403
    data(c.delete(BEA, f"/api/sociedades/{sid}/messages/{poem['id']}"))
    gone = [x for x in data(c.get(ANA, f"/api/sociedades/{sid}/messages"))["messages"] if x["id"] == poem["id"]][0]
    assert gone["deleted"] and "body" not in gone


def test_a_message_cannot_go_to_another_societys_topic(c):
    one, two = found(c)["id"], data(c.post(BEA, "/api/sociedades", json={"name": "Otra sociedad", "topics": ["Muerte", "Amor", "Tiempo"]}), 201)["id"]
    foreign = general(c, two, BEA)
    assert c.post(ANA, f"/api/sociedades/{one}/messages", json={"topicId": foreign, "body": "hola"}).status_code == 400
    assert c.post(ANA, f"/api/sociedades/{two}/messages", json={"topicId": foreign, "body": "hola"}).status_code == 404


def test_unread_counts_go_down_when_you_read(c):
    sid = with_members(c)
    gid = general(c, sid)
    data(c.post(ANA, f"/api/sociedades/{sid}/messages", json={"topicId": gid, "body": "uno"}), 201)
    assert data(c.get(BEA, "/api/sociedades"))["societies"][0]["unread"] >= 1
    data(c.get(BEA, f"/api/sociedades/{sid}/messages?topic={gid}"))
    assert data(c.get(BEA, "/api/sociedades"))["societies"][0]["unread"] == 0


def test_topics_are_managed_by_guardians(c):
    sid = with_members(c)
    assert c.post(BEA, f"/api/sociedades/{sid}/topics", json={"name": "Pecado"}).status_code == 403
    t = data(c.post(ANA, f"/api/sociedades/{sid}/topics", json={"name": "Pecado"}), 201)
    assert c.delete(ANA, f"/api/sociedades/{sid}/topics/{general(c, sid)}").status_code == 400
    data(c.delete(ANA, f"/api/sociedades/{sid}/topics/{t['id']}"))


def song(n):
    return {"provider": "itunes", "id": str(n), "title": f"Canción {n}", "artist": "Artista", "album": "", "artworkUrl": None, "previewUrl": None, "storeUrl": None}


def test_anthem_vote_secret_counts_and_winner(c, monkeypatch):
    monkeypatch.setattr(M.provider, "lookup", lambda i: song(i))
    sid = with_members(c)
    assert c.post(BEA, f"/api/sociedades/{sid}/ballots/anthem", json={}).status_code == 403
    data(c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem", json={"days": 2}), 201)
    assert c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem", json={}).status_code == 409
    for tok, n in ((BEA, 1), (CARO, 2)):
        data(c.post(tok, f"/api/sociedades/{sid}/ballots/anthem/proposals", json={"trackId": str(n)}), 201)
    assert c.post(CARO, f"/api/sociedades/{sid}/ballots/anthem/proposals", json={"trackId": "1"}).status_code == 409
    props = data(c.get(ANA, f"/api/sociedades/{sid}/ballots/anthem"))["ballot"]["proposals"]
    first, second = props[0]["id"], props[1]["id"]
    data(c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem/vote", json={"proposalId": second}))
    data(c.post(BEA, f"/api/sociedades/{sid}/ballots/anthem/vote", json={"proposalId": first}))
    data(c.post(CARO, f"/api/sociedades/{sid}/ballots/anthem/vote", json={"proposalId": second}))
    data(c.post(BEA, f"/api/sociedades/{sid}/ballots/anthem/vote", json={"proposalId": second}))  # changed her mind
    ballot = data(c.get(BEA, f"/api/sociedades/{sid}/ballots/anthem"))["ballot"]
    assert ballot["totalVotes"] == 3 and [p["votes"] for p in ballot["proposals"]] == [0, 3]
    assert [p["mine"] for p in ballot["proposals"]] == [False, True]  # only my own vote is shown
    assert "voters" not in str(ballot)
    done = data(c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem/close"))
    assert done["status"] == "closed"
    assert data(c.get(ANA, f"/api/sociedades/{sid}"))["anthem"]["title"] == "Canción 2"
    assert any("himno" in e["text"] for e in data(c.get(BEA, f"/api/sociedades/{sid}/events")))
    assert c.post(BEA, f"/api/sociedades/{sid}/ballots/anthem/vote", json={"proposalId": first}).status_code == 409


def test_a_tie_waits_for_the_captain(c, monkeypatch):
    monkeypatch.setattr(M.provider, "lookup", lambda i: song(i))
    sid = found(c)["id"]
    data(join(c, BEA, invite(c, sid)), 201)
    data(c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem", json={}), 201)
    for n in (1, 2):
        data(c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem/proposals", json={"trackId": str(n)}), 201)
    p = data(c.get(ANA, f"/api/sociedades/{sid}/ballots/anthem"))["ballot"]["proposals"]
    data(c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem/vote", json={"proposalId": p[0]["id"]}))
    data(c.post(BEA, f"/api/sociedades/{sid}/ballots/anthem/vote", json={"proposalId": p[1]["id"]}))
    assert data(c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem/close"))["status"] == "tied"
    assert c.post(BEA, f"/api/sociedades/{sid}/ballots/anthem/resolve", json={"proposalId": p[1]["id"]}).status_code == 403
    assert data(c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem/resolve", json={"proposalId": p[1]["id"]}))["status"] == "closed"
    assert data(c.get(ANA, f"/api/sociedades/{sid}"))["anthem"]["title"] == "Canción 2"


def test_a_ballot_past_its_time_closes_by_itself(c, app, monkeypatch):
    from datetime import timedelta
    from models import db
    from societies_models import SocietyBallot

    monkeypatch.setattr(M.provider, "lookup", lambda i: song(i))
    sid = found(c)["id"]
    data(c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem", json={}), 201)
    data(c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem/proposals", json={"trackId": "7"}), 201)
    pid = data(c.get(ANA, f"/api/sociedades/{sid}/ballots/anthem"))["ballot"]["proposals"][0]["id"]
    data(c.post(ANA, f"/api/sociedades/{sid}/ballots/anthem/vote", json={"proposalId": pid}))
    with app.app_context():
        b = SocietyBallot.query.first()
        b.closes_at = b.closes_at - timedelta(days=10)
        db.session.commit()
    assert data(c.get(ANA, f"/api/sociedades/{sid}"))["anthem"]["title"] == "Canción 7"


def test_emblem_vote_serves_the_image_only_to_members(c):
    sid = with_members(c)
    data(c.post(ANA, f"/api/sociedades/{sid}/ballots/emblem", json={}), 201)
    bad = c.post(BEA, f"/api/sociedades/{sid}/ballots/emblem/proposals", data={"file": (io.BytesIO(b"not an image at all"), "x.png")}, content_type="multipart/form-data")
    assert bad.status_code == 415
    ok_ = data(c.post(BEA, f"/api/sociedades/{sid}/ballots/emblem/proposals", data={"file": (io.BytesIO(PNG), "e.png"), "caption": "Un búho"}, content_type="multipart/form-data"), 201)
    prop = ok_["proposals"][0]
    assert c.get(BEA, prop["image"]).data == PNG
    outsider = c.get("tok-nobody", prop["image"])
    assert outsider.status_code in (401, 403, 404)
    data(c.post(BEA, f"/api/sociedades/{sid}/ballots/emblem/vote", json={"proposalId": prop["id"]}))
    data(c.post(ANA, f"/api/sociedades/{sid}/ballots/emblem/close"))
    s = data(c.get(CARO, f"/api/sociedades/{sid}"))
    assert s["emblem"] and c.get(CARO, s["emblem"]).data == PNG


def test_aliases_hide_names_from_members_but_not_from_the_captain(c):
    sid = found(c)["id"]
    data(c.post(BEA, "/api/sociedades/join", json={"code": invite(c, sid), "alias": "Capitán Nemo"}), 201)
    seen_by_bea = data(c.get(BEA, f"/api/sociedades/{sid}"))["roster"]
    assert "Capitán Nemo" in [m["name"] for m in seen_by_bea]
    seen_by_ana = [m for m in data(c.get(ANA, f"/api/sociedades/{sid}"))["roster"] if m["alias"]]
    assert seen_by_ana[0]["realName"] == "Bea Poeta"
    assert all(m["realName"] is None for m in seen_by_bea)


def test_founding_asks_for_three_to_six_topics(c):
    for topics in ([], ["Muerte", "Amor"], ["Muerte", "muerte", "Amor"], list("abcdefg")):
        assert c.post(ANA, "/api/sociedades", json={"name": "Otra", "topics": topics}).status_code == 400


def test_members_propose_topics_and_guardians_decide(c):
    sid = with_members(c)
    url = f"/api/sociedades/{sid}/topic-proposals"
    wish = data(c.post(BEA, url, json={"name": "Exilio"}), 201)
    assert c.post(CARO, url, json={"name": "exilio"}).status_code == 409
    assert c.post(BEA, f"{url}/{wish['id']}/approve").status_code == 403
    assert c.delete(CARO, f"{url}/{wish['id']}").status_code == 403
    assert data(c.get(CARO, f"/api/sociedades/{sid}"))["topicProposals"] == []
    assert data(c.get(ANA, f"/api/sociedades/{sid}"))["topicProposals"][0]["name"] == "Exilio"
    data(c.post(ANA, f"{url}/{wish['id']}/approve"))
    s = data(c.get(BEA, f"/api/sociedades/{sid}"))
    assert "Exilio" in [t["name"] for t in s["topics"]] and s["topicProposals"] == []


def test_the_day_verse_is_pinned_by_a_guardian_exactly_as_typed(c):
    sid = with_members(c)
    url = f"/api/sociedades/{sid}/verse"
    typed = "Verde que te quiero verde.\n    Verde viento."
    assert c.put(BEA, url, json={"body": typed}).status_code == 403
    data(c.put(ANA, url, json={"body": typed, "author": "Lorca"}))
    assert data(c.get(BEA, f"/api/sociedades/{sid}"))["dayVerse"] == {"body": typed, "author": "Lorca"}
    data(c.put(ANA, url, json={"body": ""}))
    assert data(c.get(BEA, f"/api/sociedades/{sid}"))["dayVerse"] is None
