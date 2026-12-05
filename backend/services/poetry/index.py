"""
Local index of the poems the app has already seen or downloaded, so search and
browsing don't always need the network. A small SQLite file in the data folder:
a cache, safe to delete.

The text (and first line) is kept only when the poem is free in every
jurisdiction; otherwise the row is a bibliographic reference. The same poem
found in two sources shows up once (author + first verse).
"""
import hashlib
import os
import sqlite3
import threading
import time

import config

from . import forms, rights
from .wikidata import fold

_lock = threading.Lock()
_ready = set()
_COLUMNS = ("id", "dedupe", "source", "source_name", "lang", "title", "title_f", "author", "author_f", "author_qid",
            "birth", "death", "translator", "translator_death", "is_translation", "pub_year", "max_term", "license",
            "license_url", "collection", "countries", "linecount", "form", "first_line", "text", "text_f", "co_only",
            "added")


def path():
    return os.path.join(config.DATA_DIR, "poetry_index.db")


def _connect():
    conn = sqlite3.connect(path(), timeout=10)
    conn.row_factory = sqlite3.Row
    if path() not in _ready:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute(f"CREATE TABLE IF NOT EXISTS poems ({', '.join(_COLUMNS)}, PRIMARY KEY (id))")
        conn.execute("CREATE INDEX IF NOT EXISTS poems_dedupe ON poems (dedupe)")
        conn.commit()
        _ready.add(path())
    return conn


def dedupe_key(author, lines):
    """The same poem across sources: surname of the author + its first verse."""
    first = next((l for l in lines or [] if l.strip()), "")
    words = fold(author).split()
    return hashlib.sha1(f"{words[-1] if words else ''}|{fold(first)[:60]}".encode("utf-8")).hexdigest()


def entry(*, pid, source, source_name, lang, title, lines, author, translator=None, universal=False, **facts):
    """A row for `add`. `lines` is always needed (form, dedupe) and only stored when `universal`."""
    verses = [l for l in lines or [] if l.strip()]
    if not verses or not author or not author.get("name"):
        return None
    return {
        "id": pid, "dedupe": dedupe_key(author["name"], verses), "source": source, "source_name": source_name,
        "lang": lang, "title": title, "title_f": fold(title), "author": author["name"],
        "author_f": fold(author["name"]), "author_qid": author.get("qid"), "birth": author.get("birthYear"),
        "death": author.get("deathYear"), "translator": (translator or {}).get("name"),
        "translator_death": (translator or {}).get("deathYear"), "is_translation": int(bool(facts.get("is_translation"))),
        "pub_year": facts.get("pub_year"), "max_term": facts.get("max_term"), "license": facts.get("license"),
        "license_url": facts.get("license_url"), "collection": facts.get("collection"),
        "countries": "|".join(facts.get("countries") or []), "linecount": len(verses),
        "form": forms.detect(lines, lang), "first_line": verses[0].strip() if universal else None,
        "text": "\n".join(lines) if universal else None, "text_f": fold(" ".join(verses))[:20000] if universal else None,
        "co_only": int(bool(facts.get("co_only"))), "added": time.time(),
    }


def add(rows):
    rows = [r for r in rows if r]
    if not rows:
        return
    marks = ", ".join("?" for _ in _COLUMNS)
    try:
        with _lock, _connect() as conn:
            conn.executemany(f"INSERT OR REPLACE INTO poems ({', '.join(_COLUMNS)}) VALUES ({marks})",
                             [[r[c] for c in _COLUMNS] for r in rows])
        conn.close()
    except sqlite3.Error as exc:  # the index is a convenience: never break a request
        print(f"[poetry index] no se pudo guardar: {exc}")


def classify(row, jurisdiction):
    """Rights of a stored row for one reader. Sources added in phase 2 must also be free in Colombia."""
    def run(j):
        return rights.classify(
            author_name=row["author"], author_death=row["death"], translator_name=row["translator"],
            translator_death=row["translator_death"], is_translation=bool(row["is_translation"]),
            pub_year=row["pub_year"], source_declares_pd=True, source_max_term=row["max_term"],
            license_name=row["license"], license_url=row["license_url"], jurisdiction=j)

    result = run(jurisdiction)
    if row["co_only"] and result["allowsFullText"]:
        colombia = run("co")
        if not colombia["allowsFullText"]:
            return colombia
    return result


def _floruit(row):
    if row["birth"] is not None:
        return row["birth"] + 30
    return row["death"] - 10 if row["death"] is not None else None


def search(q="", *, lang=None, form=None, years=None, country=None, authors=None, jurisdiction="intl", offset=0,
           limit=12):
    """(rows with their rights, total). `years` is an era range, `authors` a set of QIDs."""
    where, args = [], []
    if q.strip():
        like = f"%{fold(q)}%"
        where.append("(title_f LIKE ? OR author_f LIKE ? OR text_f LIKE ?)")
        args += [like, like, like]
    for column, value in (("lang", lang), ("form", form)):
        if value:
            where.append(f"{column} = ?")
            args.append(value)
    if country:
        where.append("('|' || countries || '|') LIKE ?")
        args.append(f"%|{country}|%")
    sql = "SELECT * FROM poems" + (" WHERE " + " AND ".join(where) if where else "") + \
          " ORDER BY (text IS NULL), author_f, title_f, id"
    try:
        conn = _connect()
        rows = conn.execute(sql, args).fetchall()
        conn.close()
    except sqlite3.Error:
        return [], 0
    seen, out = set(), []
    for row in rows:
        if row["dedupe"] in seen:
            continue
        if years and not (_floruit(row) is not None and years[0] <= _floruit(row) <= years[1]):
            continue
        if authors is not None and row["author_qid"] not in authors:
            continue
        seen.add(row["dedupe"])
        out.append(row)
    return [(dict(r), classify(r, jurisdiction)) for r in out[offset : offset + limit]], len(out)


def countries():
    try:
        conn = _connect()
        rows = conn.execute("SELECT DISTINCT countries FROM poems WHERE countries != ''").fetchall()
        conn.close()
    except sqlite3.Error:
        return []
    return sorted({c for r in rows for c in r[0].split("|") if c})
