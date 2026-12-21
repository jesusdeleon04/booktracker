"""
Secret Societies: who may open a society, and what each piece looks like.

One rule runs through every route: a society is readable only by its members,
checked on every request. A society you are not in looks like one that does not
exist (404). Nothing here feeds a profile, a feed or a recommendation.
"""
import re
import secrets
from datetime import datetime, timedelta

from flask import abort

from models import db
from services import social as S
from services.serializers import iso
from societies_models import (Society, SocietyBallot, SocietyEvent, SocietyInvite, SocietyMember, SocietyMessage,
                              SocietyProposal, SocietyReaction, SocietyTopic, SocietyVote)

MAX_MEMBERS = 30
MAX_SOCIETIES_PER_PERSON = 5
MAX_TOPICS = 24
MAX_MESSAGE_CHARS = 4000
MAX_EMBLEM_BYTES = 300 * 1024
MAX_PROPOSALS = 12
MAX_PENDING_INVITES = 10
ROLES = ("captain", "guardian", "member")
KINDS = ("text", "verse", "poem", "quote", "book")
SEALS = ("candle", "quill", "anchor", "question")
BALLOT_KINDS = ("anthem", "emblem")
GENERAL = "General"
DEFAULT_OATH = ("Entramos a esta sociedad para leer y escribir con libertad, para escuchar antes de contestar "
                "y para cuidar lo que aquí se dice. Lo que se comparte en la cueva se queda en la cueva.")
HOUSE_TOPICS = ("Muerte", "Amor", "Moral", "Pecado", "Libertad", "Soledad", "Tiempo", "Dios", "Locura", "Belleza",
                "Guerra", "Exilio", "Memoria", "Poder", "Naturaleza", "Rebeldía")

S.LIMITS.setdefault("society_create", (5, timedelta(days=1)))
S.LIMITS.setdefault("society_message", (600, timedelta(days=1)))
S.LIMITS.setdefault("society_invite", (30, timedelta(days=1)))
S.LIMITS.setdefault("society_proposal", (40, timedelta(days=1)))


def now():
    return datetime.utcnow()


def short(value, limit):
    return re.sub(r"\s+", " ", str(value or "")).strip()[:limit]


def long_text(value, limit):
    return str(value or "").replace("\r\n", "\n").strip()[:limit]


def member_of(society_id, user_id):
    return SocietyMember.query.filter_by(society_id=society_id, user_id=user_id).first()


def my_society(user, society_id):
    """(society, my membership); 404 when it does not exist or the caller is not in it."""
    member = member_of(society_id, user.id)
    society = db.session.get(Society, society_id) if member else None
    if not society:
        abort(404, description="Esta sociedad no existe o no estás en ella.")
    return society, member


def need_guardian(member):
    if member.role not in ("captain", "guardian"):
        abort(403, description="Solo el Capitán o los Guardianes pueden hacer esto.")


def need_captain(member):
    if member.role != "captain":
        abort(403, description="Solo el Capitán puede hacer esto.")


def count_societies(user_id):
    return SocietyMember.query.filter_by(user_id=user_id).count()


def log(society_id, kind, text):
    db.session.add(SocietyEvent(society_id=society_id, kind=kind, text=short(text, 300)))


def system_message(society, text):
    general = SocietyTopic.query.filter_by(society_id=society.id, is_general=True).first()
    if general:
        db.session.add(SocietyMessage(society_id=society.id, topic_id=general.id, author_name="", kind="system", body=short(text, 300)))


def add_topic(society_id, name, general=False):
    name = short(name, 40)
    if not name:
        return None
    existing = SocietyTopic.query.filter(SocietyTopic.society_id == society_id, db.func.lower(SocietyTopic.name) == name.lower()).first()
    if existing:
        return existing
    position = SocietyTopic.query.filter_by(society_id=society_id).count()
    topic = SocietyTopic(society_id=society_id, name=name, position=position, is_general=general)
    db.session.add(topic)
    db.session.flush()
    return topic


def new_code():
    return secrets.token_urlsafe(12)


def usable(invite):
    return bool(invite and not invite.revoked_at and invite.uses < invite.max_uses and invite.expires_at > now())


# ── serializers ───────────────────────────────────────────────────────────


def member_dict(m, cards, viewer):
    card = cards.get(m.user_id) or S_GONE
    return {
        "userId": m.user_id, "role": m.role, "alias": m.alias, "name": m.alias or card["name"] or m.name,
        "realName": (card["name"] or m.name) if (viewer.role == "captain" and m.alias) else None,
        "avatar": card.get("avatar"), "joinedAt": iso(m.joined_at),
    }


S_GONE = {"id": None, "username": None, "name": "Cuenta eliminada", "avatar": None}


def society_dict(society, me, member_count=None, unread=None):
    return {
        "id": society.id, "name": society.name, "motto": society.motto or "", "oath": society.oath or DEFAULT_OATH,
        "emblem": f"/api/sociedades/{society.id}/emblem?v={society.emblem_version}" if society.emblem_data else None,
        "anthem": society.anthem, "role": me.role, "alias": me.alias, "members": member_count,
        "unread": unread or 0, "createdAt": iso(society.created_at),
    }


