"""
Following in the Tertulia: people and classic poets.

Following is one-way and public-facing (friendship stays the private, reciprocal tie). The policy is a
property of the *followed* profile:

* open profile (default): following is immediate (`status = "active"`);
* private profile (`SocialProfile.is_private`): following creates a `pending` request the owner approves.

Blocks end any following in both directions and forbid new ones. Classic poets are followed by their
Wikidata id and need no approval.
"""
import re
from datetime import datetime

from flask import Blueprint, request

from models import User, db
from services import social as S
from services.serializers import iso
from social_models import Follow, Notification, Publication, PoetFollow, SocialProfile

from .common import fail, ok
from .social import _int, _page, _payload, people

bp = Blueprint("follows", __name__, url_prefix="/api/social")

QID_RE = re.compile(r"^Q\d{1,12}$")
MAX_POET_FOLLOWS = 500


def _cards(ids):
    """Person cards (with follow state) for the given user ids, in that order."""
    me = S.require_social()
    ids = [i for i in ids if i not in S.hidden_ids(me.id)]
    users = {u.id: u for u in User.query.filter(User.id.in_(ids)).all()} if ids else {}
    return [S.person_card(me, users[i]) for i in ids if i in users]


@bp.post("/follow")
def follow():
    user = S.require_social()
    S.ensure_profile(user)
    other_id = _int(_payload().get("userId"))
    other = db.session.get(User, other_id) if other_id else None
    if other is None or other.id == user.id or S.blocked_between(user.id, other.id):
        return fail("Esta persona no está disponible.", 404)
    profile = S.ensure_profile(other)
    if not (profile.discoverable or S.link_between(user.id, other.id)):
        return fail("Esta persona no está disponible.", 404)
    row = S.follow_row(user.id, other.id)
    if row:  # idempotent
        return ok({"state": row.status})
    S.rate_limit(Follow.query.filter_by(follower_id=user.id), Follow.created_at, "follow")
    status = "pending" if profile.is_private and not S.are_friends(user.id, other.id) else "active"
    row = Follow(follower_id=user.id, followed_id=other.id, status=status,
                 responded_at=datetime.utcnow() if status == "active" else None)
    db.session.add(row)
    db.session.flush()
    S.notify(other.id, "follow_request" if status == "pending" else "follow", user.id, row.id)
    db.session.commit()
    return ok({"state": status}, 201)


@bp.delete("/follow/<int:other_id>")
def unfollow(other_id):
    user = S.require_social()
    row = S.follow_row(user.id, other_id)
    if row:
        Notification.query.filter(Notification.user_id == other_id, Notification.kind.in_(("follow", "follow_request")),
                                  Notification.ref_id == row.id).delete(synchronize_session=False)
        db.session.delete(row)
        db.session.commit()
    return ok({"state": "none"})


@bp.get("/following")
def following():
    user = S.require_social()
    offset, limit = _page()
    rows = (Follow.query.filter_by(follower_id=user.id, status="active")
            .order_by(Follow.created_at.desc(), Follow.id.desc()).offset(offset).limit(limit + 1).all())
    more = len(rows) > limit
    cards = _cards([r.followed_id for r in rows[:limit]])
    return ok({"items": cards, "more": more})


@bp.get("/followers")
def followers():
    user = S.require_social()
    offset, limit = _page()
    rows = (Follow.query.filter_by(followed_id=user.id, status="active")
            .order_by(Follow.created_at.desc(), Follow.id.desc()).offset(offset).limit(limit + 1).all())
    more = len(rows) > limit
    cards = _cards([r.follower_id for r in rows[:limit]])
    return ok({"items": cards, "more": more})


@bp.get("/follow-requests")
def follow_requests():
    user = S.require_social()
    rows = Follow.query.filter_by(followed_id=user.id, status="pending").order_by(Follow.created_at.desc()).limit(100).all()
    hidden = S.hidden_ids(user.id)
    rows = [r for r in rows if r.follower_id not in hidden]
    cards = people(r.follower_id for r in rows)
    return ok([{"id": r.id, "person": cards.get(r.follower_id), "createdAt": iso(r.created_at)} for r in rows])


