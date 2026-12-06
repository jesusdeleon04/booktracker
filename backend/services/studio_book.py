"""A Writer's Studio category read as a book: the sheet (defaults + what the author saved) and the
assembled content. Pure data in, plain dicts out; the routes decide who may ask."""
import json

from models import StudioBook, StudioCategory, StudioImage, Writing, db
from services import epub_css
from services.studio_blocks import parse_blocks

MAX_TITLE = 200
MAX_FRONT = 4000  # dedication, epigraph; the preface may be longer
MAX_PREFACE = 20000


def _chapters_saved(row):
    try:
        data = json.loads(row.chapters or "[]") if row else []
    except ValueError:
        data = []
    return [c for c in data if isinstance(c, dict) and isinstance(c.get("writingId"), int)]


def chapter_list(user_id, category_id, row=None):
    """[(Writing, included)] in the author's order. Saved order first (writings that left the category
    are ignored); writings new to the category follow in the personal order, included."""
    writings = Writing.query.filter_by(user_id=user_id, category_id=category_id).order_by(Writing.position, Writing.id).all()
    by_id = {w.id: w for w in writings}
    out, seen = [], set()
    for c in _chapters_saved(row):
        w = by_id.get(c["writingId"])
        if w and w.id not in seen:
            out.append((w, bool(c.get("included", True))))
            seen.add(w.id)
    for w in writings:
        if w.id not in seen:
            out.append((w, True))
    return out


def sheet(user, category, author_default=""):
    row = StudioBook.query.filter_by(user_id=user.id, category_id=category.id).first()
    cover = db.session.get(StudioImage, row.cover_image_id) if row and row.cover_image_id else None
    return {
        "categoryId": category.id,
        "title": (row.title if row and row.title else category.name),
        "subtitle": row.subtitle if row else "",
        "author": (row.author if row and row.author else author_default),
        "dedication": row.dedication if row else "",
        "epigraph": row.epigraph if row else "",
        "preface": row.preface if row else "",
        "cover": {"id": cover.id, "token": cover.token, "url": f"/api/studio/media/{cover.token}"} if cover else None,
        "edition": epub_css.get_edition(row.edition if row else None)["id"],
        "version": row.version if row else 0,
        "saved": row is not None,
        "chapters": [
            {"writingId": w.id, "title": w.title or "", "words": w.word_count or 0, "included": inc}
            for w, inc in chapter_list(user.id, category.id, row)
        ],
    }


def assemble(user, category, author_default=""):
    """The book as the reader draws it: front matter + chapters with their blocks."""
    row = StudioBook.query.filter_by(user_id=user.id, category_id=category.id).first()
    s = sheet(user, category, author_default)
    chapters = []
    for w, inc in chapter_list(user.id, category.id, row):
        if not inc:
            continue
        blocks = []
        for b in parse_blocks(w.content or ""):
            if b["type"] == "image":
                blocks.append({"type": "image", "token": b["token"], "src": f"/api/studio/media/{b['token']}", "caption": b["caption"], "alt": b["caption"]})
            elif b["type"] == "audio":
                blocks.append({"type": "audio", "token": b["token"], "src": f"/api/studio/audio/{b['token']}", "title": b["title"]})
            else:
                blocks.append(b)
        chapters.append({"id": f"w{w.id}", "writingId": w.id, "title": w.title or "Sin título", "blocks": blocks})
    return {
        "title": s["title"],
        "subtitle": s["subtitle"],
        "author": s["author"],
        "edition": s["edition"],
        "front": {"cover": s["cover"], "dedication": s["dedication"], "epigraph": s["epigraph"], "preface": s["preface"]},
        "chapters": chapters,
    }


def _clip(value, limit):
    return str(value or "").replace("\r\n", "\n").strip()[:limit]


def save(user, category, data):
    """Validate and store the sheet. Returns (row, error message or None)."""
    from routes.studio import _valid_image  # same ownership rule as the writings' covers

    row = StudioBook.query.filter_by(user_id=user.id, category_id=category.id).first()
    current = row.version if row else 0
    if data.get("baseVersion") is not None and int(data["baseVersion"]) != current:
        return None, "conflict"
    if data.get("edition") and data["edition"] not in epub_css.EDITIONS:
        return None, "La edición elegida no existe."
    cover_id = None
    if data.get("coverImageId"):
        img = _valid_image(user, data["coverImageId"])
        if not img:
            return None, "La portada elegida no es una de tus imágenes."
        cover_id = img.id
    valid = {w.id for w in Writing.query.filter_by(user_id=user.id, category_id=category.id).all()}
    chapters, seen = [], set()
    for c in data.get("chapters") or []:
        wid = c.get("writingId") if isinstance(c, dict) else None
        if not isinstance(wid, int) or wid not in valid:
            return None, "Algún capítulo no pertenece a esta categoría."
        if wid not in seen:
            seen.add(wid)
            chapters.append({"writingId": wid, "included": bool(c.get("included", True))})
    if row is None:
        row = StudioBook(user_id=user.id, category_id=category.id, version=0)
        db.session.add(row)
    row.title = _clip(data.get("title"), MAX_TITLE)
    row.subtitle = _clip(data.get("subtitle"), MAX_TITLE)
    row.author = _clip(data.get("author"), 120)
    row.dedication = _clip(data.get("dedication"), MAX_FRONT)
    row.epigraph = _clip(data.get("epigraph"), MAX_FRONT)
    row.preface = _clip(data.get("preface"), MAX_PREFACE)
    row.cover_image_id = cover_id
    row.edition = data.get("edition") or "clasica"
    row.chapters = json.dumps(chapters)
    row.version = current + 1
    from datetime import datetime

    row.updated_at = datetime.utcnow()
    db.session.commit()
    return row, None


def export_books(user):
    out = []
    for b in StudioBook.query.filter_by(user_id=user.id).order_by(StudioBook.id).all():
        out.append({
            "categoryId": b.category_id, "title": b.title, "subtitle": b.subtitle, "author": b.author,
            "dedication": b.dedication, "epigraph": b.epigraph, "preface": b.preface,
            "coverImageId": b.cover_image_id, "edition": b.edition, "chapters": _chapters_saved(b),
        })
    return out


def import_books(user, entries, cat_map, img_map, writing_map):
    for e in entries or []:
        cat_id = cat_map.get(e.get("categoryId"))
        if not cat_id or StudioBook.query.filter_by(user_id=user.id, category_id=cat_id).first():
            continue
        chapters = [
            {"writingId": writing_map[c["writingId"]], "included": bool(c.get("included", True))}
            for c in e.get("chapters") or [] if isinstance(c, dict) and c.get("writingId") in writing_map
        ]
        edition = e.get("edition") if e.get("edition") in epub_css.EDITIONS else "clasica"
        db.session.add(StudioBook(
            user_id=user.id, category_id=cat_id, title=_clip(e.get("title"), MAX_TITLE), subtitle=_clip(e.get("subtitle"), MAX_TITLE),
            author=_clip(e.get("author"), 120), dedication=_clip(e.get("dedication"), MAX_FRONT), epigraph=_clip(e.get("epigraph"), MAX_FRONT),
            preface=_clip(e.get("preface"), MAX_PREFACE), cover_image_id=img_map.get(e.get("coverImageId")), edition=edition,
            chapters=json.dumps(chapters), version=1,
        ))
