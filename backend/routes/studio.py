"""
Writer's Studio API: the user's own writings, their books and an image
library for covers.

A book is what the database calls a category (`studio_categories`, same id): creating a book creates
a category and the writings of the book are its chapters. The person never reads "categoría": every
message says "libro". Writings with no book are the "sueltos" (`category_id` NULL). The routes under
`/api/studio/categories` keep working; `/api/studio/books` are their twins.

Text lives in SQLite (studio_writings); images are stored as files under
<data dir>/uploads/studio and referenced from studio_images. Writes use an
integer `version` for optimistic concurrency so two open tabs can't silently
overwrite each other.
"""
import base64
import json
import os
import re
import uuid
from datetime import datetime

from flask import Blueprint, Response, request, send_from_directory

import config
from models import BookItem, StudioBook, StudioCategory, StudioImage, Writing, db, WritingSnapshot
from social_models import BookEdition
from services import book_copies
from services.atlas_media import atlas_notes_using
from services import signals, thumbs
from services.studio_book import export_books, import_books, shelf
from services.studio_blocks import clean_rich, count_words, media_tokens, remap_tokens, strip_media
from services.serializers import iso
from services import trash
from services.users import current_user

from .common import fail, ok

bp = Blueprint("studio", __name__)

UPLOAD_DIR = os.path.join(config.DATA_DIR, "uploads", "studio")
os.makedirs(UPLOAD_DIR, exist_ok=True)
MAX_IMAGE_BYTES = 12 * 1024 * 1024

# The books a brand-new account starts with. They are ordinary books: rename them, delete them.
# (Accounts created before this had ten; those books stay as they are.)
FACTORY_BOOKS = [
    ("Poesía", "#B07A9E"),
    ("Pensamientos", "#93ABD4"),
    ("Reflexiones", "#A1B47F"),
    ("Relatos", "#E9A34F"),
]
WRITING_STATUSES = ("draft", "revised", "final")
MAX_TAGS = 20

_WORD_RE = re.compile(r"\S+")


# ─── helpers ─────────────────────────────────────────────────────────────────


def ensure_categories(user):
    """Seed the factory books for an account that has nothing at all: no books, no writings, no sheets.
    (Known edge: someone who deletes every book while owning no writings is seeded again.)"""
    if StudioCategory.query.filter_by(user_id=user.id).first() is not None:
        return
    if Writing.query.filter_by(user_id=user.id).first() is not None or StudioBook.query.filter_by(user_id=user.id).first() is not None:
        return
    for i, (name, color) in enumerate(FACTORY_BOOKS):
        db.session.add(StudioCategory(user_id=user.id, name=name, color=color, position=i))
    db.session.commit()


def _categories(user):
    ensure_categories(user)
    return StudioCategory.query.filter_by(user_id=user.id).order_by(StudioCategory.position, StudioCategory.id).all()


def _category_dict(c, counts):
    return {"id": c.id, "name": c.name, "color": c.color or "#8C7964", "position": c.position, "count": counts.get(c.id, 0)}


def _clean_kind(value):
    return re.sub(r"\s+", " ", str(value or "").strip())[:24] or None


def _clean_tags(value):
    """A list of short labels (JSON text) or None. Duplicates (ignoring case) and empties are dropped."""
    if not isinstance(value, list):
        return None
    out, seen = [], set()
    for tag in value:
        tag = re.sub(r"\s+", " ", str(tag or "").strip())[:40]
        if tag and tag.lower() not in seen:
            seen.add(tag.lower())
            out.append(tag)
    return json.dumps(out[:MAX_TAGS], ensure_ascii=False) if out else None


def _tags_list(w):
    try:
        value = json.loads(w.tags) if w.tags else []
    except ValueError:
        return []
    return [t for t in value if isinstance(t, str)] if isinstance(value, list) else []


def _image_dict(img):
    if img is None:
        return None
    return {
        "id": img.id,
        "token": img.token,  # what a marker line inside a writing refers to
        # Images are shown with <img>, which can't send a login header: they use an
        # unguessable per-image URL instead (older local files keep the id URL).
        "url": f"/api/studio/media/{img.token}" if img.token else f"/api/studio/images/{img.id}/file",
        "width": img.width,
        "height": img.height,
        "createdAt": iso(img.created_at),
    }


def _excerpt(text, length=600):
    text = strip_media(text).strip()
    return text[:length]


