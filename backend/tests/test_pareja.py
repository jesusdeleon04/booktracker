"""Nuestro Libro: the couples' universe inside the Tertulia.

Same simulated accounts as test_social.py (tokens validated by a stub) on a throwaway SQLite.
"""
import io
import json
import zipfile
import os
import tempfile

import pytest

import config
from services import auth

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
    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "pareja.db"))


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


def uid(c, tok):
    return data(c.get(tok, "/api/social/me"))["id"]


def befriend(c, a, b):
    bid = uid(c, b)
    data(c.post(a, "/api/social/requests", json={"userId": bid}), 201)
    req = data(c.get(b, "/api/social/requests"))["received"][0]
    data(c.post(b, f"/api/social/requests/{req['id']}/accept"))
    return bid


def couple(c, a=ANA, b=BEA):
    befriend(c, a, b)
    data(c.post(a, "/api/pareja/invite", json={"userId": uid(c, b)}), 201)
    return data(c.post(b, "/api/pareja/invite/accept"))


def draft(c, tok, **kw):
    body = {"subject": "Para ti", "content": "Escribo esto a mano, para ti.\n\nHasta mañana.", "stationery": "sepia", "seal": "oro",
            "dedication": "a quien me lee", **kw}
    return data(c.post(tok, "/api/pareja/letters", json=body), 201)


def test_local_mode_has_no_universe(monkeypatch):
    from app import create_app

    monkeypatch.setattr(config, "AUTH_REQUIRED", False)
    app = create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "local.db"))
    assert app.test_client().get("/api/pareja/state").status_code == 403


def test_invitation_only_between_accepted_friends(c):
    assert data(c.get(ANA, "/api/pareja/state"))["status"] == "none"
    bid = uid(c, BEA)
    assert c.post(ANA, "/api/pareja/invite", json={"userId": bid}).status_code == 403  # not friends yet
    befriend(c, ANA, BEA)
    assert [p["id"] for p in data(c.get(ANA, "/api/pareja/candidates"))] == [bid]
    st = data(c.post(ANA, "/api/pareja/invite", json={"userId": bid}), 201)
    assert st["status"] == "pending_out" and st["couple"]["partner"]["id"] == bid
    assert data(c.get(BEA, "/api/pareja/state"))["status"] == "pending_in"
    kinds = [n["kind"] for n in data(c.get(BEA, "/api/social/notifications"))["items"]]
    assert "couple_invite" in kinds
    assert c.post(CARO, "/api/pareja/invite/accept").status_code == 404  # nobody else can accept it
    assert c.post(ANA, "/api/pareja/invite/accept").status_code == 404  # nor the one who sent it
    st = data(c.post(BEA, "/api/pareja/invite/accept"))
    assert st["status"] == "active" and st["summary"]["letters"] == 0
    assert "couple_invite" not in [n["kind"] for n in data(c.get(BEA, "/api/social/notifications"))["items"]]
    assert "couple_accept" in [n["kind"] for n in data(c.get(ANA, "/api/social/notifications"))["items"]]
    assert data(c.get(ANA, "/api/pareja/state"))["status"] == "active"


def test_decline_cancel_and_one_universe_each(c):
    befriend(c, ANA, BEA)
    befriend(c, ANA, CARO)
    bid, cid = uid(c, BEA), uid(c, CARO)
    data(c.post(ANA, "/api/pareja/invite", json={"userId": bid}), 201)
    assert c.post(ANA, "/api/pareja/invite", json={"userId": cid}).status_code == 409  # one at a time
    assert data(c.delete(ANA, "/api/pareja/invite"))["status"] == "none"  # cancelled: gone
    assert data(c.get(BEA, "/api/pareja/state"))["status"] == "none"
    data(c.post(ANA, "/api/pareja/invite", json={"userId": bid}), 201)
    assert data(c.post(BEA, "/api/pareja/invite/decline"))["status"] == "none"
    data(c.post(ANA, "/api/pareja/invite", json={"userId": bid}), 201)  # may ask again
    data(c.post(BEA, "/api/pareja/invite/accept"))
    befriend(c, CARO, BEA)
    assert c.post(CARO, "/api/pareja/invite", json={"userId": bid}).status_code == 409  # Bea already has one
    assert bid not in [p["id"] for p in data(c.get(CARO, "/api/pareja/candidates"))]  # Bea is taken


