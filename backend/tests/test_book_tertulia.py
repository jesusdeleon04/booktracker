"""Etapa 3: Writer's Studio books in the Tertulia (published books and gifts), offline.

Simulated accounts Ana (author), Bea (friend) and Caro (stranger) on a throwaway SQLite database.
"""
import io
import os
import re
import tempfile
import zipfile

import pytest

from services import epub_builder, social as S
from services import studio_audio as audio_svc
from tests.test_social import ANA, BEA, CARO, app, befriend, c, data, me  # noqa: F401
from tests.test_studio import PNG_1PX

MP3 = b"ID3\x04\x00\x00\x00\x00\x00\x00" + b"\x00" * 200


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    monkeypatch.setattr(epub_builder, "CACHE_ROOT", tempfile.mkdtemp())
    stored = {}

    class FakeStorage(audio_svc.LocalStorage):
        name = "fake"

        def put(self, key, src_path, mime):
            with open(src_path, "rb") as fh:
                stored[key] = fh.read()

        def delete(self, key):
            stored.pop(key, None)

        def exists(self, key):
            return key in stored

        def open_stream(self, key, range_header=None):
            class Up:
                status_code = 200
                headers = {"Content-Length": str(len(stored[key]))}
                content = stored[key]

                def iter_content(self, n):
                    yield stored[key]

            return Up()

    monkeypatch.setattr(audio_svc, "audio_storage_for", lambda token=None: FakeStorage())


def category(c, tok):
    return data(c.get(tok, "/api/studio"))["categories"][0]["id"]


def media(c, tok):
    img = data(c.post(tok, "/api/studio/images", data={"file": (io.BytesIO(PNG_1PX), "a.png")}, content_type="multipart/form-data"), 201)
    aud = data(c.post(tok, "/api/studio/audio", data={"file": (io.BytesIO(MP3), "a.mp3"), "title": "Lluvia", "duration": "5"},
                      content_type="multipart/form-data"), 201)
    return img, aud


def make_book(c, tok, with_media=True):
    cat = category(c, tok)
    img = aud = None
    body = "Primer capítulo, primera línea."
    if with_media:
        img, aud = media(c, tok)
        body += f"\n\n[[imagen:{img['token']}|Una foto]]\n\n[[audio:{aud['token']}|Lluvia]]\n\nFin."
    data(c.post(tok, "/api/studio/writings", json={"title": "Uno", "content": body, "categoryId": cat, "clientKey": "w1"}), 201)
    data(c.post(tok, "/api/studio/writings", json={"title": "Dos", "content": "Segundo capítulo.", "categoryId": cat, "clientKey": "w2"}), 201)
    return cat, img, aud


def publish(c, tok, cat, audience="friends", key="b1", **extra):
    return c.post(tok, "/api/book-publications", json={"categoryId": cat, "audience": audience, "clientKey": key, **extra})


def media_urls(payload):
    return [b["src"] for ch in payload["chapters"] for b in ch["blocks"] if b["type"] in ("image", "audio")]


# ── publishing ───────────────────────────────────────────────────────────


def test_publishing_is_explicit_and_download_is_off_by_default(c):
    befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA)
    assert publish(c, ANA, cat, audience=None).status_code == 400
    assert data(c.get(BEA, "/api/book-publications"))["items"] == []
    pb = data(publish(c, ANA, cat), 201)
    assert pb["audience"] == "friends" and pb["downloadAllowed"] is False and pb["chapters"] == 2
    assert [i["id"] for i in data(c.get(BEA, "/api/book-publications"))["items"]] == [pb["id"]]
    again = data(publish(c, ANA, cat))  # same key: same publication
    assert again["id"] == pb["id"]
    dup = publish(c, ANA, cat, key="otra")
    assert dup.status_code == 409 and dup.get_json()["existingId"] == pb["id"]


def test_friends_read_it_and_strangers_and_blocked_get_404(c):
    bea = befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA)
    pb = data(publish(c, ANA, cat), 201)
    base = f"/api/book-publications/{pb['id']}"
    read = data(c.get(BEA, base + "/read"))
    assert sorted(ch["title"] for ch in read["chapters"]) == ["Dos", "Uno"] and read["downloadAllowed"] is False
    for path in ("", "/read", "/cover", "/file.epub"):
        assert c.get(CARO, base + path).status_code == 404, path
    assert data(c.get(CARO, "/api/book-publications"))["items"] == []
    assert c.post(CARO, base + "/react", json={"reaction": "gracias"}).status_code == 404
    ana = me(c, ANA)["id"]
    data(c.post(BEA, "/api/social/blocks", json={"userId": ana}))  # Bea blocks Ana: nothing reaches her
    assert c.get(BEA, base + "/read").status_code == 404
    data(c.delete(BEA, f"/api/social/blocks/{ana}"))
    assert c.get(BEA, base + "/read").status_code == 404  # blocking ended the friendship
    befriend(c, BEA, ANA)
    assert c.get(BEA, base + "/read").status_code == 200
    data(c.post(ANA, "/api/social/blocks", json={"userId": bea}))  # and the other direction
    assert c.get(BEA, base + "/read").status_code == 404


