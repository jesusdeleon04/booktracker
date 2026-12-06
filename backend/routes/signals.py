"""
The reader's gestures and the personal poetry shelves.

Both need a session in multi-user mode, so neither lives under /api/poetry/
(that prefix is public).
"""
from flask import Blueprint, request
from sqlalchemy.exc import IntegrityError

from models import db
from services import signals
from services.poetry import recommend, rights
from services.users import current_user

from .common import fail, load_taste, ok

bp = Blueprint("signals", __name__)


@bp.post("/api/events")
def events():
    batch = (request.get_json(silent=True) or {}).get("events")
    if not isinstance(batch, list):
        return fail("Faltan los eventos.")
    user_id = current_user().id
    for attempt in range(2):  # two tabs sending the same batch at once
        try:
            stored = signals.record_client(user_id, batch)
            db.session.commit()
            return ok({"stored": stored})
        except IntegrityError:
            db.session.rollback()
    return ok({"stored": 0})


@bp.post("/api/events/collection")
def collection():
    """{saved: [poem ids], favorites: [poem ids]}: the whole collection as it is now."""
    data = request.get_json(silent=True) or {}
    saved, favorites = data.get("saved"), data.get("favorites")
    if not isinstance(saved, list) or not isinstance(favorites, list):
        return fail("Falta la colección.")
    if len(saved) > 20000:
        return fail("La colección es demasiado grande.", 413)
    removed = signals.sync_collection(current_user().id, saved, favorites)
    db.session.commit()
    return ok({"removed": removed})


@bp.get("/api/recommend/poems")
def poems():
    j = (request.args.get("j") or "intl").strip().lower()
    return ok(recommend.for_you(load_taste(), j if j in rights.JURISDICTIONS else "intl"))