def test_no_universe_no_writing(c):
    assert c.get(ANA, "/api/pareja/book").status_code == 404
    assert c.post(ANA, "/api/pareja/letters", json={"content": "hola"}).status_code == 404


def test_letter_lifecycle(c):
    couple(c)
    d = draft(c, ANA)
    assert d["status"] == "draft" and d["content"].startswith("Escribo")
    assert data(c.get(BEA, "/api/pareja/letters")) == []  # a draft is private to its author
    assert c.get(BEA, f"/api/pareja/letters/{d['id']}").status_code == 404
    assert data(c.post(ANA, "/api/pareja/letters", json={"clientKey": "k1", "content": "uno"}), 201)["id"] == \
        data(c.post(ANA, "/api/pareja/letters", json={"clientKey": "k1", "content": "dos"}))["id"]
    edited = data(c.patch(ANA, f"/api/pareja/letters/{d['id']}", json={"content": "Más claro.", "seal": "azul"}))
    assert edited["content"] == "Más claro." and edited["seal"] == "azul"
    assert c.patch(BEA, f"/api/pareja/letters/{d['id']}", json={"content": "x"}).status_code == 404
    sent = data(c.post(ANA, f"/api/pareja/letters/{d['id']}/send"))
    assert sent["status"] == "sent" and sent["sentAt"]
    assert data(c.post(ANA, f"/api/pareja/letters/{d['id']}/send"))["sentAt"] == sent["sentAt"]  # twice: one letter
    assert c.patch(ANA, f"/api/pareja/letters/{d['id']}", json={"content": "cambio"}).status_code == 409  # frozen
    assert c.delete(ANA, f"/api/pareja/letters/{d['id']}").status_code == 409
    inbox = data(c.get(BEA, "/api/pareja/letters?box=received"))
    assert [l["id"] for l in inbox] == [d["id"]] and inbox[0]["read"] is False and "content" not in inbox[0]
    assert data(c.get(BEA, "/api/social/notifications"))["items"][0]["kind"] == "couple_letter"
    assert data(c.get(BEA, "/api/pareja/state"))["summary"]["unreadLetters"] == 1
    read = data(c.get(BEA, f"/api/pareja/letters/{d['id']}"))
    assert read["firstOpen"] is True and data(c.get(BEA, f"/api/pareja/letters/{d['id']}"))["firstOpen"] is False
    assert read["content"] == "Más claro." and read["stationery"] == "sepia" and read["dedication"] == "a quien me lee"
    assert data(c.get(BEA, "/api/pareja/state"))["summary"]["unreadLetters"] == 0
    assert data(c.get(ANA, f"/api/pareja/letters/{d['id']}"))["readAt"]  # the author sees it was opened
    assert c.get(CARO, f"/api/pareja/letters/{d['id']}").status_code == 404  # a stranger gets "not found"
    assert c.post(ANA, "/api/pareja/letters", json={"content": "  "}).status_code == 201  # an empty draft is allowed...
    blank = [l for l in data(c.get(ANA, "/api/pareja/letters?box=drafts"))][0]
    assert c.post(ANA, f"/api/pareja/letters/{blank['id']}/send").status_code == 400  # ...but never sent
    data(c.post(BEA, f"/api/pareja/letters/{d['id']}/hide"))
    assert data(c.get(BEA, "/api/pareja/letters?box=received")) == []
    assert [l["id"] for l in data(c.get(ANA, "/api/pareja/letters?box=sent"))] == [d["id"]]  # hiding is only mine


