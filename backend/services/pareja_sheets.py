"""
Eros · the sheets of the album: what a pasted piece looks like and how it follows its original.

`sync_items` is the only code that reacts to a change in an original, and the only column it writes
is `sync_state`. Position, rotation, size, fixing, caption and note are never touched by it.
"""
from flask import abort
from sqlalchemy import inspect

from models import db
from pareja_keepsake_models import CoupleKeepsake
from pareja_models import CoupleLetter, CoupleObject, CouplePlan
from pareja_sheets_models import CouplePage, CouplePageItem
from services import pareja as P
from services import pareja_keepsakes as K
from services.serializers import iso

_ready = {}


def ready(table="couple_pages"):
    """Are the tables there? A hosted database only gets them when its migration is applied by hand."""
    key = (str(db.engine.url), table)
    if not _ready.get(key):
        _ready[key] = inspect(db.engine).has_table(table)
    return _ready[key]


def require_ready(table="couple_pages"):
    if not ready(table):
        abort(503, description="Las hojas del álbum aún no están activadas en este servidor.")


def original(item, couple_id, me_id):
    """The current state of what a piece points at, or None if it was withdrawn or is not mine to see."""
    if item.ref_kind == "plan":
        p = db.session.get(CouplePlan, item.ref_id)
        if not p or p.couple_id != couple_id or p.withdrawn_at:
            return None
        return {"title": p.title, "body": p.memory or p.note, "place": p.place or "", "status": p.status,
                "date": p.planned_for, "authorName": p.author_name}
    if item.ref_kind == "letter":
        letter = db.session.get(CoupleLetter, item.ref_id)
        if not letter or letter.couple_id != couple_id or letter.status != "sent" or not P.letter_visible(letter, me_id):
            return None
        return {"title": letter.subject, "body": P.excerpt(letter.content, 220), "status": "sent", "date": iso(letter.sent_at),
                "authorName": letter.author_name, "stationery": letter.stationery}
    if item.ref_kind == "object":
        o = db.session.get(CoupleObject, item.ref_id)
        if not o or o.couple_id != couple_id or o.withdrawn_at:
            return None
        return {"type": o.kind, "title": o.title, "body": o.body, "source": o.source or "", "date": o.happened_on,
                "authorName": o.author_name, "photoUrl": f"/api/pareja/media/{o.media_id}" if o.media_id else None,
                "artworkUrl": o.artwork_url or None}
    if item.ref_kind == "keepsake" and ready("couple_keepsakes"):
        k = db.session.get(CoupleKeepsake, item.ref_id)
        if not k or k.couple_id != couple_id or k.withdrawn_at:
            return None
        sealed = K.sealed_for(k, me_id)
        return {"type": k.kind, "title": k.title, "body": "" if sealed else excerpt_of(k), "authorName": k.author_name,
                "date": (k.extra or {}).get("day") or None,
                "style": (k.extra or {}).get("style"), "spotify": None if sealed else (k.extra or {}).get("spotify") or None,
                "audioUrl": f"/api/pareja/keepsakes/{k.id}/audio" if k.audio_mime and not sealed else None,
                "photoUrl": f"/api/pareja/media/{k.media_id}" if k.media_id and not sealed else None}
    return None


def excerpt_of(k):
    return P.excerpt(k.body or (k.extra or {}).get("lyric") or (k.extra or {}).get("back"), 220)


def withdrawn(item):
    """Was the original taken back (for both)? Hiding a letter from one view does not count."""
    if item.ref_kind == "note":
        return False
    model = {"plan": CouplePlan, "letter": CoupleLetter, "object": CoupleObject, "keepsake": CoupleKeepsake}[item.ref_kind]
    row = db.session.get(model, item.ref_id)
    return row is None or row.withdrawn_at is not None


def sync_items(items):
    """Marks the pieces whose original is gone. Never writes anything the person placed or wrote."""
    changed = 0
    for item in items:
        state = "conflict" if withdrawn(item) else "clean"
        if item.sync_state != state:
            item.sync_state, changed = state, changed + 1
    if changed:
        db.session.commit()
    return changed


def item_dict(item, couple_id, me_id):
    source = None if item.ref_kind == "note" else original(item, couple_id, me_id)
    return {
        "id": item.id, "pageId": item.page_id, "refKind": item.ref_kind, "refId": item.ref_id,
        "x": item.x, "y": item.y, "rot": item.rot, "z": item.z, "size": item.size, "fixStyle": item.fix_style,
        "caption": item.caption, "note": item.note, "locked": bool(item.locked), "authorFields": item.author_fields or [],
        "origin": item.origin, "syncState": item.sync_state, "mine": item.author_id == me_id,
        "source": source, "missing": item.ref_kind != "note" and source is None,
    }


def pages_of(couple, me_id):
    pages = CouplePage.query.filter_by(couple_id=couple.id).order_by(CouplePage.position, CouplePage.id).all()
    items = CouplePageItem.query.filter_by(couple_id=couple.id).order_by(CouplePageItem.z, CouplePageItem.id).all()
    sync_items(items)
    by_page = {}
    for item in items:
        by_page.setdefault(item.page_id, []).append(item_dict(item, couple.id, me_id))
    return [{"id": p.id, "position": p.position, "paper": p.paper, "chapterId": p.chapter_id, "items": by_page.get(p.id, [])}
            for p in pages]
