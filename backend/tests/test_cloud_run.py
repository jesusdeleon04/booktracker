"""Cloud Run readiness: cache size cap, big responses streamed, upload limit, proxy headers, asset caching.

Cloud Run keeps /tmp in the instance's RAM and refuses non-streamed HTTP/1 bodies
over 32 MiB; none of this may change how the app behaves on Render or locally.
"""
import io
import json
import os
import tempfile
import threading

import pytest

import config
from services import auth
from services import book_files as svc
from services import http_client as hc
from tests.test_book_files import make_epub, up


@pytest.fixture()
def client():
    from app import create_app

    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "cr.db")).test_client()


def d(resp):
    return resp.get_json()["data"]


# ─── 1a · api_cache.db size cap ──────────────────────────────────────────────


@pytest.fixture()
def cache_file(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "CACHE_DB_PATH", str(tmp_path / "api_cache.db"))
    monkeypatch.setattr(hc, "_cache_ready", False)
    monkeypatch.setattr(hc, "_written", 0)
    return tmp_path / "api_cache.db"


def _count():
    conn = hc._conn()
    try:
        return conn.execute("SELECT COUNT(*) FROM cache").fetchone()[0]
    finally:
        conn.close()


def _has(url):
    conn = hc._conn()
    try:
        return conn.execute("SELECT 1 FROM cache WHERE k=?", (hc._key(url),)).fetchone() is not None
    finally:
        conn.close()


def test_cache_stays_under_its_cap_with_many_threads_and_drops_the_oldest_first(cache_file, monkeypatch):
    monkeypatch.setattr(config, "CACHE_MAX_MB", 0.5)
    monkeypatch.setattr(hc, "_TRIM_EVERY_BYTES", 64 * 1024)
    body = "x" * 4000
    hc._cache_put("https://example.org/oldest", 200, body, memory=False)
    errors = []

    def writer(t):
        try:
            for i in range(120):
                hc._cache_put(f"https://example.org/{t}/{i}", 200, body, memory=False)
                if i % 10 == 0:
                    assert hc.cache_lookup(f"https://example.org/{t}/{i}", 3600) in (body, None)
        except Exception as exc:  # pragma: no cover - reported below
            errors.append(exc)

    threads = [threading.Thread(target=writer, args=(t,)) for t in range(8)]
    for th in threads:
        th.start()
    for th in threads:
        th.join()
    hc._cache_put("https://example.org/newest", 200, body, memory=False)
    hc.enforce_limit()

    assert errors == []
    conn = hc._conn()
    try:
        live = hc._live_bytes(conn)
    finally:
        conn.close()
    assert live <= 0.5 * 1024 * 1024
    assert 0 < _count() < 8 * 120  # something was trimmed, not everything
    assert not _has("https://example.org/oldest")
    assert _has("https://example.org/newest")


def test_cache_without_a_cap_keeps_everything(cache_file, monkeypatch):
    monkeypatch.setattr(config, "CACHE_MAX_MB", 0)
    monkeypatch.setattr(hc, "_TRIM_EVERY_BYTES", 1024)
    for i in range(300):
        hc._cache_put(f"https://example.org/{i}", 200, "y" * 2000, memory=False)
    assert hc.enforce_limit() is False
    assert _count() == 300


# ─── 2a · upload limit visible to the browser ────────────────────────────────


def test_config_tells_the_browser_the_upload_limit(client):
    data = d(client.get("/api/config"))
    assert data["maxUploadMb"] == svc.MAX_UPLOAD_MB


def test_upload_over_the_limit_gets_a_clear_message(client, monkeypatch):
    monkeypatch.setattr(svc, "MAX_UPLOAD_BYTES", 1024)
    r = up(client, make_epub() + b"\x00" * 4096)
    assert r.status_code == 413 and "MB" in r.get_json()["error"]


# ─── 2b · big responses are streamed (chunked), small ones unchanged ─────────


