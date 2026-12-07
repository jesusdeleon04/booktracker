"""Frozen copies of Writer's Studio books for the Tertulia (published books and gifts).

`freeze` copies the assembled book (sheet, chapters, blocks, cover) and every picture and audio it
uses into a `BookCopy`, giving the media new unguessable tokens. From then on the copy depends on
nothing of the author's studio. Readers get it through `read_payload`, whose media URLs go through
routes that check the reader's right to read; `epub_for` builds the EPUB from the copy.
"""
import hashlib
import json
import os
import secrets

from models import StudioImage, db
from services import book_look, epub_builder, studio_book
from social_models import BookEdition, BookCopy, BookCopyMedia

MAX_TEXT_CHARS = 2_000_000


class CopyError(ValueError):
    """A book that cannot be frozen; `status` is the HTTP status to answer with."""

    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def _token():
    return secrets.token_hex(16)


def freeze(user, category, author_default, load_media, copy=None):
    """Make (or refill, when `copy` is given) the frozen copy of `category`'s book.

    `load_media(kind, token)` -> (bytes, mime_or_ext) | None reads from the author's studio."""
    book = studio_book.assemble(user, category, author_default)
    if not book["chapters"]:
        raise CopyError("Este libro todavía no tiene capítulos: incluye al menos un escrito.", 422)
    chars = sum(len(b.get("text", "")) for ch in book["chapters"] for b in ch["blocks"])
    if chars > MAX_TEXT_CHARS:
        raise CopyError("El libro es demasiado largo para publicarlo o enviarlo.", 413)

    new_media, mapping, total = [], {}, 0

    def copy_media(kind, token):
        nonlocal total
        if (kind, token) in mapping:
            return mapping[(kind, token)]
        got = load_media(kind, token)
        if not got:
            mapping[(kind, token)] = None
            return None
        data, what = got
        total += len(data)
        if total > epub_builder.MAX_MEDIA_BYTES:
            raise CopyError(
                f"Las imágenes y los audios del libro pesan más de {epub_builder.MAX_MEDIA_BYTES // 1024 // 1024} MB. Quita alguno o excluye capítulos.", 413)
        fresh = _token()
        row = BookCopyMedia(token=fresh, kind=kind, size_bytes=len(data), data=data)
        if kind == "image":
            row.mime = what if what in epub_builder.IMAGE_EXT else "image/jpeg"
        else:
            row.ext = what if what in epub_builder.AUDIO_MIME else "mp3"
            row.mime = epub_builder.AUDIO_MIME[row.ext]
        new_media.append((token, row))
        mapping[(kind, token)] = fresh
        return fresh

    chapters, words = [], 0
    for ch in book["chapters"]:
        blocks = []
        for b in ch["blocks"]:
            if b["type"] == "text":
                words += len(b["text"].split())
                blocks.append({k: b[k] for k in ("type", "text", "rich") if k in b})
            elif b["type"] == "break":
                blocks.append({"type": "break", "text": ""})
            else:
                fresh = copy_media(b["type"], b["token"])
                if not fresh:
                    continue  # a media file that is gone from the library is simply left out
                key = "caption" if b["type"] == "image" else "title"
                blocks.append({"type": b["type"], "token": fresh, key: b.get(key, "")})
        frozen = {"id": ch["id"], "title": ch["title"], "blocks": blocks}
        for key in ("parts", "depth", "date"):
            if ch.get(key):
                frozen[key] = ch[key]
        chapters.append(frozen)

    cover_data = cover_mime = cover_w = cover_h = None
    cover = book["front"].get("cover")
    if cover:
        img = StudioImage.query.filter_by(user_id=user.id, token=cover["token"]).first()
        got = load_media("image", cover["token"]) if img else None
        if got:
            cover_data, cover_mime, cover_w, cover_h = got[0], img.mime, img.width, img.height
            total += len(cover_data)

    look = book_look.snapshot(user, category)
    if copy is None:
        copy = BookCopy(owner_id=user.id, title="")
        db.session.add(copy)
    else:
        BookCopyMedia.query.filter_by(copy_id=copy.id).delete(synchronize_session=False)
    copy.title = (book["title"] or "Sin título")[:300]
    copy.subtitle = book["subtitle"] or ""
    copy.author_name = (book["author"] or "")[:200]
    copy.dedication = book["front"]["dedication"] or ""
    copy.epigraph = book["front"]["epigraph"] or ""
    copy.preface = book["front"]["preface"] or ""
    copy.edition = book["edition"]
    copy.chapters = chapters
    copy.cover_data, copy.cover_mime, copy.cover_width, copy.cover_height = cover_data, cover_mime, cover_w, cover_h
    copy.look = look
    copy.design = book.get("design") or None
    kept = {k: v for k, v in (book.get("meta") or {}).items() if k not in ("goal", "dailyGoal", "today", "notes", "ideas", "sources", "printSources")}  # the author's own aims never travel
    pieces = {"front": book["front"].get("items") or [], "back": (book.get("back") or {}).get("items") or []}
    kept.update({k: v for k, v in pieces.items() if v})
    copy.meta = kept or None
    copy.word_count, copy.chapter_count, copy.media_bytes = words, len(chapters), total
    db.session.flush()
    for _, row in new_media:
        row.copy_id = copy.id
        db.session.add(row)
    return copy