def unread_count(society_id, member):
    return SocietyMessage.query.filter(SocietyMessage.society_id == society_id, SocietyMessage.id > member.last_read_id,
                                       SocietyMessage.deleted_at.is_(None), SocietyMessage.author_id != member.user_id).count()


def message_dict(msg, me_id, reactions, members):
    mine = {r.seal for r in reactions if r.user_id == me_id}
    counts = {}
    for r in reactions:
        counts[r.seal] = counts.get(r.seal, 0) + 1
    author = members.get(msg.author_id)
    if msg.deleted_at:
        return {"id": msg.id, "topicId": msg.topic_id, "deleted": True, "createdAt": iso(msg.created_at), "replyTo": msg.reply_to_id}
    return {
        "id": msg.id, "topicId": msg.topic_id, "kind": msg.kind, "body": msg.body, "meta": msg.meta or None,
        "authorId": msg.author_id, "author": (author.alias or author.name) if author else (msg.author_name or "Cuenta eliminada"),
        "mine": msg.author_id == me_id, "replyTo": msg.reply_to_id, "pinned": bool(msg.pinned_at),
        "seals": counts, "mySeals": sorted(mine), "createdAt": iso(msg.created_at), "deleted": False,
    }


def messages_dicts(rows, me_id, society_id):
    ids = [m.id for m in rows]
    reactions = SocietyReaction.query.filter(SocietyReaction.message_id.in_(ids)).all() if ids else []
    by_msg = {}
    for r in reactions:
        by_msg.setdefault(r.message_id, []).append(r)
    members = {m.user_id: m for m in SocietyMember.query.filter_by(society_id=society_id).all()}
    return [message_dict(m, me_id, by_msg.get(m.id, []), members) for m in rows]


# ── ballots ───────────────────────────────────────────────────────────────


def tally(ballot):
    rows = (db.session.query(SocietyVote.proposal_id, db.func.count(SocietyVote.id))
            .filter(SocietyVote.ballot_id == ballot.id).group_by(SocietyVote.proposal_id).all())
    return {pid: n for pid, n in rows}


def apply_winner(society, ballot, proposal):
    """The elected proposal becomes the society's anthem or emblem."""
    ballot.status = "closed"
    ballot.closed_at = now()
    ballot.winner_id = proposal.id
    if ballot.kind == "anthem":
        society.anthem = proposal.song
        log(society.id, "anthem", f"Nuevo himno: «{(proposal.song or {}).get('title', '')}» de {(proposal.song or {}).get('artist', '')}.")
        system_message(society, f"La sociedad eligió su himno: «{(proposal.song or {}).get('title', '')}».")
    else:
        society.emblem_data = proposal.image_data
        society.emblem_mime = proposal.image_mime
        society.emblem_version = (society.emblem_version or 0) + 1
        log(society.id, "emblem", "Nuevo escudo elegido por votación.")
        system_message(society, "La sociedad eligió su escudo.")


def settle(society, ballot):
    """Closes a ballot whose time is up (or that a Guardian closes early). Ties wait for the Captain."""
    if ballot.status != "open":
        return
    proposals = SocietyProposal.query.filter_by(ballot_id=ballot.id, removed_at=None).order_by(SocietyProposal.id).all()
    counts = tally(ballot)
    if not proposals or not counts:
        ballot.status = "closed"
        ballot.closed_at = now()
        return
    top = max(counts.values())
    leaders = [p for p in proposals if counts.get(p.id, 0) == top]
    if len(leaders) == 1:
        apply_winner(society, ballot, leaders[0])
    else:
        ballot.status = "tied"


def refresh_ballots(society):
    for ballot in SocietyBallot.query.filter_by(society_id=society.id, status="open").all():
        if ballot.closes_at <= now():
            settle(society, ballot)
    db.session.flush()


def proposal_dict(p, counts, my_vote_id, society_id, ballot):
    out = {"id": p.id, "caption": p.caption or "", "votes": counts.get(p.id, 0), "mine": p.id == my_vote_id,
           "winner": ballot.winner_id == p.id, "createdAt": iso(p.created_at)}
    if ballot.kind == "anthem":
        out["song"] = p.song
    else:
        out["image"] = f"/api/sociedades/{society_id}/proposals/{p.id}/image"
    return out


def ballot_dict(ballot, me_id, society_id):
    proposals = SocietyProposal.query.filter_by(ballot_id=ballot.id, removed_at=None).order_by(SocietyProposal.id).all()
    counts = tally(ballot)
    vote = SocietyVote.query.filter_by(ballot_id=ballot.id, user_id=me_id).first()
    return {
        "id": ballot.id, "kind": ballot.kind, "status": ballot.status, "opensAt": iso(ballot.opened_at), "closesAt": iso(ballot.closes_at),
        "proposals": [proposal_dict(p, counts, vote.proposal_id if vote else None, society_id, ballot) for p in proposals],
        "totalVotes": sum(counts.values()),
    }
