"""
Polite, cached HTTP client for the bibliographic APIs.

* Responses are cached in a small SQLite file (`data/api_cache.db`) with a TTL,
  so repeated searches and recommendations are instant and we stay well below
  the public APIs' rate limits. With CACHE_MAX_MB the file has a size cap and
  the oldest entries go first (on Cloud Run this disk lives in RAM).
* Concurrency per host is bounded (Open Library asks clients to be gentle).
* A circuit breaker disables a source for a while after quota errors (Google
  Books answers 429 when the anonymous quota is exhausted), so the app falls
  back to the other source without waiting on doomed requests.
"""
import hashlib
import json
import os
import sqlite3
import threading
import time
from collections import OrderedDict
from urllib.parse import urlencode, urlparse

import requests

import config

_session = requests.Session()
_session.headers.update({"User-Agent": config.USER_AGENT, "Accept": "application/json"})

_HOST_LIMITS = {
    "openlibrary.org": threading.BoundedSemaphore(5),
    "www.googleapis.com": threading.BoundedSemaphore(6),
    "gutenberg.pglaf.org": threading.BoundedSemaphore(2),  # a volunteer mirror: be gentle
}
_DEFAULT_LIMIT = threading.BoundedSemaphore(4)
# Wikimedia counts every wiki as one client and asks for at most 3 parallel
# requests; we stay at 2 (Wikisource, Wikidata, Wikipedia, Commons share it).
_WIKIMEDIA_LIMIT = threading.BoundedSemaphore(2)
_WIKIMEDIA_SUFFIXES = (".wikisource.org", ".wikidata.org", ".wikipedia.org", ".wikimedia.org")

_memory = OrderedDict()
_memory_lock = threading.Lock()
_MEMORY_MAX = 600

_breaker = {}  # host -> {"until": ts, "reason": str}
_breaker_lock = threading.Lock()

_cache_init_lock = threading.Lock()
_cache_ready = False

# Size cap (config.CACHE_MAX_MB): every ~1 MB written, one thread checks the file and,
# if it is over the cap, deletes the oldest entries (the expired ones are always the
# oldest) down to 80 % of it. The others never wait for that: they skip the check.
_TRIM_EVERY_BYTES = 1024 * 1024
_TRIM_TARGET = 0.8
_written = 0
_written_lock = threading.Lock()
_trim_lock = threading.Lock()

MISS = object()


class SourceUnavailable(Exception):
    pass


def _conn():
    global _cache_ready
    conn = sqlite3.connect(config.CACHE_DB_PATH, timeout=10)
    if not _cache_ready:
        with _cache_init_lock:
            if not _cache_ready:
                conn.execute("PRAGMA journal_mode=WAL")
                conn.execute(
                    "CREATE TABLE IF NOT EXISTS cache (k TEXT PRIMARY KEY, url TEXT, status INTEGER, body TEXT, ts REAL)"
                )
                conn.execute("CREATE INDEX IF NOT EXISTS cache_ts ON cache (ts)")  # oldest first, for the size cap
                conn.commit()
                _cache_ready = True
    if config.CACHE_MAX_MB:
        # After a checkpoint the WAL file is cut back to this size instead of keeping its peak.
        conn.execute("PRAGMA journal_size_limit=4194304")
    return conn


def _live_bytes(conn):
    """Bytes the rows really use (pages freed by DELETE are reused, not counted)."""
    page = conn.execute("PRAGMA page_size").fetchone()[0]
    pages = conn.execute("PRAGMA page_count").fetchone()[0]
    free = conn.execute("PRAGMA freelist_count").fetchone()[0]
    return (pages - free) * page


def _note_written(nbytes):
    """Count what was written; past ~1 MB, check the size cap (no-op without one)."""
    global _written
    if not config.CACHE_MAX_MB:
        return
    with _written_lock:
        _written += nbytes
        if _written < _TRIM_EVERY_BYTES:
            return
        _written = 0
    enforce_limit()


def enforce_limit():
    """Delete the oldest entries until the cache is under 80 % of CACHE_MAX_MB.

    Safe with many threads: only one trims at a time and the rest go on without
    waiting. Any SQLite error is swallowed: the cache must never break a request."""
    cap = int(config.CACHE_MAX_MB * 1024 * 1024)
    if cap <= 0 or not _trim_lock.acquire(blocking=False):
        return False
    try:
        conn = _conn()
        try:
            live = _live_bytes(conn)
            if live <= cap:
                return False
            target = int(cap * _TRIM_TARGET)
            for _ in range(50):  # bounded: each pass removes a proportional batch
                if live <= target:
                    break
                rows = conn.execute("SELECT COUNT(*) FROM cache").fetchone()[0]
                if not rows:
                    break
                batch = max(1, min(rows, int(rows * (1 - target / live)) + 1))
                conn.execute("DELETE FROM cache WHERE k IN (SELECT k FROM cache ORDER BY ts LIMIT ?)", (batch,))
                conn.commit()
                live = _live_bytes(conn)
            conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            try:
                if os.path.getsize(config.CACHE_DB_PATH) > cap * 1.5:
                    conn.execute("VACUUM")  # rare: give the RAM of a much bigger file back
            except OSError:
                pass
            return True
        finally:
            conn.close()
    except sqlite3.Error:
        return False
    finally:
        _trim_lock.release()