def _chapters(copy):
    value = copy.chapters
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            value = []
    return value or []


def read_payload(copy, base):
    """The book as the reader draws it. `base` is the route prefix that serves this copy's media."""
    chapters = []
    for ch in _chapters(copy):
        blocks = []
        for b in ch["blocks"]:
            if b["type"] == "image":
                blocks.append({"type": "image", "token": b["token"], "src": f"{base}/media/{b['token']}",
                               "caption": b.get("caption", ""), "alt": b.get("caption", "")})
            elif b["type"] == "audio":
                blocks.append({"type": "audio", "token": b["token"], "src": f"{base}/media/{b['token']}", "title": b.get("title", "")})
            else:
                blocks.append(b)
        out = {"id": ch["id"], "title": ch["title"], "blocks": blocks}
        for key in ("parts", "depth", "date"):
            if ch.get(key):
                out[key] = ch[key]
        chapters.append(out)
    design = _dict(copy.design)
    meta = _dict(copy.meta)
    front_items, back_items = meta.pop("front", []), meta.pop("back", [])
    cover = {"url": f"{base}/cover", "width": copy.cover_width, "height": copy.cover_height} if copy.cover_data else None
    return {
        "title": copy.title, "subtitle": copy.subtitle or "", "author": copy.author_name or "", "edition": copy.edition,
        "front": {"cover": {"token": "cover", "url": f"{base}/cover"} if cover else None,
                  "dedication": copy.dedication or "", "epigraph": copy.epigraph or "", "preface": copy.preface or "",
                  "items": front_items},
        "back": {"items": back_items},
        "design": design,
        "meta": meta,
        "chapters": chapters,
        "wordCount": copy.word_count, "chapterCount": copy.chapter_count,
        "look": book_look.clean(_look_value(copy)),
    }


def _dict(value):
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            value = None
    return dict(value) if isinstance(value, dict) else {}


def _look_value(copy):
    value = copy.look
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            value = None
    return value


def media_for(copy, token):
    return BookCopyMedia.query.filter_by(copy_id=copy.id, token=token).first()


def delete_if_orphan(copy_id):
    """Drop a copy that no publication and no gift keeps."""
    from social_models import BookGift, PublishedBook

    if copy_id is None:
        return
    if (PublishedBook.query.filter_by(copy_id=copy_id).first() or BookGift.query.filter_by(copy_id=copy_id).first()
            or BookEdition.query.filter_by(copy_id=copy_id).first()):
        return
    copy = db.session.get(BookCopy, copy_id)
    if copy:
        db.session.delete(copy)


def _loader(copy):
    cache = {}

    def load(kind, token):
        if token == "cover":
            return (bytes(copy.cover_data), copy.cover_mime) if copy.cover_data else None
        row = cache.get(token) or media_for(copy, token)
        if not row:
            return None
        cache[token] = row
        return (bytes(row.data), row.mime if kind == "image" else row.ext)

    return load


def epub_path(copy):
    media = [f"{m.token}:{m.size_bytes}" for m in BookCopyMedia.query.filter_by(copy_id=copy.id).all()]
    cover = hashlib.sha256(bytes(copy.cover_data)).hexdigest()[:16] if copy.cover_data else ""
    book = read_payload(copy, "/x")
    key = epub_builder.cache_key({"book": book, "cover": cover}, media)
    return os.path.join(epub_builder.CACHE_ROOT, "copies", f"{copy.id}-{key}.epub")


def epub_for(copy):
    """Path of the EPUB for this copy (built once per content)."""
    path = epub_path(copy)
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        book = read_payload(copy, "/x")
        epub_builder.build_epub(book, _loader(copy), path, identifier=None)
        prefix = f"{copy.id}-"
        for name in os.listdir(os.path.dirname(path)):
            if name.startswith(prefix) and os.path.join(os.path.dirname(path), name) != path:
                try:
                    os.remove(os.path.join(os.path.dirname(path), name))
                except OSError:
                    pass
    return path