def test_private_withdraw_and_republish(c):
    befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA, with_media=False)
    pb = data(publish(c, ANA, cat, audience="private"), 201)
    base = f"/api/book-publications/{pb['id']}"
    assert c.get(BEA, base).status_code == 404 and c.get(ANA, base).status_code == 200
    data(c.patch(ANA, base, json={"audience": "friends"}))
    assert c.get(BEA, base + "/read").status_code == 200
    out = data(c.post(ANA, base + "/withdraw"))
    assert out["withdrawn"] and c.get(BEA, base).status_code == 404
    assert data(c.get(BEA, "/api/book-publications"))["items"] == []
    data(c.patch(ANA, base, json={"audience": "friends"}))  # back again
    assert c.get(BEA, base).status_code == 200
    data(c.delete(ANA, base))
    assert c.get(ANA, base).status_code == 404


def test_empty_and_foreign_books_are_refused(c):
    befriend(c, ANA, BEA)
    cat = category(c, ANA)
    assert publish(c, ANA, cat).status_code == 422  # no chapters
    assert publish(c, ANA, 99999).status_code == 404
    cat2, _, _ = make_book(c, BEA, with_media=False)
    assert publish(c, ANA, cat2).status_code == 404  # somebody else's category


# ── frozen copy and media ────────────────────────────────────────────────


def test_media_is_frozen_with_new_tokens_and_served_only_with_session(app, c):
    befriend(c, ANA, BEA)
    cat, img, aud = make_book(c, ANA)
    pb = data(publish(c, ANA, cat), 201)
    base = f"/api/book-publications/{pb['id']}"
    read = data(c.get(BEA, base + "/read"))
    urls = media_urls(read)
    assert len(urls) == 2 and not any(img["token"] in u or aud["token"] in u for u in urls)  # new tokens
    for u in urls:
        assert c.get(BEA, u).status_code == 200
        assert c.get(CARO, u).status_code == 404
        assert app.test_client().get(u).status_code == 401  # no session
    assert c.get(BEA, urls[0]).data == PNG_1PX
    assert c.get(BEA, base + "/media/" + "0" * 32).status_code == 404


def test_author_deleting_the_original_leaves_the_copy_intact(c):
    befriend(c, ANA, BEA)
    cat, img, aud = make_book(c, ANA)
    pb = data(publish(c, ANA, cat), 201)
    base = f"/api/book-publications/{pb['id']}"
    before = data(c.get(BEA, base + "/read"))
    # delete the writings, the pictures, the audios and the category itself
    studio = data(c.get(ANA, "/api/studio"))
    other = next(x["id"] for x in studio["categories"] if x["id"] != cat)
    for w in data(c.get(ANA, "/api/studio"))["writings"]:
        data(c.delete(ANA, f"/api/studio/writings/{w['id']}"))
    c.delete(ANA, f"/api/studio/images/{img['id']}")
    c.delete(ANA, f"/api/studio/audio/{aud['id']}")
    data(c.delete(ANA, f"/api/studio/categories/{cat}?moveTo={other}"))
    after = data(c.get(BEA, base + "/read"))
    assert after == before
    for u in media_urls(after):
        assert c.get(BEA, u).status_code == 200
    mine = data(c.get(ANA, base))
    assert mine["sourceCategoryId"] is None
    assert c.post(ANA, base + "/refresh").status_code == 404  # nothing to refresh from


def test_editing_the_original_changes_nothing_until_refresh(app, c):
    befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA, with_media=False)
    pb = data(publish(c, ANA, cat), 201)
    base = f"/api/book-publications/{pb['id']}"
    ws = [w for w in data(c.get(ANA, "/api/studio"))["writings"]]
    first = next(w for w in ws if w["title"] == "Uno")
    data(c.patch(ANA, f"/api/studio/writings/{first['id']}", json={"content": "Texto nuevo.", "baseVersion": first["version"]}))
    assert "Primer capítulo" in str(data(c.get(BEA, base + "/read"))["chapters"])
    out = data(c.post(ANA, base + "/refresh"))
    assert out["updatedAt"]
    assert "Texto nuevo." in str(data(c.get(BEA, base + "/read"))["chapters"])
    from social_models import BookCopy

    with app.app_context():
        assert BookCopy.query.count() == 1  # the old copy left no orphan


