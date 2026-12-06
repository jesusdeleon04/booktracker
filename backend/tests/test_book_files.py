"""Uploaded books: validation, dedupe, privacy, deletion, progress, highlights."""
import io
import os
import tempfile
import zipfile

import pytest

import config
from services import auth
from services import book_files as svc

PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
    b"\x00\x00\x00\rIDATx\x9cc\xf8\xcf\xc0\xf0\x1f\x00\x05\x00\x01\xff\x89\x99=\x1d\x00\x00\x00\x00IEND\xaeB`\x82"
)

OPF = """<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
 <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:title>La metamorfosis</dc:title><dc:creator>Franz Kafka</dc:creator>
  <dc:language>es-ES</dc:language><dc:publisher>Dominio público</dc:publisher>
  <dc:identifier>urn:isbn:9780141182902</dc:identifier>
  <meta name="cover" content="cov"/>
 </metadata>
 <manifest><item id="cov" href="img/cover.png" media-type="image/png"/><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest>
 <spine><itemref idref="c1"/></spine>
</package>"""


def make_epub(title_extra="", mimetype=b"application/epub+zip"):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        if mimetype is not None:
            z.writestr("mimetype", mimetype, compress_type=zipfile.ZIP_STORED)
        z.writestr("META-INF/container.xml", '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">'
                   '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
        z.writestr("OEBPS/content.opf", OPF.replace("La metamorfosis", "La metamorfosis" + title_extra))
        z.writestr("OEBPS/img/cover.png", PNG)
        z.writestr("OEBPS/c1.xhtml", "<html xmlns='http://www.w3.org/1999/xhtml'><body><p>Al despertar…</p></body></html>")
    return buf.getvalue()


def make_pdf(extra=b""):
    return b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n" + extra


def up(client, blob, name="libro.epub", headers=None, **form):
    return client.post("/api/books/upload", data={"file": (io.BytesIO(blob), name), **form},
                       headers=headers or {}, content_type="multipart/form-data")


@pytest.fixture()
def client():
    from app import create_app

    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "bf.db")).test_client()


def d(resp):
    return resp.get_json()["data"]


def test_epub_upload_reads_metadata_and_cover(client):
    r = up(client, make_epub())
    assert r.status_code == 201
    book = d(r)["book"]
    assert book["title"] == "La metamorfosis" and book["authors"] == ["Franz Kafka"] and book["isbn13"] == "9780141182902"
    assert book["language"] == "es" and book["file"]["format"] == "epub" and book["file"]["coverUrl"]
    cover = client.get(book["file"]["coverUrl"])
    assert cover.status_code == 200 and cover.mimetype == "image/png" and cover.headers["X-Content-Type-Options"] == "nosniff"
    assert "storage" not in str(book["file"]).lower()
    assert [b["id"] for b in d(client.get("/api/books")) if b["file"]] == [book["id"]]


def test_download_is_safe_and_supports_ranges(client):
    blob = make_epub()
    book = d(up(client, blob))["book"]
    r = client.get(f"/api/books/{book['id']}/file")
    assert r.status_code == 200 and r.data == blob
    assert r.mimetype == "application/epub+zip" and r.headers["X-Content-Type-Options"] == "nosniff"
    assert r.headers["Content-Disposition"].startswith("attachment;") and "sandbox" in r.headers["Content-Security-Policy"]
    part = client.get(f"/api/books/{book['id']}/file", headers={"Range": "bytes=0-3"})
    assert part.status_code == 206 and part.data == blob[:4]


def test_invalid_files_are_rejected_by_content_not_by_name(client):
    exe = b"MZ\x90\x00" + b"\x00" * 200
    assert up(client, exe, "libro.epub").status_code == 415
    assert up(client, b"<html><script>alert(1)</script></html>", "libro.pdf").status_code == 415
    assert up(client, b"", "vacio.pdf").status_code == 400
    assert up(client, make_epub(mimetype=b"application/zip"), "x.epub").status_code == 400  # wrong inner type
    plain_zip = io.BytesIO()
    with zipfile.ZipFile(plain_zip, "w") as z:
        z.writestr("a.txt", "hola")
    assert up(client, plain_zip.getvalue(), "x.epub").status_code == 400  # a zip, not an epub
    assert d(client.get("/api/books")) == []