def _clean_inspiration(value):
    """A reference to a poem of the poetry library: ids, title, author and link only.
    Never the poem itself (copies of the text are up to the writer and the rights)."""
    if not isinstance(value, dict):
        return None
    poem_id = str(value.get("poemId") or "")[:300]
    url = str(value.get("url") or "")[:600]
    if not re.fullmatch(r"(ws|pdb|pg)\.[a-z]{2}\.[A-Za-z0-9_-]+", poem_id) or not url.startswith("https://"):
        return None
    return json.dumps({
        "poemId": poem_id,
        "title": str(value.get("title") or "")[:300],
        "author": str(value.get("author") or "")[:200],
        "source": str(value.get("source") or "")[:120],
        "url": url,
        "rights": str(value.get("rights") or "")[:80],
        "kind": "reflection" if value.get("kind") == "reflection" else "inspired",
    }, ensure_ascii=False)


def _inspiration_dict(w):
    try:
        return json.loads(w.inspiration) if w.inspiration else None
    except ValueError:
        return None


def _summary(w, images=None):
    img = (images or {}).get(w.cover_image_id) if w.cover_image_id else None
    if w.cover_image_id and img is None and images is None:
        img = db.session.get(StudioImage, w.cover_image_id)
    return {
        "id": w.id,
        "title": w.title or "",
        "description": w.description or "",
        "categoryId": w.category_id,
        "bookId": w.category_id,  # the same number: the book is the category
        "kind": w.kind or "",
        "tags": _tags_list(w),
        "status": w.status if w.status in WRITING_STATUSES else "draft",
        "cover": _image_dict(img),
        "excerpt": _excerpt(w.content),
        "wordCount": w.word_count or 0,
        "charCount": w.char_count or 0,
        "position": w.position or 0,
        "version": w.version,
        "createdAt": iso(w.created_at),
        "updatedAt": iso(w.updated_at),
        "lastWrittenAt": iso(w.last_written_at),
        "inspiration": _inspiration_dict(w),
    }


def _full(w):
    data = _summary(w)
    data.update({"content": w.content or "", "contentRich": w.content_rich, "caret": w.caret or 0, "scroll": w.scroll or 0.0})
    return data


def _get_writing(writing_id):
    return Writing.query.filter_by(id=writing_id, user_id=current_user().id).first()


def _valid_category(user, category_id):
    if category_id in (None, ""):
        return None
    return StudioCategory.query.filter_by(id=category_id, user_id=user.id).first()


def _valid_image(user, image_id):
    if image_id in (None, ""):
        return None
    return StudioImage.query.filter_by(id=image_id, user_id=user.id).first()


def _ref(data):
    """('present', value) for `bookId` or its older name `categoryId`; ('absent', None) when neither came."""
    for key in ("bookId", "categoryId"):
        if key in data:
            return True, data.get(key)
    return False, None


def _apply_text(w, content):
    w.content = content
    plain = strip_media(content)  # an image or an audio is a marker line: only the text counts
    w.word_count = count_words(content)
    w.char_count = len(plain)


# ─── overview ────────────────────────────────────────────────────────────────


@bp.get("/api/studio")
def studio_overview():
    user = current_user()
    cats = _categories(user)
    writings = Writing.query.filter_by(user_id=user.id).all()
    image_ids = {w.cover_image_id for w in writings if w.cover_image_id}
    images = {i.id: i for i in StudioImage.query.filter(StudioImage.id.in_(image_ids)).all()} if image_ids else {}
    counts = {}
    for w in writings:
        counts[w.category_id] = counts.get(w.category_id, 0) + 1
    resume = None
    if writings:
        last = max(writings, key=lambda w: w.last_written_at or w.updated_at or datetime.min)
        if strip_media(last.content).strip():
            caret = max(0, min(last.caret or len(last.content), len(last.content)))
            before = strip_media(last.content[:caret])
            resume = {"id": last.id, "before": before[-260:], "atEnd": caret >= len(last.content.rstrip())}
    return ok({
        "writings": [_summary(w, images) for w in writings],
        "categories": [_category_dict(c, counts) for c in cats],
        "books": shelf(user, cats),
        "loose": counts.get(None, 0),
        "resume": resume,
        "totals": {"writings": len(writings), "words": sum(w.word_count or 0 for w in writings)},
    })


# ─── writings ────────────────────────────────────────────────────────────────


