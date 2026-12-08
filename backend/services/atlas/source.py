"""Atlas narrativo · reading a book as the Atlas sees it (Fase 3). Reads the database, never writes.

The reading order is the book's own (services/studio_book.entries): the tree of `book_items` when the
book has one, else the legacy `chapters` list; own writings and guests; own writings without a place go
at the end. Writings in the trash are not read: they are listed apart (`trashed`). The text of each
writing has its media lines blanked (same length), so every offset is an offset into the stored text.

Importing this module loads `models`: it is NOT imported from services/atlas/__init__.py.
"""
from models import StudioBook, Writing
from services import studio_book

from .text import blank_media, content_hash, word_count

POEM_KINDS = ("poema", "poesia", "poesía", "verso")
POEM_BOOKS = ("poemario", "poesia", "poesía")


def _depths(user_id, book_id):
    rows = studio_book.item_rows(user_id, book_id)
    kids = studio_book._children_map(rows)
    return {r.id: d for r, d in studio_book._walk(kids)}


def read_book(user_id, book_id, with_text=True):
    """{'chapters': [...], 'trashed': [writing ids], 'poetry_book': bool} in reading order.

    Each chapter: writing_id, item_id, depth, index, title, kind, version, hash, included, guest, words, poem,
    and (with_text) text = the stored content with media lines blanked.
    """
    sheet = StudioBook.query.filter_by(user_id=user_id, category_id=book_id).first()
    poetry_book = bool(sheet and (sheet.kind or "").strip().lower() in POEM_BOOKS)
    depths = _depths(user_id, book_id)
    chapters = []
    for i, e in enumerate(studio_book.entries(user_id, book_id, sheet)):
        w, item = e["writing"], e["item"]
        raw = w.content or ""
        text = blank_media(raw)
        kind = (w.kind or "").strip().lower()
        ch = {"writing_id": w.id, "item_id": item.id if item is not None else None,
              "depth": depths.get(item.id, 1) if item is not None else 1, "index": i, "title": w.title or "",
              "kind": kind, "version": w.version or 1, "hash": content_hash(raw), "included": bool(e["included"]),
              "guest": bool(e["guest"]), "words": word_count(text), "poem": kind in POEM_KINDS or poetry_book}
        if with_text:
            ch["text"] = text
        chapters.append(ch)
    trashed = [wid for (wid,) in Writing.query.execution_options(include_trashed=True)
               .filter(Writing.user_id == user_id, Writing.category_id == book_id, Writing.deleted_at.isnot(None))
               .with_entities(Writing.id).all()]
    return {"chapters": chapters, "trashed": trashed, "poetry_book": poetry_book}


def chapter_text(user_id, writing_id):
    """The blanked text of one writing (None if it is not this person's or is in the trash)."""
    w = Writing.query.filter_by(id=writing_id, user_id=user_id).first()
    return blank_media(w.content or "") if w else None