def _pending_for(row_id, user):
    row = db.session.get(Follow, row_id)
    if not row or row.followed_id != user.id or row.status != "pending" or S.blocked_between(user.id, row.follower_id):
        return None
    return row


@bp.post("/follow-requests/<int:row_id>/accept")
def accept_follow(row_id):
    user = S.require_social()
    row = _pending_for(row_id, user)
    if not row:
        return fail("Esta solicitud ya no está pendiente.", 404)
    row.status, row.responded_at = "active", datetime.utcnow()
    Notification.query.filter_by(user_id=user.id, kind="follow_request", ref_id=row.id).update(
        {"read_at": datetime.utcnow()}, synchronize_session=False)
    S.notify(row.follower_id, "follow_accept", user.id, row.id)
    db.session.commit()
    return ok({"state": "active"})


@bp.post("/follow-requests/<int:row_id>/decline")
def decline_follow(row_id):
    user = S.require_social()
    row = _pending_for(row_id, user)
    if not row:
        return fail("Esta solicitud ya no está pendiente.", 404)
    Notification.query.filter_by(user_id=user.id, kind="follow_request", ref_id=row.id).delete(synchronize_session=False)
    db.session.delete(row)  # a declined request leaves no trace: they can ask again, and are never told
    db.session.commit()
    return ok({"state": "none"})


@bp.delete("/followers/<int:other_id>")
def remove_follower(other_id):
    user = S.require_social()
    row = S.follow_row(other_id, user.id)
    if row:
        db.session.delete(row)
        db.session.commit()
    return ok({"removed": True})


# ── classic poets ─────────────────────────────────────────────────────────


@bp.get("/poet-follows")
def poet_follows():
    user = S.require_social()
    rows = PoetFollow.query.filter_by(user_id=user.id).order_by(PoetFollow.created_at.desc()).all()
    return ok([r.poet_qid for r in rows])


@bp.post("/poet-follows")
def follow_poet():
    user = S.require_social()
    qid = str(_payload().get("qid") or "").strip().upper()
    if not QID_RE.match(qid):
        return fail("Poeta no válido.")
    if not PoetFollow.query.filter_by(user_id=user.id, poet_qid=qid).first():
        if PoetFollow.query.filter_by(user_id=user.id).count() >= MAX_POET_FOLLOWS:
            return fail("Sigues a muchos poetas: deja de seguir a alguno para añadir otro.")
        db.session.add(PoetFollow(user_id=user.id, poet_qid=qid))
        db.session.commit()
    return ok({"following": True}, 201)


@bp.delete("/poet-follows/<qid>")
def unfollow_poet(qid):
    user = S.require_social()
    PoetFollow.query.filter_by(user_id=user.id, poet_qid=qid.upper()).delete(synchronize_session=False)
    db.session.commit()
    return ok({"following": False})


# ── readers who publish poetry ────────────────────────────────────────────


@bp.get("/poets")
def user_poets():
    """Readers with at least one public poem, shown beside the classic poets (`kind: "user"`).
    Private profiles, blocked people and the caller themself are not listed."""
    user = S.require_social()
    S.ensure_profile(user)
    hidden = S.hidden_ids(user.id)
    rows = (db.session.query(Publication.author_id, db.func.count(Publication.id), db.func.max(Publication.published_at))
            .filter(Publication.kind == "poema", Publication.is_public.is_(True), Publication.audience == "friends",
                    Publication.withdrawn_at.is_(None), Publication.id.notin_(S.flagged_publication_ids() or {0}))
            .group_by(Publication.author_id).order_by(db.func.max(Publication.published_at).desc()).limit(200).all())
    cards = []
    for author_id, count, _last in rows:
        if author_id in hidden:
            continue
        author = db.session.get(User, author_id)
        profile = db.session.get(SocialProfile, author_id)
        if author is None or profile is None or (profile.is_private and author_id != user.id and not S.are_friends(user.id, author_id)
                                                   and S.follow_state(user.id, author_id) != "active"):
            continue
        card = S.person_card(user, author, profile)
        card["poemCount"] = count
        card["followers"] = S.follower_count(author_id)
        cards.append(card)
    return ok(cards)
