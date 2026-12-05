"""
Project Gutenberg: books of verse, read poem by poem.

The list of books ships with the app (`catalogs/gutenberg_catalog.json`, built
from Gutenberg's own catalog feed and already restricted to what may be used
from Colombia). A book's text is fetched only when someone opens it, from an
official mirror (the main site is for people, not programs), cached, and split
into poems by `gutenberg_parser`. Gutendex is not used: it didn't answer, and
its author asks heavy users to host their own copy.
"""
import json
import os
import threading
from collections import OrderedDict

from .. import http_client
from ..http_client import SourceUnavailable
from . import curated, gutenberg_parser
from .gutenberg_parser import Restricted
from .wikidata import fold

MIRROR = "https://gutenberg.pglaf.org"
LICENSE_URL = "https://www.gutenberg.org/license"
MONTH = 30 * 24 * 3600
CATALOG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "catalogs", "gutenberg_catalog.json")
# The notice Project Gutenberg's licence asks to show with its ebooks (paragraph 1.E.1).
NOTICE = ("This eBook is for the use of anyone anywhere in the United States and most other parts of the world at no "
          "cost and with almost no restrictions whatsoever. You may copy it, give it away or re-use it under the terms "
          "of the Project Gutenberg License included with this eBook or online at www.gutenberg.org. If you are not "
          "located in the United States, you will have to check the laws of the country where you are located before "
          "using this eBook.")

_catalog = None
_books = OrderedDict()  # id -> (poems, facts)
_lock = threading.Lock()


def catalog():
    """{id: {id, title, author, qid, birth, death, lang, translator, translatorDeath, countries}}"""
    global _catalog
    if _catalog is None:
        try:
            with open(CATALOG, encoding="utf-8") as fh:
                data = json.load(fh)
        except (OSError, ValueError):
            data = {"columns": [], "books": [], "countries": {}}
        countries = data.get("countries") or {}
        _catalog = {}
        for row in data["books"]:
            book = dict(zip(data["columns"], row))
            book["countries"] = countries.get(book.get("qid")) or curated.countries_of(book.get("qid"))
            _catalog[book["id"]] = book
    return _catalog


def landing_url(book_id):
    return f"https://www.gutenberg.org/ebooks/{int(book_id)}"


def find(q="", lang=None, qid=None):
    """Books of the catalog by words of the title or author, language or author."""
    words = fold(q).split()
    out = []
    for book in catalog().values():
        if lang and book["lang"] != lang:
            continue
        if qid and book["qid"] != qid:
            continue
        if words:
            haystack = fold(f"{book['title']} {book['author']}")
            if not all(w in haystack for w in words):
                continue
        out.append(book)
    out.sort(key=lambda b: (b["lang"] != "es", fold(b["author"]), fold(b["title"])))
    return out


def _download(book_id):
    base = f"{MIRROR}/cache/epub/{int(book_id)}/pg{int(book_id)}"
    html = http_client.get_text(f"{base}-images.html", ttl=MONTH)
    if html:
        poems, facts = gutenberg_parser.parse_html(html)
        if len(poems) >= 3:
            return poems, facts
    text = http_client.get_text(f"{base}.txt", ttl=MONTH)
    if text:
        return gutenberg_parser.parse_text(text)
    if html:
        return poems, facts
    return None


def read(book_id):
    """(poems, facts) of a catalogued book; None if unknown or without a text.
    Raises SourceUnavailable, or Restricted when its text may not be used."""
    book = catalog().get(book_id)
    if not book:
        return None
    with _lock:
        if book_id in _books:
            _books.move_to_end(book_id)
            return _books[book_id]
    found = _download(book_id)
    if not found:
        return None
    if found[1].get("translator") and not book.get("translator"):
        raise Restricted("El libro declara una traducción que el catálogo no recoge.")
    with _lock:
        _books[book_id] = found
        while len(_books) > 6:  # whole books are large: keep only a few in memory
            _books.popitem(last=False)
    return found


__all__ = ["LICENSE_URL", "NOTICE", "Restricted", "SourceUnavailable", "catalog", "find", "landing_url", "read"]