# ── download permission ──────────────────────────────────────────────────


def test_download_denied_by_default_and_allowed_by_the_author(c):
    befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA)
    pb = data(publish(c, ANA, cat), 201)
    base = f"/api/book-publications/{pb['id']}"
    assert c.get(BEA, base + "/file.epub").status_code == 403
    assert data(c.get(BEA, base))["canDownload"] is False
    assert c.get(ANA, base + "/file.epub").status_code == 200  # the author always can
    data(c.patch(ANA, base, json={"downloadAllowed": True}))
    r = c.get(BEA, base + "/file.epub")
    assert r.status_code == 200 and r.mimetype == "application/epub+zip"
    z = zipfile.ZipFile(io.BytesIO(r.data))
    assert z.namelist()[0] == "mimetype" and z.read("mimetype") == b"application/epub+zip"
    assert z.testzip() is None and any(n.endswith(".mp3") for n in z.namelist()) and any(n.endswith(".png") for n in z.namelist())
    assert c.get(CARO, base + "/file.epub").status_code == 404
    data(c.patch(ANA, base, json={"downloadAllowed": False}))
    assert c.get(BEA, base + "/file.epub").status_code == 403
    assert c.patch(ANA, base, json={"downloadAllowed": "yes"}).status_code == 400
    assert c.patch(BEA, base, json={"downloadAllowed": True}).status_code == 404  # only the author decides


def test_publishing_with_download_allowed_from_the_start(c):
    befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA, with_media=False)
    pb = data(publish(c, ANA, cat, downloadAllowed=True), 201)
    assert pb["downloadAllowed"] is True
    assert c.get(BEA, f"/api/book-publications/{pb['id']}/file.epub").status_code == 200


# ── reactions and replies ────────────────────────────────────────────────


def test_reactions_and_private_replies(c):
    befriend(c, ANA, BEA)
    befriend(c, ANA, CARO)
    cat, _, _ = make_book(c, ANA, with_media=False)
    pb = data(publish(c, ANA, cat), 201)
    base = f"/api/book-publications/{pb['id']}"
    assert c.post(ANA, base + "/react", json={"reaction": "gracias"}).status_code == 400  # not your own
    data(c.post(BEA, base + "/react", json={"reaction": "gracias"}))
    data(c.post(BEA, base + "/react", json={"reaction": "conmovido"}))  # still one per reader
    assert [r["reaction"] for r in data(c.get(ANA, base))["reactions"]] == ["conmovido"]
    assert "reactions" not in data(c.get(BEA, base))  # readers never see other readers
    assert c.post(BEA, base + "/react", json={"reaction": "zzz"}).status_code == 400
    data(c.post(BEA, base + "/comments", json={"body": "Qué bonito."}), 201)
    data(c.post(CARO, base + "/comments", json={"body": "Me gustó."}), 201)
    mine = data(c.get(ANA, base))["threads"]
    assert len(mine) == 2  # the author sees every thread
    assert len(data(c.get(BEA, base))["threads"]) == 1  # a reader only their own
    reader = mine[0]["reader"]["id"]
    data(c.post(ANA, base + "/comments", json={"body": "Gracias.", "threadUserId": reader}), 201)
    assert any(n["kind"] == "pubbook_comment" for n in data(c.get(ANA, "/api/social/notifications"))["items"])
    assert c.post(ANA, base + "/comments", json={"body": "x", "threadUserId": 9999}).status_code == 404


# ── gifts ────────────────────────────────────────────────────────────────


def send(c, tok, cat, recipients, key="g1", **extra):
    return c.post(tok, "/api/book-gifts", json={"categoryId": cat, "recipients": recipients, "clientKey": key, **extra})