@bp.get("/api/studio/writings/<int:writing_id>")
def get_writing(writing_id):
    w = _get_writing(writing_id)
    if not w:
        return fail("Escrito no encontrado.", 404)
    return ok(_full(w))


@bp.post("/api/studio/writings")
def create_writing():
    user = current_user()
    data = request.get_json(silent=True) or {}
    ensure_categories(user)  # the first thing an empty account does still finds its factory books
    client_key = str(data.get("clientKey") or "")[:64] or None
    if client_key:
        # The same draft can only ever become one writing (retries, two tabs…).
        existing = Writing.query.filter_by(user_id=user.id, client_key=client_key).first()
        if existing:
            return ok(_full(existing), 200)
    _, ref = _ref(data)
    category = _valid_category(user, ref)  # none (or not yours) = a loose writing
    status = data.get("status") if data.get("status") in WRITING_STATUSES else "draft"
    now = datetime.utcnow()
    top = db.session.query(db.func.min(Writing.position)).filter(Writing.user_id == user.id).scalar()
    w = Writing(
        user_id=user.id,
        title=(data.get("title") or "").strip()[:300],
        description=(data.get("description") or "").strip()[:600],
        category_id=category.id if category else None,
        kind=_clean_kind(data.get("kind")),
        tags=_clean_tags(data.get("tags")),
        status=status,
        cover_image_id=getattr(_valid_image(user, data.get("coverImageId")), "id", None),
        caret=int(data.get("caret") or 0),
        position=(top or 0) - 1,  # new writings go first in the manual order
        version=1,
        client_key=client_key,
        inspiration=_clean_inspiration(data.get("inspiration")),
        created_at=now,
        updated_at=now,
        last_written_at=now,
    )
    _apply_text(w, data.get("content") or "")
    try:
        w.content_rich = clean_rich(data.get("contentRich"))
    except ValueError as err:
        return fail(str(err))
    db.session.add(w)
    if category is not None and data.get("after") not in (None, ""):
        # written from inside the book: right after the chapter the person was on
        from services.studio_book import place_after

        db.session.flush()
        place_after(user, category, w, data.get("after"))
    inspiration = _inspiration_dict(w)
    if inspiration:  # "Escribir una reflexión" / "Crear un escrito inspirado": title and author only
        signals.record(user.id, "poem", inspiration["poemId"], "reflect",
                       data={"title": inspiration["title"], "author": inspiration["author"]})
    db.session.commit()
    return ok(_full(w), 201)


@bp.patch("/api/studio/writings/<int:writing_id>")
def update_writing(writing_id):
    user = current_user()
    w = _get_writing(writing_id)
    if not w:
        return fail("Escrito no encontrado.", 404)
    data = request.get_json(silent=True) or {}

    changes = {}
    if "title" in data:
        title = (data.get("title") or "").strip()[:300]
        if title != (w.title or ""):
            changes["title"] = title
    if "description" in data:
        desc = (data.get("description") or "").strip()[:600]
        if desc != (w.description or ""):
            changes["description"] = desc
    if "content" in data:
        content = data.get("content") or ""
        if content != (w.content or ""):
            changes["content"] = content
    if "contentRich" in data:  # None turns the formatted sheet off; the text stays
        try:
            rich = clean_rich(data.get("contentRich"))
        except ValueError as err:
            return fail(str(err))
        if rich != w.content_rich:
            changes["content_rich"] = rich
    present, ref = _ref(data)
    if present:
        if ref in (None, ""):  # out of its book: a loose writing
            if w.category_id is not None:
                changes["category_id"] = None
        else:
            cat = _valid_category(user, ref)
            if cat is None:
                return fail("Libro no encontrado.", 404)  # somebody else's or none: the same answer
            if cat.id != w.category_id:
                changes["category_id"] = cat.id
    if "kind" in data:
        kind = _clean_kind(data.get("kind"))
        if kind != w.kind:
            changes["kind"] = kind
    if "tags" in data:
        tags = _clean_tags(data.get("tags"))
        if tags != w.tags:
            changes["tags"] = tags
    if "status" in data:
        if data.get("status") not in WRITING_STATUSES:
            return fail("Estado del escrito no válido.")
        if data["status"] != w.status:
            changes["status"] = data["status"]
    if "coverImageId" in data:
        img_id = data.get("coverImageId")
        if img_id not in (None, ""):
            img = _valid_image(user, img_id)
            if img is None:
                return fail("Imagen no encontrada.")
            img_id = img.id
        else:
            img_id = None
        if img_id != w.cover_image_id:
            changes["cover_image_id"] = img_id
    if "inspiration" in data:
        insp = _clean_inspiration(data.get("inspiration"))
        if insp != w.inspiration:
            changes["inspiration"] = insp

    # `version` tracks the text only (title, description, content). Changing the
    # cover or the category from the library never conflicts with an open editor.
    text_changes = [k for k in changes if k in ("title", "description", "content", "content_rich")]
    base = data.get("baseVersion")
    if text_changes and base is not None and not data.get("force") and int(base) != w.version:
        # Edited elsewhere since this client last saw it: never overwrite silently.
        return fail("Este escrito cambió en otra ventana.", 409, writing=_full(w))

    now = datetime.utcnow()
    if "category_id" in changes:  # it leaves its book: its place in that book's structure goes with it
        _drop_own_items(user, w)
    for key, value in changes.items():
        if key == "content":
            _apply_text(w, value)
            w.last_written_at = now
        else:
            setattr(w, key, value)
    if text_changes:
        w.version = (w.version or 1) + 1
    if changes:
        w.updated_at = now
    if "caret" in data:
        try:
            w.caret = max(0, int(data["caret"]))
        except (TypeError, ValueError):
            pass
    if "scroll" in data:
        try:
            w.scroll = max(0.0, min(1.0, float(data["scroll"])))
        except (TypeError, ValueError):
            pass
    db.session.commit()
    return ok(_summary(w))


