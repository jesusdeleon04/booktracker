"""Retos de lectura: aceptar, pausar, reanudar, reiniciar y marcar. Nunca se borran los sellos ganados (`cycles`)."""
from datetime import datetime

from flask import Blueprint, request

from models import Book, ReaderChallenge, db
from services import reading_challenges as rc
from services.users import current_profile, current_user

from .common import fail, ok, today

bp = Blueprint("challenges", __name__)

NOTE_MAX = 400
MISSING = "No encontramos este reto."


def _row(user_id, key):
    return ReaderChallenge.query.filter_by(user_id=user_id, challenge_key=key).first()


def _since(body):
    """«Contar desde hoy» (default) or «contar mi historial»."""
    return None if (body or {}).get("since") in ("history", "historial") else today()


def _reply(user, key, status=200):
    return ok(rc.one(user.id, current_profile(), key), status)


@bp.get("/api/challenges")
def list_challenges():
    user = current_user()
    return ok(rc.overview(user.id, current_profile()))


@bp.post("/api/challenges/<key>/start")
def start(key):
    user = current_user()
    ch = rc.BY_KEY.get(key)
    if not ch:
        return fail(MISSING, 404)
    row = _row(user.id, key)
    if row is not None:
        if row.state == "paused":
            row.state, row.paused_at = "active", None
            db.session.commit()
        elif row.state == "done":
            return fail("Este reto ya está sellado. Puedes reiniciarlo para jugarlo otra vez.", 409)
        return _reply(user, key)
    row = ReaderChallenge(user_id=user.id, challenge_key=key, state="active", marks=[], cycles=0,
                          since=_since(request.get_json(silent=True)), started_at=datetime.utcnow())
    db.session.add(row)
    db.session.commit()
    return _reply(user, key, 201)


@bp.post("/api/challenges/<key>/pause")
def pause(key):
    user = current_user()
    if key not in rc.BY_KEY:
        return fail(MISSING, 404)
    row = _row(user.id, key)
    if row is None:
        return fail("Este reto aún no está aceptado.", 404)
    if row.state == "done":
        return fail("Un reto sellado no se pausa.", 409)
    if row.state == "active":
        row.state, row.paused_at = "paused", datetime.utcnow()
        db.session.commit()
    return _reply(user, key)


@bp.post("/api/challenges/<key>/resume")
def resume(key):
    user = current_user()
    if key not in rc.BY_KEY:
        return fail(MISSING, 404)
    row = _row(user.id, key)
    if row is None:
        return fail("Este reto aún no está aceptado.", 404)
    if row.state == "done":
        return fail("Este reto ya está sellado.", 409)
    if row.state == "paused":
        row.state, row.paused_at = "active", None
        db.session.commit()
    return _reply(user, key)


@bp.post("/api/challenges/<key>/reset")
def reset(key):
    """Start over: marks and progress go, the seals already earned (cycles) stay."""
    user = current_user()
    if key not in rc.BY_KEY:
        return fail(MISSING, 404)
    row = _row(user.id, key)
    if row is None:
        return fail("Este reto aún no está aceptado.", 404)
    row.state, row.marks, row.completed_at, row.paused_at = "active", [], None, None
    row.since, row.started_at = _since(request.get_json(silent=True)), datetime.utcnow()
    db.session.commit()
    return _reply(user, key)


@bp.post("/api/challenges/<key>/mark")
def mark(key):
    user = current_user()
    ch = rc.BY_KEY.get(key)
    if not ch:
        return fail(MISSING, 404)
    row = _row(user.id, key)
    if row is None:
        return fail("Acepta el reto antes de marcarlo.", 404)
    if row.state != "active":
        return fail("Reanuda el reto para marcarlo." if row.state == "paused" else "Este reto ya está sellado.", 409)
    ctx = rc.Ctx(user.id, current_profile())
    if rc.effective_kind(ch, ctx) != "manual":
        return fail("Este reto se cuenta solo.", 409)
    body = request.get_json(silent=True) or {}
    entry = {"at": datetime.utcnow().isoformat(timespec="seconds")}
    note = str(body.get("note") or "").strip()
    if note:
        entry["note"] = note[:NOTE_MAX]
    if body.get("bookId") not in (None, ""):
        try:
            book_id = int(body["bookId"])
        except (TypeError, ValueError):
            return fail("Libro no válido.", 400)
        if not Book.query.filter_by(id=book_id, user_id=user.id).first():
            return fail("Ese libro no está en tu biblioteca.", 404)
        entry["bookId"] = book_id
    if key == "eco-entre-mundos":
        if "bookId" not in entry:
            return fail("Elige el libro de este eco.", 400)
        if any(m.get("bookId") == entry["bookId"] for m in row.marks or []):
            return fail("Ya marcaste ese libro. El eco pide dos distintos.", 409)
    if len(row.marks or []) >= max(ch["goal"], 1) * 3:  # a sanity cap; goals are small
        return fail("Ya hay muchas marcas en este reto.", 409)
    row.marks = list(row.marks or []) + [entry]
    db.session.commit()
    return _reply(user, key, 201)


@bp.delete("/api/challenges/<key>/marks/<int:n>")
def unmark(key, n):
    user = current_user()
    if key not in rc.BY_KEY:
        return fail(MISSING, 404)
    row = _row(user.id, key)
    if row is None:
        return fail("Este reto aún no está aceptado.", 404)
    if row.state == "done":
        return fail("Este reto ya está sellado.", 409)
    marks = list(row.marks or [])
    if not 0 <= n < len(marks):
        return fail("No hay esa marca.", 404)
    marks.pop(n)
    row.marks = marks
    db.session.commit()
    return _reply(user, key)