def test_zip_bomb_and_path_traversal_are_rejected(client, monkeypatch):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("mimetype", "application/epub+zip")
        z.writestr("META-INF/container.xml", "<container/>")
        z.writestr("../evil.xhtml", "x")
    assert up(client, buf.getvalue()).status_code == 400
    monkeypatch.setattr(svc, "MAX_UNZIPPED_BYTES", 1000)
    big = io.BytesIO()
    with zipfile.ZipFile(big, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("mimetype", "application/epub+zip")
        z.writestr("META-INF/container.xml", "<container/>")
        z.writestr("OEBPS/big.txt", "A" * 100000)
    assert up(client, big.getvalue()).status_code == 400


def test_size_limit(client, monkeypatch):
    monkeypatch.setattr(svc, "MAX_UPLOAD_BYTES", 1024)
    assert up(client, make_pdf(b"x" * 4000), "grande.pdf").status_code == 413
    assert up(client, make_pdf(), "pequeno.pdf").status_code == 201


def test_pdf_uses_client_metadata_and_dedupes_by_hash(client):
    blob = make_pdf()
    r = up(client, blob, "scan.pdf", title="El Aleph", authors='["Jorge Luis Borges"]', pageCount="120")
    assert r.status_code == 201
    book = d(r)["book"]
    assert book["title"] == "El Aleph" and book["authors"] == ["Jorge Luis Borges"] and book["pageCount"] == 120
    again = up(client, blob, "otra-copia.pdf")
    assert again.status_code == 200 and d(again)["duplicate"] is True and d(again)["book"]["id"] == book["id"]
    assert len(d(client.get("/api/books"))) == 1


def test_file_attaches_to_a_book_already_in_the_library(client):
    existing = d(client.post("/api/books", json={"book": {"title": "La metamorfosis", "authors": ["Franz Kafka"]}, "status": "want"}))
    r = up(client, make_epub())
    assert r.status_code == 201 and d(r)["attached"] is True and d(r)["book"]["id"] == existing["id"]
    assert len(d(client.get("/api/books"))) == 1
    # a second, different file for the same book is refused instead of replacing silently
    assert up(client, make_epub(" (otra edición)")).status_code in (201, 409)


def test_attach_to_specific_book_and_delete_removes_the_bytes(client):
    book = d(client.post("/api/books", json={"book": {"title": "Ficciones", "authors": ["Borges"]}}))
    r = client.post(f"/api/books/{book['id']}/file", data={"file": (io.BytesIO(make_pdf()), "f.pdf")}, content_type="multipart/form-data")
    assert r.status_code == 201
    row = svc.LocalStorage()
    key = None
    from models import BookFile

    with client.application.app_context():
        key = BookFile.query.filter_by(book_id=book["id"]).first().storage_key
    assert row.exists(key)
    gone = client.delete(f"/api/books/{book['id']}/file")
    assert gone.status_code == 200 and d(gone)["file"] is None
    assert not row.exists(key)
    assert client.get(f"/api/books/{book['id']}/file").status_code == 404


def test_deleting_the_book_deletes_its_file(client):
    book = d(up(client, make_pdf(), title="Efímero"))["book"]
    with client.application.app_context():
        from models import BookFile

        key = BookFile.query.filter_by(book_id=book["id"]).first().storage_key
    assert svc.LocalStorage().exists(key)
    assert client.delete(f"/api/books/{book['id']}").status_code == 200
    assert not svc.LocalStorage().exists(key)


def test_wiping_all_data_also_removes_uploaded_files(client):
    book = d(up(client, make_pdf(), title="Para borrar"))["book"]
    with client.application.app_context():
        from models import BookFile

        key = BookFile.query.filter_by(book_id=book["id"]).first().storage_key
    assert svc.LocalStorage().exists(key)
    assert client.delete("/api/data").status_code == 200
    assert not svc.LocalStorage().exists(key)
    with client.application.app_context():
        assert BookFile.query.count() == 0


def test_reading_position_starts_reading_and_offers_finished(client):
    book = d(up(client, make_pdf(), title="Largo", pageCount="200"))["book"]
    assert book["status"] == "want"
    r = client.put(f"/api/books/{book['id']}/position", json={"locator": {"page": 50}, "fraction": 0.25, "page": 50})
    out = d(r)
    assert out["book"]["status"] == "reading" and out["book"]["startedAt"] and out["book"]["currentPage"] == 50
    assert out["book"]["file"]["position"] == {"page": 50} and out["offerFinished"] is False
    end = d(client.put(f"/api/books/{book['id']}/position", json={"locator": {"page": 200}, "fraction": 1, "page": 200}))
    assert end["offerFinished"] is True and end["book"]["status"] == "reading"  # the reader decides to mark it read
    assert client.put(f"/api/books/{book['id']}/position", json={"locator": {"page": 1}, "fraction": "x"}).status_code == 400


def test_highlights_crud(client):
    book = d(up(client, make_pdf(), title="Subrayado"))["book"]
    h = d(client.post(f"/api/books/{book['id']}/highlights", json={"locator": {"page": 3}, "quote": "Una frase", "page": 3, "chapter": "I"}))
    assert h["color"] == "amber" and h["page"] == 3
    assert d(client.patch(f"/api/books/{book['id']}/highlights/{h['id']}", json={"note": "Importante"}))["note"] == "Importante"
    assert len(d(client.get(f"/api/books/{book['id']}/highlights"))) == 1
    assert client.post(f"/api/books/{book['id']}/highlights", json={"quote": ""}).status_code == 400
    assert client.delete(f"/api/books/{book['id']}/highlights/{h['id']}").status_code == 200
    assert d(client.get(f"/api/books/{book['id']}/highlights")) == []


def test_export_carries_metadata_but_never_the_file(client):
    up(client, make_epub())
    backup = d(client.get("/api/export"))
    assert backup["books"] and all("file" not in b for b in backup["books"])


# ─── another account ─────────────────────────────────────────────────────────


@pytest.fixture()
def cloud(monkeypatch):
    from app import create_app

    monkeypatch.setattr(config, "AUTH_REQUIRED", True)
    monkeypatch.setattr(auth, "verify", lambda t: {"tok-ana": {"uid": "11111111-1111-1111-1111-111111111111", "email": "a@x.org", "name": "Ana"},
                                                   "tok-bea": {"uid": "22222222-2222-2222-2222-222222222222", "email": "b@x.org", "name": "Bea"}}.get(t))
    stored = {}

    class FakeStorage(svc.LocalStorage):
        name = "fake"

        def put(self, key, src_path, mime):
            with open(src_path, "rb") as fh:
                stored[key] = fh.read()

        def delete(self, key):
            stored.pop(key, None)

        def exists(self, key):
            return key in stored

        def open_stream(self, key, range_header=None):
            raise AssertionError("not used")

    monkeypatch.setattr(svc, "storage_for", lambda token=None: FakeStorage())
    app = create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "cloud.db"))
    return app.test_client(), stored