def test_gift_to_several_friends_each_with_their_own_envelope(c):
    bea = befriend(c, ANA, BEA)
    caro = befriend(c, ANA, CARO)
    cat, _, _ = make_book(c, ANA)
    sent = data(send(c, ANA, cat, [bea, caro], note="Para ustedes."), 201)
    assert sent["recipients"] == 2
    dup = data(send(c, ANA, cat, [bea], key="g1"))
    assert dup["id"] == sent["id"] and dup["duplicate"]
    box = data(c.get(BEA, "/api/book-gifts"))
    assert box["unread"] == 1 and box["items"][0]["note"] is None and box["items"][0]["downloadAllowed"] is False
    assert any(n["kind"] == "book_gift" for n in data(c.get(BEA, "/api/social/notifications"))["items"])
    g = data(c.get(BEA, f"/api/book-gifts/{sent['id']}"))
    assert g["note"] == "Para ustedes." and "recipients" not in g and g["role"] == "recipient"
    data(c.post(BEA, f"/api/book-gifts/{sent['id']}/read"))
    assert data(c.get(BEA, "/api/book-gifts"))["items"][0]["note"] == "Para ustedes."
    mine = data(c.get(ANA, f"/api/book-gifts/{sent['id']}"))
    assert {r["person"]["id"] for r in mine["recipients"]} == {bea, caro}
    payload = data(c.get(BEA, f"/api/book-gifts/{sent['id']}/read-payload"))
    assert len(media_urls(payload)) == 2
    for u in media_urls(payload):
        assert c.get(BEA, u).status_code == 200


def test_gift_requires_friendship_and_respects_blocks_and_limits(c, monkeypatch):
    bea = befriend(c, ANA, BEA)
    caro = me(c, CARO)["id"]
    cat, _, _ = make_book(c, ANA, with_media=False)
    assert send(c, ANA, cat, [caro]).status_code == 403  # not a friend
    assert send(c, ANA, cat, []).status_code == 400
    ana = me(c, ANA)["id"]
    data(c.post(BEA, "/api/social/blocks", json={"userId": ana}))
    assert send(c, ANA, cat, [bea], key="k2").status_code == 403  # blocked in either direction
    data(c.delete(BEA, f"/api/social/blocks/{ana}"))
    befriend(c, ANA, BEA)
    data(c.post(ANA, "/api/social/blocks", json={"userId": bea}))
    assert send(c, ANA, cat, [bea], key="k3").status_code == 403
    data(c.delete(ANA, f"/api/social/blocks/{bea}"))
    befriend(c, ANA, BEA)
    monkeypatch.setitem(S.LIMITS, "book_gift", (2, S.LIMITS["book_gift"][1]))
    data(send(c, ANA, cat, [bea], key="a"), 201)
    data(send(c, ANA, cat, [bea], key="b"), 201)
    assert send(c, ANA, cat, [bea], key="c").status_code == 429
    assert send(c, ANA, cat + 999, [bea], key="d").status_code == 404


def test_stranger_cannot_open_a_gift_or_its_media(app, c):
    bea = befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA)
    gid = data(send(c, ANA, cat, [bea]), 201)["id"]
    base = f"/api/book-gifts/{gid}"
    urls = media_urls(data(c.get(BEA, base + "/read-payload")))
    for path in ("", "/read-payload", "/cover", "/file.epub", "/read"):
        assert c.get(CARO, base + path).status_code == 404, path
    assert c.get(CARO, urls[0]).status_code == 404
    assert app.test_client().get(urls[0]).status_code == 401
    assert c.post(CARO, base + "/hide").status_code == 404


def test_gift_download_permission_is_the_senders_choice(c):
    bea = befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA, with_media=False)
    denied = data(send(c, ANA, cat, [bea]), 201)["id"]
    allowed = data(send(c, ANA, cat, [bea], key="g2", downloadAllowed=True), 201)["id"]
    assert c.get(BEA, f"/api/book-gifts/{denied}/file.epub").status_code == 403
    r = c.get(BEA, f"/api/book-gifts/{allowed}/file.epub")
    assert r.status_code == 200 and zipfile.ZipFile(io.BytesIO(r.data)).testzip() is None
    assert c.get(ANA, f"/api/book-gifts/{denied}/file.epub").status_code == 200


def test_unfriending_closes_the_gift_and_it_comes_back_with_the_friendship(c):
    bea = befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA, with_media=False)
    gid = data(send(c, ANA, cat, [bea]), 201)["id"]
    assert c.get(BEA, f"/api/book-gifts/{gid}").status_code == 200
    ana = me(c, ANA)["id"]
    data(c.delete(BEA, f"/api/social/friends/{ana}"))
    assert c.get(BEA, f"/api/book-gifts/{gid}").status_code == 404
    assert c.get(BEA, f"/api/book-gifts/{gid}/read-payload").status_code == 404
    assert data(c.get(BEA, "/api/book-gifts"))["items"] == []
    assert c.get(ANA, f"/api/book-gifts/{gid}").status_code == 200  # the sender keeps theirs
    befriend(c, ANA, BEA)
    assert c.get(BEA, f"/api/book-gifts/{gid}").status_code == 200


