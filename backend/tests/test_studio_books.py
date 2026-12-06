"""A Studio category read as a book: sheet, order, exclusions, empty book, deleted category, EPUB, cache, backup (offline)."""
import io
import os
import re
import sys
import tempfile
import zipfile
from xml.dom import minidom

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from services import epub_builder, epub_css  # noqa: E402
from tests.test_studio import PNG_1PX  # noqa: E402

MP3 = b"ID3\x04\x00\x00\x00\x00\x00\x00" + b"\x00" * 200
EDITIONS = ["antigua", "clasica", "moderna", "mecanografiada", "horaAzul"]


@pytest.fixture()
def client(monkeypatch):
    from app import create_app

    monkeypatch.setattr(epub_builder, "CACHE_ROOT", tempfile.mkdtemp())
    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "books.db")).test_client()


def d(resp, status=None):
    if status:
        assert resp.status_code == status, (resp.status_code, resp.get_json())
    return resp.get_json()["data"]


def cats(client):
    return d(client.get("/api/studio"))["categories"]


def make(client, title, content, cat, key=None):
    w = d(client.post("/api/studio/writings", json={"title": title, "content": content, "categoryId": cat, "clientKey": key or title}), 201)
    return w["id"]


def first_cat(client):
    c = cats(client)
    return c[0]["id"]


def upload_image(client):
    r = client.post("/api/studio/images", data={"file": (io.BytesIO(PNG_1PX), "a.png")}, content_type="multipart/form-data")
    return d(r, 201)


def upload_audio(client):
    r = client.post("/api/studio/audio", data={"file": (io.BytesIO(MP3), "a.mp3"), "title": "Lluvia", "duration": "5"}, content_type="multipart/form-data")
    return d(r)


# ─── sheet and order ─────────────────────────────────────────────────────────


def test_default_sheet_uses_the_category_and_the_personal_order(client):
    cat = first_cat(client)
    a, b, c = (make(client, t, f"Texto {t}", cat) for t in ("A", "B", "C"))
    sheet = d(client.get(f"/api/studio/books/{cat}"), 200)
    assert sheet["title"] and sheet["edition"] == "clasica" and sheet["saved"] is False
    # new writings go first in the personal order: C, B, A
    assert [x["writingId"] for x in sheet["chapters"]] == [c, b, a]
    assert all(x["included"] for x in sheet["chapters"])


def test_saved_order_and_exclusions_drive_the_book(client):
    cat = first_cat(client)
    a, b, c = (make(client, t, f"Texto {t}", cat) for t in ("A", "B", "C"))
    d(client.put(f"/api/studio/books/{cat}", json={
        "title": "Mi libro", "subtitle": "Sub", "author": "Yo", "edition": "antigua",
        "chapters": [{"writingId": a, "included": True}, {"writingId": c, "included": False}, {"writingId": b, "included": True}],
    }), 200)
    book = d(client.get(f"/api/studio/books/{cat}/read"), 200)
    assert book["title"] == "Mi libro" and book["edition"] == "antigua" and book["author"] == "Yo"
    assert [ch["title"] for ch in book["chapters"]] == ["A", "B"]  # C excluded, order kept
    # a writing created later joins at the end, included
    e = make(client, "E", "Texto E", cat)
    book = d(client.get(f"/api/studio/books/{cat}/read"))
    assert [ch["writingId"] for ch in book["chapters"]] == [a, b, e]


def test_a_writing_that_leaves_the_category_leaves_the_book(client):
    cs = cats(client)
    cat, other = cs[0]["id"], cs[1]["id"]
    a = make(client, "A", "uno", cat)
    d(client.put(f"/api/studio/books/{cat}", json={"chapters": [{"writingId": a, "included": True}]}), 200)
    d(client.patch(f"/api/studio/writings/{a}", json={"categoryId": other, "baseVersion": 1}))
    assert d(client.get(f"/api/studio/books/{cat}/read"))["chapters"] == []


def test_invalid_sheets_are_refused(client):
    cat = first_cat(client)
    a = make(client, "A", "uno", cat)
    assert client.put(f"/api/studio/books/{cat}", json={"edition": "nope"}).status_code == 400
    assert client.put(f"/api/studio/books/{cat}", json={"coverImageId": 9999}).status_code == 400
    assert client.put(f"/api/studio/books/{cat}", json={"chapters": [{"writingId": 9999}]}).status_code == 400
    ok1 = client.put(f"/api/studio/books/{cat}", json={"chapters": [{"writingId": a}]})
    assert ok1.status_code == 200


def test_the_sheet_uses_versions_against_two_tabs(client):
    cat = first_cat(client)
    s = d(client.put(f"/api/studio/books/{cat}", json={"title": "Uno", "baseVersion": 0}), 200)
    assert s["version"] == 1
    r = client.put(f"/api/studio/books/{cat}", json={"title": "Dos", "baseVersion": 0})
    assert r.status_code == 409
    assert d(client.put(f"/api/studio/books/{cat}", json={"title": "Dos", "baseVersion": 1}), 200)["title"] == "Dos"


