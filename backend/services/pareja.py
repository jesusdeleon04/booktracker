"""
Nuestro Libro: who may open a couple's universe, and what each piece looks like.

One rule runs through every route: a couple's pieces are readable only by its two
members, checked on every request. A direct URL to somebody else's couple, letter,
photo or plan looks exactly like a missing one (404). Nothing here feeds a profile,
a feed or a recommendation.
"""
from datetime import timedelta

from flask import abort
from sqlalchemy import or_

from models import db
from pareja_models import Couple, CoupleLetter, CouplePlan
from services import social as S
from services.serializers import iso

STATIONERY = ("marfil", "verjurado", "aerograma", "sepia", "noche")  # same names as Correspondencia
SEALS = ("lacre", "azul", "verde", "oro")
MAX_LETTER_CHARS = 100_000
MAX_PHOTO_BYTES = 600 * 1024  # easy to change: the browser already resizes to WebP
MAX_PHOTOS = 100
OBJECT_KINDS = ("memory", "quote", "milestone", "photo", "song", "video")
PLAN_STATUSES = ("idea", "proposed", "planned", "done")

# Added to Tertulia's table of limits from here so social.py stays untouched.
S.LIMITS.setdefault("couple_invite", (10, timedelta(days=1)))
S.LIMITS.setdefault("couple_letter", (40, timedelta(days=1)))
S.LIMITS.setdefault("couple_object", (200, timedelta(days=1)))


def open_couple(user_id):
    """The pending or active couple this person belongs to (at most one), else None."""
    return (Couple.query.filter(Couple.status.in_(("pending", "active")),
                                or_(Couple.inviter_id == user_id, Couple.partner_id == user_id))
            .order_by(Couple.id.desc()).first())


def last_closed(user_id):
    return (Couple.query.filter(Couple.status == "closed", or_(Couple.inviter_id == user_id, Couple.partner_id == user_id))
            .order_by(Couple.closed_at.desc(), Couple.id.desc()).first())


def other_id(couple, me_id):
    return couple.partner_id if couple.inviter_id == me_id else couple.inviter_id


def other_name(couple, me_id):
    return couple.partner_name if couple.inviter_id == me_id else couple.inviter_name


def is_member(couple, me_id):
    return me_id in (couple.inviter_id, couple.partner_id)


def member_couple(couple_id, user, statuses=("active", "closed")):
    """The couple if `user` belongs to it (and it is in one of `statuses`), else 404."""
    couple = db.session.get(Couple, couple_id)
    if not couple or not is_member(couple, user.id) or couple.status not in statuses:
        abort(404, description="Este universo no existe o no es el tuyo.")
    return couple


def my_book(user, need_active=False):
    """The couple whose book `user` is reading (the open one, or else the last closed one).
    With `need_active` the book must be open for writing and not blocked."""
    couple = open_couple(user.id)
    if couple is None or couple.status != "active":
        if need_active:
            abort(409 if (couple or last_closed(user.id)) else 404,
                  description="El libro está cerrado o aún no empezó: ya no se puede escribir en él." if (couple or last_closed(user.id))
                  else "Todavía no tienes un universo de pareja.")
        couple = last_closed(user.id)
    if couple is None:
        abort(404, description="Todavía no tienes un universo de pareja.")
    other = other_id(couple, user.id)
    if need_active and other and S.blocked_between(user.id, other):
        abort(403, description="No se puede escribir en este libro ahora mismo.")
    return couple


def person_card(couple, me_id, cards):
    oid = other_id(couple, me_id)
    card = cards.get(oid) if oid else None
    return card or {"id": None, "username": None, "name": other_name(couple, me_id) or "Cuenta eliminada", "avatar": None}


def couple_dict(couple, me_id, cards):
    return {
        "id": couple.id, "status": couple.status, "startedOn": couple.started_on,
        "createdAt": iso(couple.created_at), "acceptedAt": iso(couple.accepted_at), "closedAt": iso(couple.closed_at),
        "iInvited": couple.inviter_id == me_id, "message": couple.message or "", "closedByMe": couple.closed_by == me_id if couple.closed_by else False,
        "partner": person_card(couple, me_id, cards),
    }


