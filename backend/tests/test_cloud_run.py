"""Cloud Run readiness: cache size cap.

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
