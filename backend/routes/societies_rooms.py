"""
The other rooms of a society, on the same /api/sociedades blueprint: letters between members, cooperative
challenges, the shared shelf, the anthology and each member's initiation verse. Membership is checked on
every request. Whatever people wrote comes back exactly as written; nothing here composes text.
"""
from datetime import timedelta

from flask import abort

from models import db
from services import social as S
from services import societies as X
from societies_models import (SocietyChallenge, SocietyChallengeMark, SocietyLetter, SocietyMemberVerse,
                              SocietyMessage, SocietyReaction)

from .societies import _int, _me, _payload, bp, fail, ok

S.LIMITS.setdefault("society_letter", (60, timedelta(days=1)))
S.LIMITS.setdefault("society_mark", (100, timedelta(days=1)))
MAX_OPEN_CHALLENGES = 12


def _shown(member):
    return member.alias or member.name


# ── initiation verse ──────────────────────────────────────────────────────


@bp.put("/<int:sid>/me/verse")
def my_verse(sid):
    user = _me()
    _, me = X.my_society(user, sid)
    body = X.long_text(_payload().get("body"), 300)
    row = db.session.get(SocietyMemberVerse, me.id)
    if not body:
        if row:
            db.session.delete(row)
    else:
        row = row or SocietyMemberVerse(member_id=me.id)
        row.body, row.updated_at = body, X.now()
        db.session.add(row)
    db.session.commit()
    return ok({"saved": bool(body)})


# ── letters ───────────────────────────────────────────────────────────────


def _letter(row, me_id, with_body):
    out = {"id": row.id, "from": row.sender_name, "to": row.recipient_name, "sent": row.sender_id == me_id,
           "createdAt": X.iso(row.created_at), "openedAt": X.iso(row.opened_at) if row.opened_at else None}
    if with_body:
        out["body"] = row.body
    return out


@bp.get("/<int:sid>/letters")
def letters(sid):
    """Mine only, sent and received. A sealed letter does not travel until its recipient breaks the seal."""
    user = _me()
    X.my_society(user, sid)
    rows = (SocietyLetter.query.filter(SocietyLetter.society_id == sid,
                                       db.or_(SocietyLetter.sender_id == user.id, SocietyLetter.recipient_id == user.id))
            .order_by(SocietyLetter.id.desc()).limit(200).all())
    return ok([_letter(r, user.id, r.sender_id == user.id or r.opened_at is not None) for r in rows])


@bp.post("/<int:sid>/letters")
def send_letter(sid):
    user = _me()
    _, me = X.my_society(user, sid)
    data = _payload()
    to = X.member_of(sid, _int(data.get("to"), 0))
    if not to or to.user_id == user.id:
        return fail("Elige a quién le escribes.")
    body = X.long_text(data.get("body"), X.MAX_MESSAGE_CHARS)
    if not body:
        return fail("La carta está en blanco.")
    S.rate_limit(SocietyLetter.query.filter_by(sender_id=user.id), SocietyLetter.created_at, "society_letter")
    row = SocietyLetter(society_id=sid, sender_id=user.id, sender_name=_shown(me), recipient_id=to.user_id, recipient_name=_shown(to), body=body)
    db.session.add(row)
    db.session.commit()
    return ok(_letter(row, user.id, True), 201)


@bp.post("/<int:sid>/letters/<int:lid>/open")
def open_letter(sid, lid):
    user = _me()
    X.my_society(user, sid)
    row = db.session.get(SocietyLetter, lid)
    if not row or row.society_id != sid or user.id not in (row.sender_id, row.recipient_id):
        abort(404, description="Carta no encontrada.")
    if row.recipient_id == user.id and not row.opened_at:
        row.opened_at = X.now()
        db.session.commit()
    return ok(_letter(row, user.id, True))


# ── cooperative challenges ────────────────────────────────────────────────


def _challenge(row, me_id):
    marks = SocietyChallengeMark.query.filter_by(challenge_id=row.id).order_by(SocietyChallengeMark.id).all()
    return {"id": row.id, "title": row.title, "unit": row.unit, "goal": row.goal, "done": len(marks),
            "completed": row.completed_at is not None, "hands": sorted({m.name for m in marks}),
            "mine": sum(1 for m in marks if m.user_id == me_id),
            "notes": [{"by": m.name, "note": m.note} for m in marks if m.note][-6:]}


def _find_challenge(sid, cid):
    row = db.session.get(SocietyChallenge, cid)
    if not row or row.society_id != sid:
        abort(404, description="Reto no encontrado.")
    return row


@bp.get("/<int:sid>/challenges")
def challenges(sid):
    user = _me()
    X.my_society(user, sid)
    rows = SocietyChallenge.query.filter_by(society_id=sid).order_by(SocietyChallenge.id.desc()).limit(60).all()
    return ok([_challenge(r, user.id) for r in rows])