def _drop_own_items(user, w):
    """Remove the structure rows that place `w` in the book it belongs to (guest places in other books stay)."""
    if w.category_id is not None:
        BookItem.query.filter_by(user_id=user.id, book_id=w.category_id, writing_id=w.id).delete(synchronize_session=False)


def _books_of(user, w):
    """Every book a writing appears in: its own, and those that hold it as a guest."""
    own_id = w.category_id
    guest_ids = {r.book_id for r in BookItem.query.filter_by(user_id=user.id, writing_id=w.id).all() if r.book_id != own_id}
    ids = ({own_id} if own_id is not None else set()) | guest_ids
    books = {c.id: c for c in StudioCategory.query.filter(StudioCategory.user_id == user.id, StudioCategory.id.in_(ids or [0])).all()}
    return [{"id": b.id, "name": b.name, "color": b.color or "#8C7964", "own": b.id == own_id, "guest": b.id in guest_ids}
            for b in sorted(books.values(), key=lambda b: (b.id != own_id, b.position or 0, b.id))]


@bp.get("/api/studio/writings/<int:writing_id>/books")
def writing_books(writing_id):
    """The books a writing is in: what the person is told before deleting it."""
    w = _get_writing(writing_id)
    if not w:
        return fail("Escrito no encontrado.", 404)
    return ok({"id": w.id, "title": w.title or "", "books": _books_of(current_user(), w), "loose": w.category_id is None})


@bp.delete("/api/studio/writings/<int:writing_id>")
def delete_writing(writing_id):
    """To the trash: it leaves every book and list, and can come back for 30 days with its place and versions.
    Published and gifted copies are frozen and do not change."""
    user = current_user()
    w = _get_writing(writing_id)
    if not w:
        return fail("Escrito no encontrado.", 404)
    books = _books_of(user, w)
    w.deleted_at = datetime.utcnow()
    db.session.commit()
    return ok({"id": writing_id, "books": books})


@bp.get("/api/studio/writings/<int:writing_id>/state")
def writing_state(writing_id):
    """What an open sheet asks now and then: did this writing change somewhere else?"""
    w = trash.everything().filter_by(id=writing_id, user_id=current_user().id).first()
    if not w:
        return fail("Escrito no encontrado.", 404)
    return ok({"version": w.version, "updatedAt": iso(w.updated_at), "trashed": w.deleted_at is not None})


@bp.get("/api/studio/trash")
def list_trash():
    user = current_user()
    trash.purge(user.id)
    names = {c.id: c.name for c in StudioCategory.query.filter_by(user_id=user.id).all()}
    now = datetime.utcnow()
    return ok({"days": trash.DAYS, "writings": [
        {"id": w.id, "title": w.title or "", "words": w.word_count or 0, "excerpt": _excerpt(w.content),
         "book": names.get(w.category_id, ""), "deletedAt": iso(w.deleted_at),
         "daysLeft": max(0, trash.DAYS - (now - w.deleted_at).days)}
        for w in trash.trashed(user.id).order_by(Writing.deleted_at.desc()).all()]})