def _semaphore(host):
    if host.endswith(_WIKIMEDIA_SUFFIXES):
        return _WIKIMEDIA_LIMIT
    return _HOST_LIMITS.get(host, _DEFAULT_LIMIT)


def is_wikimedia(host):
    return host.endswith(_WIKIMEDIA_SUFFIXES)


def _key(url):
    return hashlib.sha1(url.encode("utf-8")).hexdigest()


def _cache_get(url, ttl, memory=True):
    k = _key(url)
    now = time.time()
    with _memory_lock:
        hit = _memory.get(k)
        if hit and now - hit[1] < ttl:
            _memory.move_to_end(k)
            return hit[0]
    try:
        conn = _conn()
        row = conn.execute("SELECT status, body, ts FROM cache WHERE k=?", (k,)).fetchone()
        conn.close()
    except sqlite3.Error:
        return MISS
    if not row or now - row[2] >= ttl:
        return MISS
    status, body, ts = row
    value = json.loads(body) if status == 200 else None
    if memory:
        _remember(k, value, ts)
    return value


def _remember(k, value, ts):
    with _memory_lock:
        _memory[k] = (value, ts)
        _memory.move_to_end(k)
        while len(_memory) > _MEMORY_MAX:
            _memory.popitem(last=False)


def _cache_put(url, status, value, memory=True):
    k = _key(url)
    ts = time.time()
    if memory:
        _remember(k, value, ts)
    body = json.dumps(value) if value is not None else "null"
    try:
        conn = _conn()
        conn.execute(
            "INSERT OR REPLACE INTO cache (k, url, status, body, ts) VALUES (?,?,?,?,?)",
            (k, url, status, body, ts),
        )
        conn.commit()
        conn.close()
    except sqlite3.Error:
        return
    _note_written(len(body) + len(url) + 64)


def cache_lookup(key, ttl):
    """Read an arbitrary cached value (e.g. one Wikidata entity out of a batch)."""
    value = _cache_get(key, ttl)
    return None if value is MISS else value


def cache_store(key, value):
    _cache_put(key, 200, value)


def breaker_status(host):
    with _breaker_lock:
        state = _breaker.get(host)
        if state and state["until"] > time.time():
            return state
    return None


def _trip(host, seconds, reason):
    with _breaker_lock:
        _breaker[host] = {"until": time.time() + seconds, "reason": reason}


def build_url(base, params=None):
    if not params:
        return base
    clean = {k: v for k, v in params.items() if v not in (None, "")}
    return base + ("&" if "?" in base else "?") + urlencode(clean)


def get_json(base, params=None, ttl=3 * 24 * 3600, timeout=10, cache_key_exclude=()):
    """
    GET a JSON document. Returns the parsed JSON, or None for 404/empty.
    Raises SourceUnavailable when the host is rate-limited/down.

    `cache_key_exclude` lets callers keep secrets (API keys) out of the cache key.
    """
    params = dict(params or {})
    public_params = {k: v for k, v in params.items() if k not in cache_key_exclude}
    url = build_url(base, params)
    return _get(url, build_url(base, public_params), ttl, timeout, _json_body)


def get_text(url, ttl=30 * 24 * 3600, timeout=30, max_bytes=8_000_000):
    """GET a text document (a whole book). Same cache, limits and breaker as
    `get_json`; kept on disk only, never in the in-memory cache."""
    def decode(res):
        if len(res.content) > max_bytes:
            return None
        res.encoding = "utf-8"
        return res.text

    return _get(url, url, ttl, timeout, decode, memory=False)


def _json_body(res):
    try:
        return res.json()
    except ValueError:
        return None


def _get(url, cache_url, ttl, timeout, decode, memory=True):
    cached = _cache_get(cache_url, ttl, memory)
    if cached is not MISS:
        return cached

    host = urlparse(url).netloc
    if breaker_status(host):
        raise SourceUnavailable(host)

    sem = _semaphore(host)
    last_error = None
    for attempt in range(2):
        with sem:
            try:
                res = _session.get(url, timeout=timeout)
            except requests.Timeout:
                # A slow query is not a dead host: give up on this request only.
                raise SourceUnavailable(host)
            except requests.RequestException as exc:
                last_error = exc
                res = None
        if res is None:
            time.sleep(0.4 * (attempt + 1))
            continue
        if res.status_code == 200:
            data = decode(res)
            _cache_put(cache_url, 200, data, memory)
            return data
        if res.status_code == 404:
            _cache_put(cache_url, 404, None)
            return None
        if res.status_code in (403, 429):
            # Quota exhausted / rate limited: stop hammering this host for a while,
            # honouring Retry-After when the server sends it.
            wait = 15 * 60 if "googleapis" in host else 60
            try:
                wait = max(5, min(int(res.headers.get("Retry-After", "")), 15 * 60))
            except ValueError:
                pass
            _trip(host, wait, f"HTTP {res.status_code}")
            raise SourceUnavailable(host)
        if res.status_code >= 500:
            last_error = Exception(f"HTTP {res.status_code}")
            time.sleep(0.5 * (attempt + 1))
            continue
        return None
    if last_error is not None:
        # Repeated network errors: back off briefly.
        _trip(host, 20, str(last_error)[:120])
    raise SourceUnavailable(host)
