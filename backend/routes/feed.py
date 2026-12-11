"""Feeds, reports and mutes of the public Tertulia. Every item is checked on the server (services/feed.py, services/social.py)."""
from datetime import datetime

from flask import Blueprint, request

from models import User, db
from services import feed as F
from services import social as S
from social_models import FeedHide, Publication, Report, UserMute

from .common import fail, ok
from .social import GONE, _int, _payload, people

bp = Blueprint("feed", __name__, url_prefix="/api")

REPORT_REASONS = {
    "spam": "Es spam o publicidad",
    "acoso": "Acoso o trato hostil",
    "odio": "Discurso de odio",
    "sexual": "Contenido sexual explícito",
    "plagio": "Plagio o texto ajeno sin permiso",
    "otro": "Otro motivo",
}


@bp.get("/feed")
def feed():
    user = S.require_social()
    S.ensure_profile(user)
    tab = request.args.get("tab", "para-ti")
    if tab not in ("para-ti", "siguiendo"):
        return fail("Pestaña no válida.")
    offset = max(0, _int(request.args.get("offset"), 0))
    limit = min(24, max(1, _int(request.args.get("limit"), 12)))
    rows, reasons, more = F.build(user, tab, offset, limit)
    cards = people(r.author_id for r in rows)
    items = []
    for r in rows:
        c = S.publication_card(r)
        c["author"] = cards.get(r.author_id, GONE)
        c["reasons"] = reasons.get(r.id, [])
        items.append(c)
    return ok({"items": items, "more": more, "next": offset + limit if more else None})


@bp.post("/feed/hide")
def hide():
    user = S.require_social()
    pub = db.session.get(Publication, _int(_payload().get("publicationId")) or 0)
    if not pub or not S.can_read_publication(pub, user.id):
        return fail("Esta publicación no está disponible.", 404)
    if not FeedHide.query.filter_by(user_id=user.id, publication_id=pub.id).first():
        db.session.add(FeedHide(user_id=user.id, publication_id=pub.id))
        db.session.commit()
    return ok({"hidden": True})


@bp.delete("/feed/hide/<int:pub_id>")
def unhide(pub_id):
    user = S.require_social()
    FeedHide.query.filter_by(user_id=user.id, publication_id=pub_id).delete(synchronize_session=False)
    db.session.commit()
    return ok({"hidden": False})


@bp.get("/social/mutes")
def mutes():
    user = S.require_social()
    ids = list(F.muted_ids(user.id))
    cards = people(ids)
    return ok([cards[i] for i in ids if i in cards])


@bp.post("/social/mutes")
def mute():
    user = S.require_social()
    other = db.session.get(User, _int(_payload().get("userId")) or 0)
    if other is None or other.id == user.id:
        return fail("No se puede silenciar a esa cuenta.")
    if not UserMute.query.filter_by(user_id=user.id, muted_id=other.id).first():
        db.session.add(UserMute(user_id=user.id, muted_id=other.id))
        db.session.commit()
    return ok({"muted": True})


@bp.delete("/social/mutes/<int:other_id>")
def unmute(other_id):
    user = S.require_social()
    UserMute.query.filter_by(user_id=user.id, muted_id=other_id).delete(synchronize_session=False)
    db.session.commit()
    return ok({"muted": False})


@bp.get("/reports/reasons")
def report_reasons():
    S.require_social()
    return ok([{"key": k, "label": v} for k, v in REPORT_REASONS.items()])


@bp.post("/reports")
def report():
    """Report a publication you can read. Idempotent per reader; the author is never told who reported."""
    user = S.require_social()
    data = _payload()
    pub = db.session.get(Publication, _int(data.get("publicationId")) or 0)
    if not pub or not S.can_read_publication(pub, user.id):
        return fail("Esta publicación no está disponible.", 404)
    if pub.author_id == user.id:
        return fail("No puedes denunciar tu propia publicación.")
    reason = data.get("reason")
    if reason not in REPORT_REASONS:
        return fail("Elige un motivo.")
    if not Report.query.filter_by(reporter_id=user.id, publication_id=pub.id).first():
        S.rate_limit(Report.query.filter_by(reporter_id=user.id), Report.created_at, "report")
        db.session.add(Report(reporter_id=user.id, publication_id=pub.id, reason=reason,
                              note=(str(data.get("note") or "").strip()[:500] or None)))
        db.session.commit()
    return ok({"reported": True}, 201)


@bp.get("/social/readers/suggested")
def suggested():
    user = S.require_social()
    S.ensure_profile(user)
    out = []
    for score, profile, reasons in F.suggested_readers(user):
        other = db.session.get(User, profile.user_id)
        card = S.person_card(user, other, profile)
        card["reasons"] = reasons
        out.append(card)
    return ok(out)