@bp.post("/api/studio/trash/<int:writing_id>/restore")
def restore_trashed(writing_id):
    w = trash.trashed(current_user().id).filter(Writing.id == writing_id).first()
    if not w:
        return fail("Ese escrito ya no está en la papelera.", 404)
    w.deleted_at = None
    w.updated_at = datetime.utcnow()
    db.session.commit()
    return ok(_full(w))


@bp.delete("/api/studio/trash/<int:writing_id>")
def erase_trashed(writing_id):
    w = trash.trashed(current_user().id).filter(Writing.id == writing_id).first()
    if not w:
        return fail("Ese escrito ya no está en la papelera.", 404)
    trash.erase(w)
    db.session.commit()
    return ok({"id": writing_id})


@bp.delete("/api/studio/trash")
def empty_trash():
    rows = trash.trashed(current_user().id).all()
    for w in rows:
        trash.erase(w)
    db.session.commit()
    return ok({"erased": len(rows)})


@bp.post("/api/studio/order")
def reorder():
    user = current_user()
    ids = (request.get_json(silent=True) or {}).get("ids") or []
    rows = {w.id: w for w in Writing.query.filter_by(user_id=user.id).all()}
    for pos, wid in enumerate(ids):
        if wid in rows:
            rows[wid].position = pos
    db.session.commit()
    return ok({"ids": [i for i in ids if i in rows]})


# ─── books (the categories) ──────────────────────────────────────────────────


def _clean_name(name):
    return re.sub(r"\s+", " ", (name or "").strip())[:80]


@bp.get("/api/studio/books")
def list_books():
    """The shelf: every book with its sheet basics and how far along it is, plus the loose writings."""
    user = current_user()
    cats = _categories(user)
    loose = Writing.query.filter_by(user_id=user.id, category_id=None).count()
    return ok({"books": shelf(user, cats), "loose": loose})


@bp.post("/api/studio/categories")
@bp.post("/api/studio/books")
def create_category():
    user = current_user()
    data = request.get_json(silent=True) or {}
    name = _clean_name(data.get("name"))
    if not name:
        return fail("El libro necesita un nombre.")
    cats = _categories(user)
    if any(c.name.lower() == name.lower() for c in cats):
        return fail("Ya existe un libro con ese nombre.", 409)
    cat = StudioCategory(user_id=user.id, name=name, color=data.get("color") or "#C4B19A",
                         position=max([c.position or 0 for c in cats] + [0]) + 1)
    db.session.add(cat)
    db.session.commit()
    return ok(_category_dict(cat, {}), 201)


@bp.patch("/api/studio/categories/<int:category_id>")
@bp.patch("/api/studio/books/<int:category_id>")
def update_category(category_id):
    user = current_user()
    cat = StudioCategory.query.filter_by(id=category_id, user_id=user.id).first()
    if not cat:
        return fail("Libro no encontrado.", 404)
    data = request.get_json(silent=True) or {}
    if "name" in data:
        name = _clean_name(data.get("name"))
        if not name:
            return fail("El libro necesita un nombre.")
        clash = StudioCategory.query.filter(
            StudioCategory.user_id == user.id, StudioCategory.id != cat.id,
            db.func.lower(StudioCategory.name) == name.lower()
        ).first()
        if clash:
            return fail("Ya existe un libro con ese nombre.", 409)
        cat.name = name
    if "color" in data and data["color"]:
        cat.color = str(data["color"])[:20]
    db.session.commit()
    count = Writing.query.filter_by(user_id=user.id, category_id=cat.id).count()
    return ok(_category_dict(cat, {cat.id: count}))


def _publication_of(user, category_id):
    from social_models import PublishedBook

    return PublishedBook.query.filter_by(author_id=user.id, source_category_id=category_id).first()