@bp.post("/<int:sid>/challenges")
def create_challenge(sid):
    user = _me()
    _, me = X.my_society(user, sid)
    X.need_guardian(me)
    data = _payload()
    title, unit, goal = X.short(data.get("title"), 120), X.short(data.get("unit"), 40), _int(data.get("goal"), 0)
    if len(title) < 3:
        return fail("Ponle un título al reto.")
    if not 1 <= goal <= 500:
        return fail("La meta va de 1 a 500.")
    if SocietyChallenge.query.filter_by(society_id=sid, completed_at=None).count() >= MAX_OPEN_CHALLENGES:
        return fail(f"Ya hay {MAX_OPEN_CHALLENGES} retos abiertos.", 409)
    row = SocietyChallenge(society_id=sid, title=title, unit=unit, goal=goal, created_by=user.id)
    db.session.add(row)
    db.session.commit()
    return ok(_challenge(row, user.id), 201)


@bp.post("/<int:sid>/challenges/<int:cid>/marks")
def add_mark(sid, cid):
    user = _me()
    society, me = X.my_society(user, sid)
    row = _find_challenge(sid, cid)
    if row.completed_at:
        return fail("Ese reto ya se cumplió.", 409)
    S.rate_limit(SocietyChallengeMark.query.filter_by(user_id=user.id), SocietyChallengeMark.created_at, "society_mark")
    db.session.add(SocietyChallengeMark(challenge_id=cid, user_id=user.id, name=_shown(me), note=X.short(_payload().get("note"), 160) or None))
    db.session.flush()
    if SocietyChallengeMark.query.filter_by(challenge_id=cid).count() >= row.goal:
        row.completed_at = X.now()
        X.log(sid, "challenge", f"Reto cumplido: «{row.title}».")
        X.system_message(society, f"La sociedad cumplió el reto «{row.title}».")
    db.session.commit()
    return ok(_challenge(row, user.id), 201)


@bp.delete("/<int:sid>/challenges/<int:cid>/marks")
def undo_mark(sid, cid):
    """Takes back my latest contribution."""
    user = _me()
    X.my_society(user, sid)
    row = _find_challenge(sid, cid)
    mark = SocietyChallengeMark.query.filter_by(challenge_id=cid, user_id=user.id).order_by(SocietyChallengeMark.id.desc()).first()
    if row.completed_at or not mark:
        return fail("No hay nada que retirar.", 409)
    db.session.delete(mark)
    db.session.commit()
    return ok(_challenge(row, user.id))


@bp.delete("/<int:sid>/challenges/<int:cid>")
def delete_challenge(sid, cid):
    user = _me()
    _, me = X.my_society(user, sid)
    X.need_guardian(me)
    row = _find_challenge(sid, cid)
    SocietyChallengeMark.query.filter_by(challenge_id=cid).delete()
    db.session.delete(row)
    db.session.commit()
    return ok({"deleted": True})


# ── the shelf and the anthology ───────────────────────────────────────────


@bp.get("/<int:sid>/library")
def library(sid):
    """The books the members have brought up (as a book or as a quote), one spine per title and author."""
    user = _me()
    X.my_society(user, sid)
    rows = (SocietyMessage.query.filter(SocietyMessage.society_id == sid, SocietyMessage.kind.in_(("book", "quote")),
                                        SocietyMessage.deleted_at.is_(None)).order_by(SocietyMessage.id).limit(1000).all())
    shelf = {}
    for m in X.messages_dicts(rows, user.id, sid):
        meta = m.get("meta") or {}
        if not meta.get("title"):
            continue
        key = (meta["title"].casefold(), (meta.get("author") or "").casefold())
        book = shelf.setdefault(key, {"title": meta["title"], "author": meta.get("author") or "", "entries": 0, "quotes": 0, "by": []})
        book["entries"] += 1
        book["quotes"] += m["kind"] == "quote"
        book["topicId"] = m["topicId"]
        if meta.get("coverUrl"):
            book["coverUrl"] = meta["coverUrl"]
        if m["author"] not in book["by"]:
            book["by"].append(m["author"])
    return ok(sorted(shelf.values(), key=lambda b: -b["entries"]))


@bp.get("/<int:sid>/anthology")
def anthology(sid):
    """The pieces that received the most seals, word for word."""
    user = _me()
    X.my_society(user, sid)
    seals = db.func.count(SocietyReaction.id)
    rows = (db.session.query(SocietyMessage).join(SocietyReaction, SocietyReaction.message_id == SocietyMessage.id)
            .filter(SocietyMessage.society_id == sid, SocietyMessage.kind != "system", SocietyMessage.deleted_at.is_(None))
            .group_by(SocietyMessage.id).order_by(seals.desc(), SocietyMessage.id).limit(60).all())
    return ok(X.messages_dicts(rows, user.id, sid))
