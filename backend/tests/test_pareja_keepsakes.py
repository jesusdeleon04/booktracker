"""Eros · reliquias: sealed notes stay sealed, songs are checked, and each person owns what they made."""
import io
import json
import zipfile

from test_pareja import ANA, BEA, CARO, app, c, couple, data  # noqa: F401  same stub accounts and fixtures

from models import db
from pareja_keepsake_models import CoupleKeepsake

URL = "/api/pareja/keepsakes"


def make(c, tok=ANA, **kw):
    return data(c.post(tok, URL, json={"kind": "slip", "body": "a mano", **kw}), 201)


def mine(c, tok):
    return {k["id"]: k for k in data(c.get(tok, URL))["items"]}


def test_a_sealed_capsule_sends_nothing_inside_until_opened(c):
    couple(c)
    later = make(c, kind="capsule", title="cuando nieve", body="secreto", openAt="2999-01-01")
    now = make(c, kind="dedicated", title="para ti", body="verso mío")
    theirs = mine(c, BEA)
    assert theirs[now["id"]]["sealed"] and "body" not in theirs[now["id"]] and "secreto" not in json.dumps(theirs)
    assert c.post(BEA, f"{URL}/{later['id']}/open").status_code == 409
    assert data(c.post(BEA, f"{URL}/{now['id']}/open"))["body"] == "verso mío"
    assert mine(c, ANA)[later["id"]]["body"] == "secreto"  # its author always reads it


def test_only_the_maker_edits_and_locked_stays(c):
    couple(c)
    k = make(c, title="uno")
    assert c.patch(BEA, f"{URL}/{k['id']}", json={"title": "otro"}).status_code == 403
    assert data(c.patch(ANA, f"{URL}/{k['id']}", json={"title": "dos"}))["authorFields"] == ["body", "title"]
    data(c.patch(ANA, f"{URL}/{k['id']}", json={"locked": True}))
    assert c.patch(ANA, f"{URL}/{k['id']}", json={"title": "tres"}).status_code == 409
    assert c.delete(ANA, f"{URL}/{k['id']}").status_code == 409
    assert c.get(CARO, URL).status_code == 404
    assert c.post(ANA, URL, json={"kind": "slip"}).status_code == 400  # blank


def test_spotify_accepts_only_its_own_addresses(c):
    couple(c)
    good = make(c, kind="music", title="nuestra", extra={"style": "vinilo", "spotify": "https://open.spotify.com/intl-es/track/4uLU6hMCjMI75M1A2tKUQC?si=x"})
    assert good["extra"]["spotify"] == "track/4uLU6hMCjMI75M1A2tKUQC"
    for bad in ("https://evil.example/track/4uLU6hMCjMI75M1A2tKUQC", "http://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC", "javascript:alert(1)"):
        assert c.post(ANA, URL, json={"kind": "music", "title": "x", "extra": {"spotify": bad}}).status_code == 400, bad


def test_own_audio_is_private_capped_and_leaves_with_the_copy(c, app):
    couple(c)
    k = make(c, kind="music", title="mi voz")
    send = lambda raw, mime="audio/webm": c.post(ANA, f"{URL}/{k['id']}/audio", data={"file": (io.BytesIO(raw), "a.webm", mime)})
    assert send(b"x", "text/html").status_code == 400
    assert send(b"0" * (4 * 1024 * 1024 + 1)).status_code == 413
    assert data(send(b"sonido"))["audioUrl"].endswith(f"/{k['id']}/audio")
    assert c.get(BEA, f"{URL}/{k['id']}/audio").data == b"sonido"
    assert c.get(CARO, f"{URL}/{k['id']}/audio").status_code == 404
    data(c.post(ANA, "/api/pareja/items", json={"refKind": "keepsake", "refId": k["id"]}), 201)
    data(c.post(ANA, "/api/pareja/close"))
    z = zipfile.ZipFile(io.BytesIO(c.get(BEA, "/api/pareja/farewell/export").data))
    assert z.read(f"reliquias/{k['id']:04d}-audio.webm") == b"sonido"
    assert json.loads(z.read("datos.json"))["reliquias"][0]["title"] == "mi voz"
    data(c.post(ANA, "/api/pareja/farewell/confirm"))
    data(c.post(BEA, "/api/pareja/farewell/confirm"))
    with app.app_context():
        assert db.session.query(CoupleKeepsake).count() == 0


def test_turns_alternate_and_vouchers_are_redeemed_by_the_other(c):
    couple(c)
    story = make(c, kind="story", title="a medias", body="empiezo yo")
    assert c.post(ANA, f"{URL}/{story['id']}/turn", json={"text": "otra vez"}).status_code == 409
    after = data(c.post(BEA, f"{URL}/{story['id']}/turn", json={"text": "sigo"}), 201)
    assert after["extra"]["turns"][0]["mine"] and "authorId" not in after["extra"]["turns"][0]
    data(c.post(ANA, f"{URL}/{story['id']}/turn", json={"text": "y yo"}), 201)
    v = make(c, kind="voucher", title="un desayuno")
    assert c.post(ANA, f"{URL}/{v['id']}/redeem").status_code == 409
    assert data(c.post(BEA, f"{URL}/{v['id']}/redeem"))["redeemedAt"]