@bp.get("/api/studio/categories/<int:category_id>/impact")
@bp.get("/api/studio/books/<int:category_id>/impact")
def book_impact(category_id):
    """What deleting this book would do: the text the confirmation dialog shows."""
    user = current_user()
    cat = StudioCategory.query.filter_by(id=category_id, user_id=user.id).first()
    if not cat:
        return fail("Libro no encontrado.", 404)
    own = Writing.query.filter_by(user_id=user.id, category_id=cat.id).count()
    rows = BookItem.query.filter_by(user_id=user.id, book_id=cat.id).all()
    own_ids = {w.id for w in Writing.query.with_entities(Writing.id).filter_by(user_id=user.id, category_id=cat.id).all()}
    guests = sum(1 for r in rows if r.kind == "writing" and r.writing_id not in own_ids)
    pub = _publication_of(user, cat.id)
    return ok({
        "id": cat.id, "name": cat.name, "writings": own, "guests": guests, "items": len(rows),
        "editions": BookEdition.query.filter_by(user_id=user.id, book_id=cat.id).count(),
        "hasSheet": StudioBook.query.filter_by(user_id=user.id, category_id=cat.id).first() is not None,
        "publication": {"id": pub.id, "audience": pub.audience, "withdrawn": pub.withdrawn_at is not None} if pub else None,
        "atlas": _atlas_impact(user.id, cat.id),
    })


def _atlas_impact(user_id, book_id):
    """What the book's Atlas would lose (it is deleted with the book). Added key: older readers ignore it."""
    from services import atlas_sync

    return atlas_sync.impact(user_id, book_id)


@bp.delete("/api/studio/categories/<int:category_id>")
@bp.delete("/api/studio/books/<int:category_id>")
def delete_category(category_id):
    """Deletes a book. Its writings are never deleted: they become loose (or move to `moveTo`, the older behaviour).
    Its sheet and structure go. A publication stays as a frozen copy unless `retire=1` takes it down too;
    gifts already sent are untouched."""
    user = current_user()
    cats = _categories(user)
    cat = next((c for c in cats if c.id == category_id), None)
    if not cat:
        return fail("Libro no encontrado.", 404)
    move_to = request.args.get("moveTo", type=int)
    target = next((c for c in cats if c.id == move_to and c.id != cat.id), None)
    retire = request.args.get("retire") in ("1", "true")
    moved = Writing.query.filter_by(user_id=user.id, category_id=cat.id).update({"category_id": target.id if target else None})
    BookItem.query.filter_by(user_id=user.id, book_id=cat.id).delete(synchronize_session=False)
    StudioBook.query.filter_by(user_id=user.id, category_id=cat.id).delete()  # its sheet goes; the writings stay
    for edition in BookEdition.query.filter_by(user_id=user.id, book_id=cat.id).all():  # its saved editions go with it
        copy_id = edition.copy_id
        db.session.delete(edition)
        db.session.flush()
        book_copies.delete_if_orphan(copy_id)
    pub = _publication_of(user, cat.id)
    retired = False
    if pub is not None and retire:
        from services import book_copies as copies
        from social_models import Notification

        Notification.query.filter(Notification.kind.in_(("pubbook_comment", "pubbook_reply")), Notification.ref_id == pub.id).delete(synchronize_session=False)
        copy_id = pub.copy_id
        db.session.delete(pub)
        db.session.flush()
        copies.delete_if_orphan(copy_id)
        retired = True
    elif pub is not None:
        pub.source_category_id = None  # the frozen copy stays, no longer refreshable
    db.session.delete(cat)
    db.session.commit()
    from services.epub_builder import purge_cache

    purge_cache(user.id, category_id)
    return ok({"id": category_id, "movedTo": target.id if target else None, "moved": moved, "retired": retired})


# ─── image library ───────────────────────────────────────────────────────────