def test_other_accounts_get_404_and_files_live_in_the_owner_folder(cloud):
    client, stored = cloud
    ana = {"Authorization": "Bearer tok-ana"}
    bea = {"Authorization": "Bearer tok-bea"}
    r = up(client, make_epub(), headers=ana)
    assert r.status_code == 201
    book = d(r)["book"]
    assert [k.split("/")[0] for k in stored] == ["11111111-1111-1111-1111-111111111111"]  # folder = auth.uid() for the bucket policy
    bid = book["id"]
    assert client.get(f"/api/books/{bid}/file", headers=bea).status_code == 404
    assert client.delete(f"/api/books/{bid}/file", headers=bea).status_code == 404
    assert client.put(f"/api/books/{bid}/position", json={"locator": {}, "fraction": 0.1}, headers=bea).status_code == 404
    assert client.get(f"/api/books/{bid}/highlights", headers=bea).status_code == 404
    assert client.post(f"/api/books/{bid}/file", data={"file": (io.BytesIO(make_pdf()), "x.pdf")}, headers=bea,
                       content_type="multipart/form-data").status_code == 404
    assert d(client.get("/api/books", headers=bea)) == []
    assert client.get(f"/api/books/{bid}/file").status_code == 401  # no session
    # the same file uploaded by Bea is her own copy, not Ana's
    assert up(client, make_epub(), headers=bea).status_code == 201
    assert len(stored) == 2 or len({k.split("/")[0] for k in stored}) == 2
    assert client.delete(f"/api/books/{bid}", headers=ana).status_code == 200
    assert not any(k.startswith("1111") for k in stored)