def test_unknown_categories_are_404(client):
    for path in ("", "/read", "/file.epub"):
        assert client.get(f"/api/studio/books/99999{path}").status_code == 404
    assert client.put("/api/studio/books/99999", json={}).status_code == 404


def test_the_read_view_carries_image_and_audio_blocks(client):
    cat = first_cat(client)
    img, au = upload_image(client), upload_audio(client)
    content = f"Antes.\n\n[[imagen:{img['token']}|Foto]]\n\n\nDespués.\n\n[[audio:{au['token']}|Lluvia]]\n\n"
    make(client, "Con medios", content, cat)
    ch = d(client.get(f"/api/studio/books/{cat}/read"))["chapters"][0]
    kinds = [b["type"] for b in ch["blocks"]]
    assert kinds == ["text", "image", "text", "audio"]
    assert ch["blocks"][1]["src"] == f"/api/studio/media/{img['token']}"
    assert ch["blocks"][3]["src"] == f"/api/studio/audio/{au['token']}"


# ─── the EPUB ────────────────────────────────────────────────────────────────


def read_epub(data):
    zf = zipfile.ZipFile(io.BytesIO(data))
    return zf


def check_epub(zf, expect_audio=False):
    names = zf.namelist()
    assert names[0] == "mimetype"
    assert zf.getinfo("mimetype").compress_type == zipfile.ZIP_STORED
    assert zf.read("mimetype") == b"application/epub+zip"
    container = minidom.parseString(zf.read("META-INF/container.xml"))
    opf_path = container.getElementsByTagName("rootfile")[0].getAttribute("full-path")
    base = os.path.dirname(opf_path)
    opf = minidom.parseString(zf.read(opf_path))
    items = {i.getAttribute("id"): i for i in opf.getElementsByTagName("item")}
    for item in items.values():
        assert f"{base}/{item.getAttribute('href')}" in names, item.getAttribute("href")
    for ref in opf.getElementsByTagName("itemref"):
        assert ref.getAttribute("idref") in items
    props = [i.getAttribute("properties") for i in items.values()]
    assert "nav" in props and "cover-image" in props
    for n in names:  # every XML/XHTML part is well formed
        if n.endswith((".xhtml", ".opf", ".ncx", ".svg", ".xml")):
            minidom.parseString(zf.read(n))
    nav = zf.read(f"{base}/nav.xhtml").decode()
    assert 'epub:type="toc"' in nav
    pages = [n for n in names if n.endswith(".xhtml") and "/ch" in n]
    for n in pages:  # local references resolve
        for href in re.findall(r'(?:src|href)="(\.\./[^"]+)"', zf.read(n).decode()):
            assert os.path.normpath(os.path.join(os.path.dirname(n), href)).replace(os.sep, "/") in names, href
    if expect_audio:
        assert any(n.endswith(".mp3") for n in names)
    return base, opf, nav


@pytest.mark.parametrize("edition", EDITIONS)
def test_epub_is_valid_for_every_edition(client, edition):
    cat = first_cat(client)
    img, au = upload_image(client), upload_audio(client)
    make(client, "Primero", f"Verso uno\nverso dos\n\n[[imagen:{img['token']}|Una foto]]\n\n\n\nFin.", cat)
    make(client, "Segundo", f"Hola.\n\n[[audio:{au['token']}|Lluvia]]\n\n\n", cat)
    d(client.put(f"/api/studio/books/{cat}", json={
        "title": "Libro & <prueba>", "subtitle": "Sub", "author": "Ana", "edition": edition,
        "dedication": "Para ti", "epigraph": "«Algo»\n— Alguien", "preface": "Un prólogo.\n\nDos párrafos.",
        "coverImageId": img["id"],
    }), 200)
    r = client.get(f"/api/studio/books/{cat}/file.epub")
    assert r.status_code == 200 and r.mimetype == "application/epub+zip"
    zf = read_epub(r.data)
    base, opf, nav = check_epub(zf, expect_audio=True)
    ed = epub_css.EDITIONS[edition]
    css = zf.read(f"{base}/style.css").decode()
    assert ed["paper"]["ink"] in css
    fonts = {n for n in zf.namelist() if n.endswith(".ttf")}
    assert fonts and all(os.path.basename(n) in {f for fam in epub_css.edition_families(ed) for f, _w, _s in epub_css.FONT_FILES[fam]} for n in fonts)
    # numbering follows the edition and the index lists dedication, preface and chapters
    first = epub_builder.chapter_number(ed, 1)
    assert (f"{first}. Segundo" in nav or f"{first}. Primero" in nav) if first else "Primero" in nav
    for label in ("Dedicatoria", "Epígrafe", "Prólogo"):
        assert label in nav
    # the audio has a linked fallback next to the <audio> tag
    ch2 = [n for n in zf.namelist() if n.endswith("ch002.xhtml") or n.endswith("ch001.xhtml")]
    html = "".join(zf.read(n).decode() for n in ch2)
    assert "<audio" in html and "Escuchar: Lluvia" in html
    assert "Libro &amp; &lt;prueba&gt;" in zf.read(f"{base}/content.opf").decode()