def test_book_is_chronological_and_made_of_objects(c):
    couple(c)
    d = draft(c, ANA)
    data(c.post(ANA, f"/api/pareja/letters/{d['id']}/send"))
    ch = data(c.post(BEA, "/api/pareja/chapters", json={"title": "El primer invierno"}), 201)
    mem = data(c.post(BEA, "/api/pareja/objects", json={"kind": "memory", "title": "La lluvia", "body": "Nos mojamos.",
                                                         "happenedOn": "2020-02-14", "chapterId": ch["id"]}), 201)
    data(c.post(ANA, "/api/pareja/objects", json={"kind": "quote", "body": "Quien ama, espera.", "source": "Nosotros"}), 201)
    song = data(c.post(ANA, "/api/pareja/objects", json={"kind": "song", "title": "Nuestra", "source": "Alguien",
                                                          "url": "https://example.com/c"}), 201)
    assert c.post(ANA, "/api/pareja/objects", json={"kind": "song", "title": "x", "url": "javascript:alert(1)"}).status_code == 400
    assert c.post(ANA, "/api/pareja/objects", json={"kind": "video", "url": "https://example.com/v"}).status_code == 400  # no title
    assert c.post(ANA, "/api/pareja/objects", json={"kind": "memory", "chapterId": 9999, "body": "x"}).status_code == 400
    b = data(c.get(ANA, "/api/pareja/book"))
    assert b["chapters"][0]["title"] == "El primer invierno"
    assert b["entries"][0]["object"]["id"] == mem["id"]  # 2020 comes before today's letter
    assert {e["type"] for e in b["entries"]} == {"letter", "object"} and len(b["entries"]) == 4
    assert data(c.get(BEA, "/api/pareja/book"))["entries"][0]["object"]["mine"] is True
    assert c.get(CARO, "/api/pareja/book").status_code == 404
    assert c.delete(BEA, f"/api/pareja/objects/{song['id']}").status_code == 404  # only its author takes it back
    data(c.delete(ANA, f"/api/pareja/objects/{song['id']}"))
    assert len(data(c.get(BEA, "/api/pareja/book"))["entries"]) == 3


def test_photos_are_kept_in_the_book_and_private(c, monkeypatch):
    couple(c)
    up = data(c.post(ANA, "/api/pareja/media", data={"file": (io.BytesIO(PNG), "a.png"), "width": "800", "height": "600"},
                     content_type="multipart/form-data"), 201)
    assert c.get(BEA, up["url"]).status_code == 404  # not on a piece yet: only its uploader sees it
    assert c.get(ANA, up["url"]).status_code == 200
    obj = data(c.post(ANA, "/api/pareja/objects", json={"kind": "photo", "mediaId": up["id"], "body": "Aquel día"}), 201)
    assert obj["photoUrl"] == up["url"]
    r = c.get(BEA, up["url"])
    assert r.status_code == 200 and r.mimetype == "image/png" and "private" in r.headers["Cache-Control"]
    assert c.get(CARO, up["url"]).status_code == 404
    big = io.BytesIO(PNG + b"\x00" * (601 * 1024))
    assert c.post(ANA, "/api/pareja/media", data={"file": (big, "b.png")}, content_type="multipart/form-data").status_code == 413
    assert c.post(ANA, "/api/pareja/media", data={"file": (io.BytesIO(b"hola mundo!!!!!"), "t.txt")},
                  content_type="multipart/form-data").status_code == 415
    data(c.delete(ANA, f"/api/pareja/objects/{obj['id']}"))
    assert c.get(BEA, up["url"]).status_code == 404  # taken back: gone for the other person