def _sniff(head):
    if head[:3] == b"\xff\xd8\xff":
        return "image/jpeg", "jpg"
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png", "png"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp", "webp"
    if head[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif", "gif"
    return None, None


@bp.get("/api/studio/images")
def list_images():
    user = current_user()
    imgs = StudioImage.query.filter_by(user_id=user.id).order_by(StudioImage.created_at.desc()).all()
    used = {}
    for w in trash.everything().filter(Writing.user_id == user.id, Writing.cover_image_id.isnot(None)).all():
        used[w.cover_image_id] = used.get(w.cover_image_id, 0) + 1
    placed = {}  # token -> writings that hold it as a picture inside the text
    for (content,) in db.session.query(Writing.content).execution_options(include_trashed=True).filter(Writing.user_id == user.id, Writing.content.contains("[[imagen:")).all():
        for token in set(media_tokens(content, "imagen")):
            placed[token] = placed.get(token, 0) + 1
    return ok([{**_image_dict(i), "usedBy": used.get(i.id, 0) + placed.get(i.token, 0)} for i in imgs])


@bp.post("/api/studio/images")
def upload_image():
    user = current_user()
    file = request.files.get("file")
    if not file:
        return fail("No se recibió ninguna imagen.")
    blob = file.read(MAX_IMAGE_BYTES + 1)
    if len(blob) > MAX_IMAGE_BYTES:
        return fail("La imagen es demasiado grande (máximo 12 MB).", 413)
    mime, ext = _sniff(blob[:16])
    if not mime:
        return fail("Formato no compatible. Usa JPG, PNG, WebP o GIF.", 415)
    filename = f"{uuid.uuid4().hex}.{ext}"  # kept for older rows; bytes now live in the database

    def _int(name):
        try:
            return int(request.form.get(name))
        except (TypeError, ValueError):
            return None

    img = StudioImage(user_id=user.id, filename=filename, mime=mime, size_bytes=len(blob), data=blob,
                      token=uuid.uuid4().hex, width=_int("width"), height=_int("height"))
    db.session.add(img)
    db.session.commit()
    return ok({**_image_dict(img), "usedBy": 0}, 201)


@bp.get("/api/studio/media-size")
def media_size():
    """How heavy the studio's media would make a backup (shown before exporting with them)."""
    from models import StudioAudio

    user = current_user()
    images = db.session.query(db.func.coalesce(db.func.sum(StudioImage.size_bytes), 0)).filter(StudioImage.user_id == user.id).scalar()
    audios = db.session.query(db.func.coalesce(db.func.sum(StudioAudio.size_bytes), 0)).filter(StudioAudio.user_id == user.id).scalar()
    limit = 32 * 1024 * 1024  # the app-wide request limit: a bigger backup can be exported but not imported back
    # base64 makes the bytes a third bigger
    return ok({"images": int(images), "audio": int(audios), "estimatedBackup": int((images + audios) * 4 / 3), "importLimit": limit})


@bp.get("/api/studio/media/<token>")
def image_media(token):
    img = StudioImage.query.filter_by(token=token).first() if len(token) == 32 else None
    if not img or not img.data:
        return fail("Imagen no encontrada.", 404)
    data, mime = bytes(img.data), img.mime
    size = thumbs.allowed_size(request.args.get("w")) if "w" in request.args else None
    if size:
        small = thumbs.make(img.token, data, size)
        if small:
            data, mime = small
        elif thumbs.available():
            return fail("No se pudo preparar la miniatura de esta imagen.", 422)
        # no Pillow: the original is served (the shelf still works, only heavier)
    resp = Response(data, mimetype=mime)
    resp.headers["Cache-Control"] = "private, max-age=31536000, immutable"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@bp.get("/api/studio/images/<int:image_id>/file")
def image_file(image_id):
    img = StudioImage.query.filter_by(id=image_id, user_id=current_user().id).first()
    if img and img.data:
        return image_media(img.token)
    if not img or not os.path.exists(os.path.join(UPLOAD_DIR, img.filename)):
        return fail("Imagen no encontrada.", 404)
    # File names are random and never reused, so the response can be cached forever.
    return send_from_directory(UPLOAD_DIR, img.filename, mimetype=img.mime, max_age=31536000)


@bp.delete("/api/studio/images/<int:image_id>")
def delete_image(image_id):
    user = current_user()
    img = StudioImage.query.filter_by(id=image_id, user_id=user.id).first()
    if not img:
        return fail("Imagen no encontrada.", 404)
    covers = trash.everything().filter_by(user_id=user.id, cover_image_id=img.id).count()
    placed = trash.everything().filter(Writing.user_id == user.id, Writing.content.contains(f"[[imagen:{img.token}")).count() if img.token else 0
    in_use = covers + placed + (atlas_notes_using(user.id, img.token) if img.token else 0)
    if in_use and not request.args.get("force"):
        return fail(f"Esta imagen se usa en {in_use} escrito(s).", 409, usedBy=in_use)
    Writing.query.filter_by(user_id=user.id, cover_image_id=img.id).update({"cover_image_id": None})
    path = os.path.join(UPLOAD_DIR, img.filename)
    db.session.delete(img)
    db.session.commit()
    try:
        os.remove(path)
    except OSError:
        pass
    return ok({"id": image_id})


# ─── backup helpers (used by /api/export and /api/import) ────────────────────


def _image_bytes(img):
    if img.data:
        return bytes(img.data)
    try:
        with open(os.path.join(UPLOAD_DIR, img.filename), "rb") as fh:
            return fh.read()
    except OSError:
        return None


def export_studio(user, with_images=False, with_audio=False):
    cats = _categories(user)
    images = []
    if with_images:
        for img in StudioImage.query.filter_by(user_id=user.id).order_by(StudioImage.id).all():
            blob = _image_bytes(img)
            if blob:
                images.append({"id": img.id, "token": img.token, "mime": img.mime, "width": img.width, "height": img.height,
                               "data": base64.b64encode(blob).decode("ascii")})
    from .studio_audio import export_audio

    return {
        "images": images,
        "audios": export_audio(user, with_bytes=with_audio),
        "categories": [{"id": c.id, "name": c.name, "color": c.color, "position": c.position} for c in cats],
        "writings": [
            {**_full(w), "coverImageId": w.cover_image_id}
            for w in Writing.query.filter_by(user_id=user.id).order_by(Writing.position).all()
        ],
        "books": export_books(user),
        "note": "Las imágenes van dentro de «images» y los audios dentro de «audios» (base64) cuando la copia se exporta con ellos.",
    }


def import_studio(user, data):
    """Replace the studio with the content of a backup."""
    StudioBook.query.filter_by(user_id=user.id).delete()
    Writing.query.filter_by(user_id=user.id).delete()
    StudioCategory.query.filter_by(user_id=user.id).delete()
    db.session.flush()
    img_map = {}
    token_map = {}  # old media token -> new token, so the marker lines of the writings keep working
    for im in data.get("images") or []:
        try:
            blob = base64.b64decode(im.get("data") or "", validate=True)
        except ValueError:
            continue
        mime, ext = _sniff(blob[:16])
        if not mime or len(blob) > MAX_IMAGE_BYTES:
            continue
        row = StudioImage(user_id=user.id, filename=f"{uuid.uuid4().hex}.{ext}", mime=mime, size_bytes=len(blob),
                          data=blob, token=uuid.uuid4().hex, width=im.get("width"), height=im.get("height"))
        db.session.add(row)
        db.session.flush()
        img_map[im.get("id")] = row.id
        if im.get("token"):
            token_map[im["token"]] = row.token
    from .studio_audio import import_audio

    token_map.update(import_audio(user, data.get("audios")))
    id_map = {}
    for i, c in enumerate(data.get("categories") or []):
        cat = StudioCategory(user_id=user.id, name=_clean_name(c.get("name")) or "Sin nombre",
                             color=c.get("color"), position=c.get("position", i))
        db.session.add(cat)
        db.session.flush()
        id_map[c.get("id")] = cat.id
    count = 0
    writing_map = {}
    for w in data.get("writings") or []:
        cover_id = img_map.get(w.get("coverImageId"))
        row = Writing(
            user_id=user.id,
            title=(w.get("title") or "")[:300],
            description=(w.get("description") or "")[:600],
            category_id=id_map.get(w.get("categoryId")),  # none = a loose writing
            kind=_clean_kind(w.get("kind")),
            tags=_clean_tags(w.get("tags")),
            status=w.get("status") if w.get("status") in WRITING_STATUSES else "draft",
            cover_image_id=cover_id,
            caret=w.get("caret") or 0,
            position=w.get("position") or 0,
            version=1,
            inspiration=_clean_inspiration(w.get("inspiration")),
        )
        _apply_text(row, remap_tokens(w.get("content") or "", token_map))
        try:
            rich = clean_rich(w.get("contentRich"))
        except ValueError:
            rich = None  # the text is what matters: a bad format never stops a restore
        for old, new in token_map.items():
            rich = rich.replace(old, new) if rich else rich
        row.content_rich = rich
        for field in ("createdAt", "updatedAt", "lastWrittenAt"):
            value = w.get(field)
            if value:
                try:
                    setattr(row, {"createdAt": "created_at", "updatedAt": "updated_at",
                                  "lastWrittenAt": "last_written_at"}[field],
                            datetime.fromisoformat(value.rstrip("Z")))
                except ValueError:
                    pass
        db.session.add(row)
        db.session.flush()
        writing_map[w.get("id")] = row.id
        count += 1
    import_books(user, data.get("books"), id_map, img_map, writing_map)
    return count
