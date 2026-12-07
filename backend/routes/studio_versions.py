"""Editions of a book (frozen copies the author keeps) and snapshots of a writing (earlier versions of its
text). Everything is looked up by (thing, signed-in user): somebody else's is "not found"."""
from datetime import datetime

from flask import Blueprint, request

from models import Writing, WritingSnapshot, db
from social_models import BookCopy, BookEdition
from services import book_copies as copies
from services import studio_access
from services.users import current_user

from .book_publications import serve_cover, serve_epub, serve_media
from .common import fail, ok

bp = Blueprint("studio_versions", __name__)

MAX_EDITIONS = 10
MAX_SNAPSHOTS = 30


# ── editions ─────────────────────────────────────────────────────────────


def _edition_card(e, copy):
    return {"id": e.id, "number": e.number, "note": e.note or "", "createdAt": e.created_at.isoformat() + "Z",
            "title": copy.title, "chapters": copy.chapter_count or 0, "words": copy.word_count or 0}


def _edition(user, edition_id):
    e = BookEdition.query.filter_by(id=edition_id, user_id=user.id).first()
    copy = db.session.get(BookCopy, e.copy_id) if e else None
    return (e, copy) if copy else (None, None)


@bp.get("/api/studio/books/<int:book_id>/editions")
def list_editions(book_id):
    user = current_user()
    if not studio_access.book_for(user, book_id):
        return fail("Libro no encontrado.", 404)
    rows = BookEdition.query.filter_by(user_id=user.id, book_id=book_id).order_by(BookEdition.number.desc()).all()
    found = {c.id: c for c in BookCopy.query.filter(BookCopy.id.in_([e.copy_id for e in rows] or [0])).all()}
    return ok({"editions": [_edition_card(e, found[e.copy_id]) for e in rows if e.copy_id in found], "max": MAX_EDITIONS})


@bp.post("/api/studio/books/<int:book_id>/editions")
def create_edition(book_id):
    from .book_publications import freeze_for

    user = current_user()
    cat = studio_access.book_for(user, book_id)
    if not cat:
        return fail("Libro no encontrado.", 404)
    rows = BookEdition.query.filter_by(user_id=user.id, book_id=book_id).all()
    if len(rows) >= MAX_EDITIONS:
        return fail(f"Este libro ya tiene {MAX_EDITIONS} ediciones guardadas. Borra una para guardar otra.", 409)
    note = " ".join(str((request.get_json(silent=True) or {}).get("note") or "").split())[:200]
    try:
        copy = freeze_for(user, cat)
    except copies.CopyError as err:
        db.session.rollback()
        return fail(str(err), err.status)
    db.session.flush()
    edition = BookEdition(user_id=user.id, book_id=book_id, copy_id=copy.id, number=max([e.number for e in rows] or [0]) + 1,
                          note=note, created_at=datetime.utcnow())
    db.session.add(edition)
    db.session.commit()
    return ok(_edition_card(edition, copy), 201)


@bp.get("/api/studio/editions/<int:edition_id>/read")
def read_edition(edition_id):
    e, copy = _edition(current_user(), edition_id)
    if not e:
        return fail("Edición no encontrada.", 404)
    payload = copies.read_payload(copy, f"/api/studio/editions/{e.id}")
    payload["number"] = e.number
    return ok(payload)


@bp.get("/api/studio/editions/<int:edition_id>/cover")
def edition_cover(edition_id):
    e, copy = _edition(current_user(), edition_id)
    return serve_cover(copy) if e else fail("Edición no encontrada.", 404)


@bp.get("/api/studio/editions/<int:edition_id>/media/<token>")
def edition_media(edition_id, token):
    e, copy = _edition(current_user(), edition_id)
    return serve_media(copy, token) if e else fail("Edición no encontrada.", 404)


@bp.get("/api/studio/editions/<int:edition_id>/file.epub")
def edition_epub(edition_id):
    e, copy = _edition(current_user(), edition_id)
    return serve_epub(copy) if e else fail("Edición no encontrada.", 404)


@bp.delete("/api/studio/editions/<int:edition_id>")
def delete_edition(edition_id):
    e, _ = _edition(current_user(), edition_id)
    if not e:
        return fail("Edición no encontrada.", 404)
    copy_id = e.copy_id
    db.session.delete(e)
    db.session.flush()
    copies.delete_if_orphan(copy_id)
    db.session.commit()
    return ok({"deleted": edition_id})


# ── snapshots of a writing ───────────────────────────────────────────────


def _snapshot_card(s):
    return {"id": s.id, "label": s.label or "", "auto": bool(s.auto), "words": s.words or 0, "title": s.title or "",
            "createdAt": s.created_at.isoformat() + "Z"}


def _snapshots(user, writing_id):
    return WritingSnapshot.query.filter_by(user_id=user.id, writing_id=writing_id).order_by(WritingSnapshot.id.desc())


@bp.get("/api/studio/writings/<int:writing_id>/snapshots")
def list_snapshots(writing_id):
    user = current_user()
    if not studio_access.writing_for(user, writing_id):
        return fail("Escrito no encontrado.", 404)
    return ok({"snapshots": [_snapshot_card(s) for s in _snapshots(user, writing_id).all()], "max": MAX_SNAPSHOTS})


@bp.post("/api/studio/writings/<int:writing_id>/snapshots")
def create_snapshot(writing_id):
    """Keep the text as it is now on the server. The same text twice in a row is one snapshot. When the list
    is full the oldest automatic one makes room; the ones the person saved are never removed for them."""
    user = current_user()
    w = studio_access.writing_for(user, writing_id)
    if not w:
        return fail("Escrito no encontrado.", 404)
    data = request.get_json(silent=True) or {}
    label = " ".join(str(data.get("label") or "").split())[:120]
    auto = bool(data.get("auto"))
    last = _snapshots(user, writing_id).first()
    if last and last.content == (w.content or "") and last.content_rich == w.content_rich and (last.title or "") == (w.title or ""):
        if label and not auto:
            last.label, last.auto = label, False
            db.session.commit()
        return ok(_snapshot_card(last))
    rows = _snapshots(user, writing_id).all()
    if len(rows) >= MAX_SNAPSHOTS:
        old = next((s for s in reversed(rows) if s.auto), None)
        if old is None:
            return fail(f"Ya hay {MAX_SNAPSHOTS} versiones guardadas de este escrito. Borra alguna para guardar otra.", 409)
        db.session.delete(old)
    snap = WritingSnapshot(user_id=user.id, writing_id=w.id, title=w.title or "", content=w.content or "", content_rich=w.content_rich,
                           words=w.word_count or 0, label=label, auto=auto, created_at=datetime.utcnow())
    db.session.add(snap)
    db.session.commit()
    return ok(_snapshot_card(snap), 201)


def _snapshot(user, snapshot_id):
    return WritingSnapshot.query.filter_by(id=snapshot_id, user_id=user.id).first()


@bp.get("/api/studio/snapshots/<int:snapshot_id>")
def get_snapshot(snapshot_id):
    s = _snapshot(current_user(), snapshot_id)
    if not s:
        return fail("Versión no encontrada.", 404)
    return ok({**_snapshot_card(s), "content": s.content, "contentRich": s.content_rich, "writingId": s.writing_id})


@bp.delete("/api/studio/snapshots/<int:snapshot_id>")
def delete_snapshot(snapshot_id):
    s = _snapshot(current_user(), snapshot_id)
    if not s:
        return fail("Versión no encontrada.", 404)
    db.session.delete(s)
    db.session.commit()
    return ok({"deleted": snapshot_id})