def test_dates_laboratory(c):
    couple(c)
    assert data(c.get(ANA, "/api/pareja/plans")) == []  # starts empty: no suggestions
    p = data(c.post(ANA, "/api/pareja/plans", json={"title": "Cine en la azotea", "place": "Casa", "plannedFor": "2027-01-10"}), 201)
    assert p["status"] == "idea"
    assert c.patch(BEA, f"/api/pareja/plans/{p['id']}", json={"action": "accept"}).status_code == 409  # not proposed yet
    assert data(c.patch(ANA, f"/api/pareja/plans/{p['id']}", json={"action": "propose"}))["status"] == "proposed"
    assert c.patch(ANA, f"/api/pareja/plans/{p['id']}", json={"action": "accept"}).status_code == 409  # not for its author
    assert data(c.get(BEA, "/api/social/notifications"))  # no crash on mixed kinds
    assert data(c.patch(BEA, f"/api/pareja/plans/{p['id']}", json={"action": "accept"}))["status"] == "planned"
    done = data(c.patch(BEA, f"/api/pareja/plans/{p['id']}", json={"action": "done", "memory": "Vimos una peli vieja."}))
    assert done["status"] == "done" and done["memory"] == "Vimos una peli vieja."
    entries = data(c.get(ANA, "/api/pareja/book"))["entries"]
    assert entries[0]["type"] == "plan" and entries[0]["plan"]["memory"] == "Vimos una peli vieja."
    assert c.delete(BEA, f"/api/pareja/plans/{p['id']}").status_code == 404  # Ana's idea: only Ana withdraws it


def test_closing_makes_the_book_read_only_and_each_one_withdraws_their_own(c):
    couple(c)
    a, b = draft(c, ANA, subject="De Ana"), draft(c, BEA, subject="De Bea", content="Respuesta")
    data(c.post(ANA, f"/api/pareja/letters/{a['id']}/send"))
    data(c.post(BEA, f"/api/pareja/letters/{b['id']}/send"))
    assert c.post(ANA, f"/api/pareja/letters/{a['id']}/withdraw").status_code == 409  # still open
    st = data(c.post(BEA, "/api/pareja/close"))
    assert st["status"] == "closed" and st["couple"]["closedByMe"] is True
    assert data(c.get(ANA, "/api/pareja/state"))["status"] == "closed"
    assert c.post(ANA, "/api/pareja/letters", json={"content": "más"}).status_code == 409
    assert c.post(ANA, "/api/pareja/objects", json={"kind": "memory", "body": "x"}).status_code == 409
    assert len(data(c.get(ANA, "/api/pareja/book"))["entries"]) == 2  # still readable
    assert c.post(ANA, f"/api/pareja/letters/{b['id']}/withdraw").status_code == 404  # only what is yours
    data(c.post(ANA, f"/api/pareja/letters/{a['id']}/withdraw"))
    for tok in (ANA, BEA):
        assert [e["letter"]["subject"] for e in data(c.get(tok, "/api/pareja/book"))["entries"]] == ["De Bea"]
    befriend(c, ANA, CARO)  # a new universe may begin later
    data(c.post(ANA, "/api/pareja/invite", json={"userId": uid(c, CARO)}), 201)
    assert data(c.get(BEA, "/api/pareja/state"))["status"] == "closed"  # Bea still has hers


def test_a_block_freezes_writing(c):
    couple(c)
    data(c.post(BEA, "/api/social/blocks", json={"userId": uid(c, ANA)}))
    assert data(c.get(ANA, "/api/pareja/state"))["locked"] is True
    assert c.post(ANA, "/api/pareja/letters", json={"content": "hola"}).status_code == 403


def test_other_account_deleted_keeps_my_copy(c, app):
    couple(c)
    d = draft(c, BEA, subject="Mía")
    data(c.post(BEA, f"/api/pareja/letters/{d['id']}/send"))
    ana = uid(c, ANA)
    from models import User, db

    with app.app_context():
        db.session.delete(db.session.get(User, uid(c, BEA)))
        db.session.commit()
    st = data(c.get(ANA, "/api/pareja/state"))
    assert st["couple"]["partner"]["name"]  # the name copied into the row
    letters = data(c.get(ANA, "/api/pareja/letters"))
    assert [l["subject"] for l in letters] == ["Mía"] and letters[0]["authorName"] == "Bea Poeta"
    assert ana