def excerpt(text, n=140):
    text = " ".join((text or "").split())
    return text[:n] + ("…" if len(text) > n else "")


def letter_visible(letter, me_id):
    """May `me_id` see this letter in their own book? The author sees their drafts and what
    they sent; the other person only sees what was sent. Each may keep one out of their own view."""
    if letter.withdrawn_at:
        return False
    if letter.author_id == me_id:
        return letter.hidden_author_at is None
    return letter.status == "sent" and letter.hidden_partner_at is None


def letter_dict(letter, me_id, full=False):
    mine = letter.author_id == me_id
    out = {
        "id": letter.id, "status": letter.status, "mine": mine, "authorName": letter.author_name,
        "subject": letter.subject, "dedication": letter.dedication or "", "stationery": letter.stationery, "seal": letter.seal,
        "words": letter.word_count or 0, "excerpt": excerpt(letter.content), "chapterId": letter.chapter_id,
        "createdAt": iso(letter.created_at), "updatedAt": iso(letter.updated_at), "sentAt": iso(letter.sent_at),
        "read": letter.read_at is not None, "readAt": iso(letter.read_at) if mine else None,
    }
    if full:
        out["content"] = letter.content
    return out


def object_dict(obj, me_id):
    return {
        "id": obj.id, "kind": obj.kind, "title": obj.title, "body": obj.body, "source": obj.source or "", "url": obj.url or "",
        "photoUrl": f"/api/pareja/media/{obj.media_id}" if obj.media_id else None,
        "music": {"provider": obj.music_provider, "id": obj.music_id, "artworkUrl": obj.artwork_url, "previewUrl": obj.preview_url,
                  "storeUrl": obj.store_url} if obj.music_id else None, "chapterId": obj.chapter_id,
        "happenedOn": obj.happened_on, "createdAt": iso(obj.created_at), "authorName": obj.author_name,
        "mine": obj.author_id == me_id,
    }


def plan_dict(plan, me_id):
    return {
        "id": plan.id, "title": plan.title, "note": plan.note, "place": plan.place or "", "plannedFor": plan.planned_for,
        "status": plan.status, "memory": plan.memory or "", "authorName": plan.author_name, "mine": plan.author_id == me_id,
        "createdAt": iso(plan.created_at), "doneAt": iso(plan.done_at),
    }


def clean_date(value):
    """YYYY-MM-DD or None (the couple's own dates are never guessed)."""
    from datetime import date

    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return date.fromisoformat(value.strip()[:10]).isoformat()
    except ValueError:
        abort(400, description="La fecha no es válida (usa año-mes-día).")


def short(value, n):
    return (value if isinstance(value, str) else "").strip()[:n]


def word_count(text):
    return len([w for w in (text or "").split() if w.strip()])


def entry_sort_key(entry):
    return (entry["date"] or "", entry["createdAt"] or "", entry["id"])


def recent_unread(user_id, couple_id):
    return CoupleLetter.query.filter(
        CoupleLetter.couple_id == couple_id, CoupleLetter.status == "sent", CoupleLetter.author_id != user_id,
        CoupleLetter.read_at.is_(None), CoupleLetter.hidden_partner_at.is_(None), CoupleLetter.withdrawn_at.is_(None)).count()


def planned_count(couple_id):
    """Dates agreed and still to live."""
    return CouplePlan.query.filter_by(couple_id=couple_id, status="planned", withdrawn_at=None).count()


def proposals_for(user_id, couple_id):
    """Dates the other person proposed and that wait for an answer."""
    return CouplePlan.query.filter(CouplePlan.couple_id == couple_id, CouplePlan.status == "proposed",
                                   CouplePlan.author_id != user_id, CouplePlan.withdrawn_at.is_(None)).count()