def test_original_deleted_and_hiding_only_removes_my_view(app, c):
    bea = befriend(c, ANA, BEA)
    caro = befriend(c, ANA, CARO)
    cat, img, aud = make_book(c, ANA)
    gid = data(send(c, ANA, cat, [bea, caro]), 201)["id"]
    before = data(c.get(BEA, f"/api/book-gifts/{gid}/read-payload"))
    for w in data(c.get(ANA, "/api/studio"))["writings"]:
        data(c.delete(ANA, f"/api/studio/writings/{w['id']}"))
    assert data(c.get(BEA, f"/api/book-gifts/{gid}/read-payload")) == before
    assert c.get(BEA, media_urls(before)[0]).status_code == 200
    data(c.post(BEA, f"/api/book-gifts/{gid}/hide"))
    assert c.get(BEA, f"/api/book-gifts/{gid}").status_code == 404
    assert c.get(CARO, f"/api/book-gifts/{gid}").status_code == 200  # Caro keeps hers
    data(c.post(CARO, f"/api/book-gifts/{gid}/hide"))
    data(c.post(ANA, f"/api/book-gifts/{gid}/hide"))  # nobody keeps it: row and copy go
    from social_models import BookCopy, BookCopyMedia, BookGift

    with app.app_context():
        assert BookGift.query.count() == 0 and BookCopy.query.count() == 0 and BookCopyMedia.query.count() == 0


def test_epub_from_a_copy_is_structurally_valid(c):
    bea = befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA)
    gid = data(send(c, ANA, cat, [bea], downloadAllowed=True), 201)["id"]
    z = zipfile.ZipFile(io.BytesIO(c.get(BEA, f"/api/book-gifts/{gid}/file.epub").data))
    names = set(z.namelist())
    assert {"META-INF/container.xml", "OEBPS/content.opf", "OEBPS/nav.xhtml"} <= names
    opf = z.read("OEBPS/content.opf").decode()
    for href in re.findall(r'href="([^"]+)"', opf):
        assert "OEBPS/" + href in names, href
    from xml.dom import minidom

    for n in names:
        if n.endswith((".xhtml", ".opf", ".ncx", ".xml")):
            minidom.parseString(z.read(n))


def test_deleting_the_authors_account_removes_published_books_but_keeps_sent_gifts(app, c):
    from models import User, db
    from social_models import BookCopy, BookCopyMedia, BookGift, PublishedBook, PublishedBookReaction

    bea = befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA)
    pb = data(publish(c, ANA, cat), 201)
    data(c.post(BEA, f"/api/book-publications/{pb['id']}/react", json={"reaction": "gracias"}))
    gid = data(send(c, ANA, cat, [bea]), 201)["id"]
    before = data(c.get(BEA, f"/api/book-gifts/{gid}/read-payload"))
    with app.app_context():
        assert BookCopy.query.count() == 2  # one for the publication, one for the gift
        db.session.delete(User.query.filter_by(email="ana@example.com").first())
        db.session.commit()
        assert PublishedBook.query.count() == 0 and PublishedBookReaction.query.count() == 0
        assert BookGift.query.count() == 1
        assert BookCopy.query.count() == 1  # only the gift's copy is kept
        assert BookCopyMedia.query.filter(BookCopyMedia.copy_id != BookGift.query.first().copy_id).count() == 0
    assert c.get(BEA, f"/api/book-publications/{pb['id']}").status_code == 404
    assert data(c.get(BEA, "/api/book-publications"))["items"] == []
    after = data(c.get(BEA, f"/api/book-gifts/{gid}/read-payload"))
    assert after == before
    assert c.get(BEA, media_urls(after)[0]).status_code == 200
    # the gift's sender name survives account deletion
    assert data(c.get(BEA, f"/api/book-gifts/{gid}"))["sender"]["name"]


def test_profile_lists_published_books(c):
    cat, _img, _aud = make_book(c, ANA, with_media=False)
    data(c.post(ANA, "/api/book-publications", json={"categoryId": cat, "audience": "friends", "clientKey": "bk1"}), 201)
    username = me(c, ANA)["username"]
    assert len(data(c.get(ANA, f"/api/social/people/{username}"))["books"]) == 1
    befriend(c, BEA, ANA)
    assert len(data(c.get(BEA, f"/api/social/people/{username}"))["books"]) == 1
    assert data(c.get(CARO, f"/api/social/people/{username}"))["books"] == []  # a stranger sees none