def test_small_responses_keep_their_content_length(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.headers.get("Content-Length") and "X-Content-Length" not in r.headers


def test_big_book_download_is_streamed_and_ranges_still_work(client, monkeypatch):
    blob = make_epub("·" * 200)
    book = d(up(client, blob))["book"]
    monkeypatch.setattr(config, "STREAM_ABOVE_BYTES", 100)

    full = client.get(f"/api/books/{book['id']}/file")
    assert full.status_code == 200 and full.data == blob
    assert "Content-Length" not in full.headers and full.headers["X-Content-Length"] == str(len(blob))
    assert full.headers["X-Content-Type-Options"] == "nosniff"

    small = client.get(f"/api/books/{book['id']}/file", headers={"Range": "bytes=0-9"})
    assert small.status_code == 206 and small.data == blob[:10] and small.headers["Content-Length"] == "10"

    big = client.get(f"/api/books/{book['id']}/file", headers={"Range": "bytes=10-509"})
    assert big.status_code == 206 and big.data == blob[10:510]
    assert big.headers["Content-Range"] == f"bytes 10-509/{len(blob)}" and "Content-Length" not in big.headers


def test_head_requests_are_left_alone(client, monkeypatch):
    blob = make_epub()
    book = d(up(client, blob))["book"]
    monkeypatch.setattr(config, "STREAM_ABOVE_BYTES", 100)
    r = client.head(f"/api/books/{book['id']}/file")
    assert r.status_code == 200 and r.headers["Content-Length"] == str(len(blob))


def test_big_json_export_is_streamed_and_still_valid(client, monkeypatch):
    up(client, make_epub())
    monkeypatch.setattr(config, "STREAM_ABOVE_BYTES", 100)
    r = client.get("/api/export")
    assert r.status_code == 200 and "Content-Length" not in r.headers
    backup = json.loads(r.data)["data"]
    assert backup["app"] == "booktracker" and backup["books"]


@pytest.fixture()
def hosted(monkeypatch):
    """Multi-user mode with a fake bucket that answers Range like Supabase Storage."""
    from app import create_app

    monkeypatch.setattr(config, "AUTH_REQUIRED", True)
    monkeypatch.setattr(auth, "verify", lambda t: {"tok-ana": {"uid": "11111111-1111-1111-1111-111111111111", "email": "a@x.org", "name": "Ana"},
                                                   "tok-bea": {"uid": "22222222-2222-2222-2222-222222222222", "email": "b@x.org", "name": "Bea"}}.get(t))
    stored = {}

    class Upstream:
        def __init__(self, data, range_header):
            self.headers = {"Accept-Ranges": "bytes"}
            if range_header:
                start, end = (int(x) for x in range_header.split("=")[1].split("-"))
                self.status_code, self.body = 206, data[start:end + 1]
                self.headers["Content-Range"] = f"bytes {start}-{end}/{len(data)}"
            else:
                self.status_code, self.body = 200, data
            self.headers["Content-Length"] = str(len(self.body))

        def iter_content(self, size):
            for i in range(0, len(self.body), size):
                yield self.body[i:i + size]

    class FakeBucket(svc.LocalStorage):
        name = "fake"

        def put(self, key, src_path, mime):
            with open(src_path, "rb") as fh:
                stored[key] = fh.read()

        def delete(self, key):
            stored.pop(key, None)

        def exists(self, key):
            return key in stored

        def open_stream(self, key, range_header=None):
            return Upstream(stored[key], range_header)

    monkeypatch.setattr(svc, "storage_for", lambda token=None: FakeBucket())
    app = create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "hosted.db"))
    return app.test_client()


def test_hosted_downloads_stream_big_bodies_and_keep_permissions(hosted, monkeypatch):
    ana = {"Authorization": "Bearer tok-ana"}
    bea = {"Authorization": "Bearer tok-bea"}
    blob = make_epub("·" * 200)
    book = d(up(hosted, blob, headers=ana))["book"]
    monkeypatch.setattr(config, "STREAM_ABOVE_BYTES", 100)

    full = hosted.get(f"/api/books/{book['id']}/file", headers=ana)
    assert full.status_code == 200 and full.data == blob and "Content-Length" not in full.headers
    part = hosted.get(f"/api/books/{book['id']}/file", headers={**ana, "Range": "bytes=0-9"})
    assert part.status_code == 206 and part.data == blob[:10] and part.headers["Content-Range"] == f"bytes 0-9/{len(blob)}"
    # someone else's book is still a 404, streamed or not
    assert hosted.get(f"/api/books/{book['id']}/file", headers=bea).status_code == 404
    assert hosted.get(f"/api/books/{book['id']}/file").status_code == 401


# ─── 3 · behind a proxy (Render, Cloud Run) ──────────────────────────────────


def test_forwarded_scheme_and_host_are_trusted_one_hop():
    from flask import request

    from app import create_app

    app = create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "px.db"))
    app.add_url_rule("/api/_where", "where", lambda: {"url": request.url_root, "secure": request.is_secure})
    c = app.test_client()
    r = c.get("/api/_where", headers={"X-Forwarded-Proto": "https", "X-Forwarded-Host": "booktracker.example.app"})
    assert r.get_json() == {"url": "https://booktracker.example.app/", "secure": True}
    assert c.get("/api/_where").get_json()["secure"] is False


def test_proxy_headers_can_be_ignored(monkeypatch):
    from flask import request

    from app import create_app

    monkeypatch.setattr(config, "TRUST_PROXY_HOPS", 0)
    app = create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "px0.db"))
    app.add_url_rule("/api/_where", "where", lambda: {"secure": request.is_secure})
    r = app.test_client().get("/api/_where", headers={"X-Forwarded-Proto": "https"})
    assert r.get_json() == {"secure": False}


# ─── 2d · hashed frontend files are cached for a year, index.html never ──────


def test_hashed_assets_get_long_cache_and_index_is_revalidated(client, monkeypatch, tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "index-AbC123.js").write_text("console.log(1)")
    (tmp_path / "index.html").write_text("<!doctype html><title>Booktracker</title>")
    (tmp_path / "favicon.svg").write_text("<svg/>")
    monkeypatch.setattr(config, "FRONTEND_DIST", str(tmp_path))

    asset = client.get("/assets/index-AbC123.js")
    assert asset.status_code == 200 and asset.headers["Cache-Control"] == "public, max-age=31536000, immutable"
    for path in ("/", "/index.html", "/estudio/escritos"):
        page = client.get(path)
        assert page.status_code == 200 and b"Booktracker" in page.data and page.headers["Cache-Control"] == "no-cache"
    icon = client.get("/favicon.svg")
    assert icon.status_code == 200 and "immutable" not in (icon.headers.get("Cache-Control") or "")
    assert client.get("/api/nada").status_code == 404