def test_proposals_wait_for_the_other_person(c):
    couple(c)
    p = data(c.post(ANA, "/api/pareja/plans", json={"title": "Paseo"}), 201)
    data(c.patch(ANA, f"/api/pareja/plans/{p['id']}", json={"action": "propose"}))
    assert data(c.get(BEA, "/api/pareja/state"))["summary"]["proposals"] == 1
    assert data(c.get(ANA, "/api/pareja/state"))["summary"]["proposals"] == 0  # my own proposal waits for them
    data(c.patch(BEA, f"/api/pareja/plans/{p['id']}", json={"action": "accept"}))
    s = data(c.get(BEA, "/api/pareja/state"))["summary"]
    assert s["proposals"] == 0 and s["plans"] == 1


def test_the_dev_launcher_refuses_to_run_anywhere_real():
    import importlib.util

    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts", "dev_pareja.py")
    spec = importlib.util.spec_from_file_location("dev_pareja", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.guard({}) is not None  # no flag
    assert mod.guard({"BOOKTRACKER_DEV_PAREJA": "1"}) is None
    assert mod.guard({"BOOKTRACKER_DEV_PAREJA": "1", "RENDER": "true"}) is not None
    assert mod.guard({"BOOKTRACKER_DEV_PAREJA": "1", "K_SERVICE": "lectio"}) is not None
    assert mod.guard({"BOOKTRACKER_DEV_PAREJA": "1", "BOOKTRACKER_AUTH": "supabase"}) is not None
    assert mod.guard({"BOOKTRACKER_DEV_PAREJA": "1", "DATABASE_URL": "postgresql://u@h/d"}) is not None


def test_asking_carries_the_inviters_own_words(c):
    befriend(c, ANA, BEA)
    bid = uid(c, BEA)
    long = "Quiero seguir escribiéndote. " * 30
    st = data(c.post(ANA, "/api/pareja/invite", json={"userId": bid, "message": long}), 201)
    assert st["couple"]["message"] == long.strip()[:280]  # capped, never rewritten
    seen = data(c.get(BEA, "/api/pareja/state"))
    assert seen["status"] == "pending_in" and seen["couple"]["message"] == st["couple"]["message"]
    assert c.get(CARO, "/api/pareja/state").get_json()["data"]["status"] == "none"
    data(c.post(BEA, "/api/pareja/invite/decline"))  # discreet: nothing reaches the inviter
    assert data(c.get(ANA, "/api/pareja/state"))["status"] == "none"
    assert "couple_decline" not in [n["kind"] for n in data(c.get(ANA, "/api/social/notifications"))["items"]]


CARD = {"provider": "itunes", "id": "123", "title": "Canción de prueba", "artist": "Artista", "album": "Disco",
        "artworkUrl": "https://is1-ssl.mzstatic.com/a/300x300bb.jpg", "previewUrl": "https://audio-ssl.itunes.apple.com/p.m4a",
        "storeUrl": "https://music.apple.com/us/song/123"}


def test_a_song_is_dedicated_from_the_catalog_with_the_authors_own_words(c, monkeypatch):
    from services import pareja_music as M

    monkeypatch.setattr(M.provider, "search", lambda term, limit=8: [CARD] if term == "prueba" else [])
    monkeypatch.setattr(M.provider, "lookup", lambda tid: CARD if tid == "123" else None)
    couple(c)
    assert data(c.get(ANA, "/api/pareja/music/search?q=prueba"))[0]["id"] == "123"
    assert data(c.get(ANA, "/api/pareja/music/search?q=x")) == []  # too short: no call
    assert c.get(CARO, "/api/pareja/music/search?q=prueba").status_code == 404  # only a couple searches
    obj = data(c.post(ANA, "/api/pareja/objects", json={"kind": "song", "musicId": "123", "body": "Para ti, por el viaje.",
                                                         "title": "ignorado", "url": "https://evil.example/x"}), 201)
    assert obj["title"] == "Canción de prueba" and obj["source"] == "Artista"  # catalog data, not what the browser sent
    assert obj["body"] == "Para ti, por el viaje." and obj["url"] == CARD["storeUrl"]
    assert obj["music"]["previewUrl"] == CARD["previewUrl"] and obj["music"]["artworkUrl"] == CARD["artworkUrl"]
    assert c.post(ANA, "/api/pareja/objects", json={"kind": "song", "musicId": "999"}).status_code == 400
    mine = data(c.get(BEA, "/api/pareja/objects?kind=song"))
    assert [o["id"] for o in mine] == [obj["id"]]


def test_the_catalog_only_stores_its_own_hosts():
    from services import pareja_music as M

    assert M._https("https://audio-ssl.itunes.apple.com/x.m4a") and M._https("https://is1-ssl.mzstatic.com/x.jpg")
    assert M._https("http://itunes.apple.com/x") is None and M._https("https://evil.example/mzstatic.com") is None
    assert M._https("https://notapple.com/x") is None and M._https("javascript:alert(1)") is None
    card = M._card({"kind": "song", "trackId": 5, "trackName": "T", "artistName": "A", "artworkUrl100": "https://x.mzstatic.com/a/100x100bb.jpg",
                    "previewUrl": "https://evil.example/p.m4a", "trackViewUrl": "https://music.apple.com/s"})
    assert card["previewUrl"] is None and card["artworkUrl"].endswith("/300x300bb.jpg")
    assert M._card({"kind": "podcast", "trackId": 1}) is None


def _closed_book_with_things(c):
    couple(c)
    a = draft(c, ANA, subject="Para ti", content="Línea uno.\nLínea <dos> & «tres».")
    data(c.post(ANA, f"/api/pareja/letters/{a['id']}/send"))
    b = draft(c, BEA, subject="Respuesta", content="Aquí estoy.")
    data(c.post(BEA, f"/api/pareja/letters/{b['id']}/send"))
    data(c.post(ANA, "/api/pareja/objects", json={"kind": "memory", "title": "El tren", "body": "Llovía."}), 201)
    media = data(c.post(ANA, "/api/pareja/media", data={"file": (io.BytesIO(PNG), "a.png", "image/png")}, content_type="multipart/form-data"), 201)
    data(c.post(ANA, "/api/pareja/objects", json={"kind": "photo", "title": "Mar", "mediaId": media["id"]}), 201)
    draft(c, ANA, subject="Borrador mío", content="sin enviar")
    data(c.post(BEA, "/api/pareja/close"))
    return a, b


def test_the_farewell_copy_has_everything_each_person_may_see(c):
    a, b = _closed_book_with_things(c)
    before = zipfile.ZipFile(io.BytesIO(c.get(ANA, "/api/pareja/farewell/export").data))
    assert "Línea &lt;dos&gt; &amp; «tres»." in before.read("index.html").decode()  # exact words, only escaped
    assert any("borradores" in n for n in before.namelist())  # Ana's own copy keeps her draft
    data(c.post(ANA, f"/api/pareja/letters/{a['id']}/withdraw"))  # Ana takes hers back
    res = c.get(BEA, "/api/pareja/farewell/export")
    assert res.status_code == 200 and res.mimetype == "application/zip"
    z = zipfile.ZipFile(io.BytesIO(res.data))
    names = z.namelist()
    assert "index.html" in names and "datos.json" in names
    assert any(n.startswith("fotos/") and n.endswith(".png") for n in names)
    txt = [n for n in names if n.endswith(".txt")]
    assert len(txt) == 1 and "Aquí estoy." in z.read(txt[0]).decode()  # Bea sees hers; Ana's withdrawn letter is not in it
    html = z.read("index.html").decode()
    assert "El tren" in html and "Llovía." in html and "Borrador mío" not in html  # Ana's draft is Ana's alone
    assert json.loads(before.read("datos.json"))["libro"] == "Eros"
    assert c.get(CARO, "/api/pareja/farewell/export").status_code == 404


def test_the_universe_is_erased_when_both_confirm(c, app):
    _closed_book_with_things(c)
    st = data(c.get(ANA, "/api/pareja/state"))
    assert st["farewell"]["mine"] is False and st["farewell"]["theirs"] is False and st["farewell"]["deleteOn"]
    out = data(c.post(ANA, "/api/pareja/farewell/confirm"))
    assert out["erased"] is False and out["farewell"]["mine"] is True
    assert data(c.get(BEA, "/api/pareja/state"))["farewell"]["theirs"] is True
    assert data(c.get(BEA, "/api/pareja/book"))["entries"]  # not erased until both
    out = data(c.post(BEA, "/api/pareja/farewell/confirm"))
    assert out["erased"] is True and out["status"] == "none"
    for tok in (ANA, BEA):
        assert data(c.get(tok, "/api/pareja/state"))["status"] == "none"
    from pareja_models import Couple, CoupleLetter, CoupleMedia, CoupleObject
    with app.app_context():
        assert [m.query.count() for m in (Couple, CoupleLetter, CoupleMedia, CoupleObject)] == [0, 0, 0, 0]
        from social_models import Notification
        assert Notification.query.filter(Notification.kind.like("couple_%")).count() == 0


def test_a_closed_book_is_erased_after_thirty_days(c, app):
    _closed_book_with_things(c)
    from datetime import datetime, timedelta
    from models import db
    from pareja_models import Couple
    from services import pareja_farewell as F
    with app.app_context():
        couple_row = Couple.query.one()
        couple_row.closed_at = datetime.utcnow() - timedelta(days=29)
        db.session.commit()
        assert F.sweep_expired(force=True) == 0
        couple_row.closed_at = datetime.utcnow() - timedelta(days=31)
        db.session.commit()
        assert F.sweep_expired(force=True) == 1
        assert Couple.query.count() == 0
    assert data(c.get(ANA, "/api/pareja/state"))["status"] == "none"


def test_an_open_book_cannot_be_farewelled(c):
    couple(c)
    assert c.post(ANA, "/api/pareja/farewell/confirm").status_code == 404
    assert c.get(ANA, "/api/pareja/farewell/export").status_code == 404


def test_only_its_author_edits_a_piece_and_only_what_is_named_changes(c):
    couple(c)
    o = data(c.post(ANA, "/api/pareja/objects", json={"kind": "memory", "title": "uno", "body": "igual"}), 201)
    url = f"/api/pareja/objects/{o['id']}"
    assert c.patch(BEA, url, json={"title": "ajeno"}).status_code == 404
    after = data(c.patch(ANA, url, json={"title": "dos"}))
    assert (after["title"], after["body"]) == ("dos", "igual")
    assert c.patch(ANA, url, json={"kind": "photo"}).status_code == 400
    assert c.patch(ANA, url, json={"title": "", "body": ""}).status_code == 400
    data(c.post(ANA, "/api/pareja/close"))
    assert c.patch(ANA, url, json={"title": "tarde"}).status_code == 409


def test_a_saved_memory_can_become_a_catalog_song_and_back(c, monkeypatch):
    from services import pareja_music as M

    card = {"provider": "itunes", "id": "7", "title": "tema", "artist": "alguien", "artworkUrl": "", "previewUrl": "", "storeUrl": ""}
    monkeypatch.setattr(M.provider, "lookup", lambda _id: card)
    couple(c)
    o = data(c.post(ANA, "/api/pareja/objects", json={"kind": "memory", "title": "borrador"}), 201)
    url = f"/api/pareja/objects/{o['id']}"
    song = data(c.patch(ANA, url, json={"kind": "song", "musicId": "7", "url": "", "title": "borrador"}))
    assert (song["kind"], song["title"]) == ("song", "tema")
    assert data(c.patch(ANA, url, json={"kind": "song", "musicId": "7", "body": "para ti", "url": ""}))["body"] == "para ti"
    back = data(c.patch(ANA, url, json={"kind": "memory", "title": "otra vez"}))
    assert back["kind"] == "memory" and not back.get("music")