def test_epub_without_cover_gets_a_typewritten_svg(client):
    cat = first_cat(client)
    make(client, "Solo", "Texto", cat)
    zf = read_epub(client.get(f"/api/studio/books/{cat}/file.epub").data)
    check_epub(zf)
    assert any(n.endswith("cover.svg") for n in zf.namelist())


def test_empty_book_cannot_be_downloaded(client):
    cat = first_cat(client)
    assert client.get(f"/api/studio/books/{cat}/read").get_json()["data"]["chapters"] == []
    assert client.get(f"/api/studio/books/{cat}/file.epub").status_code == 422
    a = make(client, "A", "uno", cat)
    d(client.put(f"/api/studio/books/{cat}", json={"chapters": [{"writingId": a, "included": False}]}), 200)
    assert client.get(f"/api/studio/books/{cat}/file.epub").status_code == 422


def test_epub_is_cached_until_the_book_changes(client, monkeypatch):
    cat = first_cat(client)
    a = make(client, "A", "uno", cat)
    calls = []
    real = epub_builder.build_epub
    monkeypatch.setattr(epub_builder, "build_epub", lambda *a_, **k: (calls.append(1), real(*a_, **k))[1])
    client.get(f"/api/studio/books/{cat}/file.epub")
    client.get(f"/api/studio/books/{cat}/file.epub")
    assert len(calls) == 1  # second time came from the cache
    d(client.patch(f"/api/studio/writings/{a}", json={"content": "dos", "baseVersion": 1}))
    client.get(f"/api/studio/books/{cat}/file.epub")
    assert len(calls) == 2  # the text changed: a new file
    folder = os.path.join(epub_builder.CACHE_ROOT)
    files = [f for _r, _d, fs in os.walk(folder) for f in fs]
    assert len(files) == 1  # the old one was purged


def test_deleting_the_category_removes_the_sheet_and_the_cache_but_not_the_writings(client):
    cs = cats(client)
    cat, other = cs[0]["id"], cs[1]["id"]
    a = make(client, "A", "uno", cat)
    d(client.put(f"/api/studio/books/{cat}", json={"title": "T", "chapters": [{"writingId": a}]}), 200)
    assert client.get(f"/api/studio/books/{cat}/file.epub").status_code == 200
    d(client.delete(f"/api/studio/categories/{cat}?moveTo={other}"), 200)
    assert client.get(f"/api/studio/books/{cat}").status_code == 404
    assert not any(fs for _r, _d, fs in os.walk(epub_builder.CACHE_ROOT))
    assert d(client.get(f"/api/studio/writings/{a}"))["title"] == "A"
    from models import StudioBook

    with client.application.app_context():
        assert StudioBook.query.count() == 0


def test_the_edition_data_matches_the_reading_room_json():
    # the server reads the same editions the room uses; the vitest "editions.json is in sync" keeps it fresh
    assert set(epub_css.EDITIONS) == set(EDITIONS)
    assert epub_css.get_edition("no-existe")["id"] == epub_css.DEFAULT_EDITION


def test_epub_css_is_plain_css_with_the_edition_look():
    for ed in epub_css.EDITIONS.values():
        css = epub_css.edition_css(ed)
        assert "var(--" not in css
        assert ed["paper"]["bg"] in css and ed["type"]["body"] in css
    assert "hyphens: auto" in epub_css.edition_css(epub_css.EDITIONS["antigua"])
    assert "[data-dc]" in epub_css.edition_css(epub_css.EDITIONS["antigua"])


def test_too_much_media_is_refused_with_a_clear_message(client, monkeypatch):
    cat = first_cat(client)
    img = upload_image(client)
    make(client, "A", f"[[imagen:{img['token']}]]\n\n\n\n\n\nx", cat)
    monkeypatch.setattr(epub_builder, "MAX_MEDIA_BYTES", 10)
    r = client.get(f"/api/studio/books/{cat}/file.epub")
    assert r.status_code == 413 and "pesan más de" in r.get_json()["error"]


# ─── backup ──────────────────────────────────────────────────────────────────


def test_books_survive_a_backup_round_trip(client):
    cat = first_cat(client)
    a, b = make(client, "A", "uno", cat), make(client, "B", "dos", cat)
    d(client.put(f"/api/studio/books/{cat}", json={
        "title": "Mi libro", "edition": "horaAzul", "chapters": [{"writingId": b, "included": True}, {"writingId": a, "included": False}],
    }), 200)
    from routes.studio import export_studio, import_studio
    from services.users import current_user

    with client.application.test_request_context():
        user = current_user()
        backup = export_studio(user)
    assert backup["books"] and backup["books"][0]["edition"] == "horaAzul"
    with client.application.test_request_context():
        from models import db

        user = current_user()
        import_studio(user, backup)
        db.session.commit()
    new_cat = [c for c in cats(client) if c["name"] == cats(client)[0]["name"]][0]["id"]
    book = d(client.get(f"/api/studio/books/{new_cat}/read"))
    assert book["title"] == "Mi libro" and book["edition"] == "horaAzul"
    assert [ch["title"] for ch in book["chapters"]] == ["B"]
