"""Atlas narrativo · caché LOCAL de las lecturas de Gemini (SQLite propio, fuera de Supabase y de la base del libro).

Un archivo aparte (`atlas_gemini_cache.db` dentro de BOOKTRACKER_DATA_DIR, que está en .gitignore; se puede mover con
ATLAS_GEMINI_CACHE). Guarda la respuesta ya validada del modelo (JSON) para no volver a llamar a la API cuando nada ha
cambiado. Clave de cada fila:

    writing_id · kind (símbolo, personaje, resonancia) · subject (ficha, o ficha:capítulo-final) · model ·
    text_sha (SHA-256 del texto íntegro enviado) · context_sha (SHA-256 del contexto de fichas: nombres, alias, notas)

Si cambia una palabra del capítulo, el modelo, las notas o las fichas vecinas, la clave es otra y se vuelve a preguntar;
«Reanalizar» (force) ignora la caché y la reescribe. Esta capa nunca toca las tablas del Atlas: solo guarda lecturas.
"""
import hashlib
import json
import os
import sqlite3
import threading
from datetime import datetime, timezone

_LOCK = threading.Lock()
SCHEMA = """CREATE TABLE IF NOT EXISTS gemini_cache (
    writing_id INTEGER NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, model TEXT NOT NULL,
    text_sha TEXT NOT NULL, context_sha TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (writing_id, kind, subject, model, text_sha, context_sha))"""


def sha(value):
    """SHA-256 hex of a text, or of any JSON-able value (stable key order)."""
    if not isinstance(value, str):
        value = json.dumps(value, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def path():
    explicit = (os.environ.get("ATLAS_GEMINI_CACHE") or "").strip()
    if explicit:
        return explicit
    base = os.environ.get("BOOKTRACKER_DATA_DIR") or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data")
    os.makedirs(base, exist_ok=True)
    return os.path.join(base, "atlas_gemini_cache.db")


def _connect():
    conn = sqlite3.connect(path(), timeout=10)
    conn.execute(SCHEMA)
    return conn


def get(writing_id, kind, subject, model, text_sha, context_sha):
    """The cached JSON payload, or None."""
    with _LOCK:
        conn = _connect()
        try:
            row = conn.execute("SELECT payload FROM gemini_cache WHERE writing_id=? AND kind=? AND subject=? AND model=? AND text_sha=? AND context_sha=?",
                               (writing_id, kind, str(subject), model, text_sha, context_sha)).fetchone()
        finally:
            conn.close()
    return json.loads(row[0]) if row else None


def put(writing_id, kind, subject, model, text_sha, context_sha, payload):
    with _LOCK:
        conn = _connect()
        try:
            conn.execute("INSERT OR REPLACE INTO gemini_cache VALUES (?,?,?,?,?,?,?,?)",
                         (writing_id, kind, str(subject), model, text_sha, context_sha, json.dumps(payload, ensure_ascii=False),
                          datetime.now(timezone.utc).isoformat()))
            conn.commit()
        finally:
            conn.close()


def count():
    with _LOCK:
        conn = _connect()
        try:
            return conn.execute("SELECT COUNT(*) FROM gemini_cache").fetchone()[0]
        finally:
            conn.close()
