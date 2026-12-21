"""
/api/sociedades — Secret Societies: private groups inside the Tertulia.

By invitation only. Roles: Capitán, Guardianes, Miembros. Inside: a chat by topic
(el corrillo), shared readings, votes for the anthem and the emblem, and the
cuaderno de actas. Everything is private to the members.
"""
import hashlib
from urllib.parse import urlparse
from datetime import timedelta

from flask import Blueprint, Response, abort, request
from models import Book, User, db, Writing
from services import pareja_music as M
from services import social as S
from services import anthem_sources as A
from services import societies as X
from services.http_client import SourceUnavailable
from services.poetry import catalog
from services.poetry.index import fold
from societies_models import (Society, SocietyBallot, SocietyEvent, SocietyInvite, SocietyMember, SocietyMessage,
                              SocietyProposal, SocietyReaction, SocietyTopic, SocietyVote, SocietyDayVerse, SocietyTopicProposal,
                             SocietyAnthemAudio, SocietyMemberVerse)

from .common import fail, ok
from .social import _int, _payload, people

bp = Blueprint("sociedades", __name__, url_prefix="/api/sociedades")


def _me():
    user = S.require_social()
    S.ensure_profile(user)
    return user


def _name(user):
    return S.display_name(user)[:120]


def _roster(society_id, viewer):
    rows = SocietyMember.query.filter_by(society_id=society_id).order_by(SocietyMember.joined_at, SocietyMember.id).all()
    cards = people([m.user_id for m in rows])
    order = {"captain": 0, "guardian": 1, "member": 2}
    verses = {v.member_id: v.body for v in SocietyMemberVerse.query.filter(SocietyMemberVerse.member_id.in_([m.id for m in rows])).all()}
    return [{**X.member_dict(m, cards, viewer), "verse": verses.get(m.id, ""), "mine": m.id == viewer.id}
            for m in sorted(rows, key=lambda m: (order[m.role], m.joined_at or X.now()))]


def _full(society, member, user):
    X.refresh_ballots(society)
    topics = SocietyTopic.query.filter_by(society_id=society.id).order_by(SocietyTopic.position, SocietyTopic.id).all()
    unread = {}
    for t in topics:
        unread[t.id] = SocietyMessage.query.filter(
            SocietyMessage.society_id == society.id, SocietyMessage.topic_id == t.id, SocietyMessage.id > member.last_read_id,
            SocietyMessage.deleted_at.is_(None), SocietyMessage.author_id != user.id).count()
    out = X.society_dict(society, member, SocietyMember.query.filter_by(society_id=society.id).count(), sum(unread.values()))
    out["topics"] = [{"id": t.id, "name": t.name, "general": t.is_general, "unread": unread[t.id]} for t in topics]
    out["roster"] = _roster(society.id, member)
    wishes = SocietyTopicProposal.query.filter_by(society_id=society.id).order_by(SocietyTopicProposal.id)
    if member.role == "member":
        wishes = wishes.filter_by(proposer_id=user.id)
    out["topicProposals"] = [{"id": p.id, "name": p.name, "by": p.proposer_name, "mine": p.proposer_id == user.id} for p in wishes.all()]
    verse = db.session.get(SocietyDayVerse, society.id)
    out["dayVerse"] = {"body": verse.body, "author": verse.author or ""} if verse else None
    ballots = {}
    for kind in X.BALLOT_KINDS:
        b = SocietyBallot.query.filter_by(society_id=society.id, kind=kind).order_by(SocietyBallot.id.desc()).first()
        ballots[kind] = {"id": b.id, "status": b.status, "closesAt": X.iso(b.closes_at)} if b and b.status != "closed" else None
    out["ballots"] = ballots
    return out


# ── the doorway: mine, found, join ────────────────────────────────────────


@bp.get("")
def mine():
    user = _me()
    rows = (db.session.query(SocietyMember, Society).join(Society, Society.id == SocietyMember.society_id)
            .filter(SocietyMember.user_id == user.id).order_by(Society.created_at.desc()).all())
    out = []
    for member, society in rows:
        count = SocietyMember.query.filter_by(society_id=society.id).count()
        out.append(X.society_dict(society, member, count, X.unread_count(society.id, member)))
    return ok({"societies": out, "limit": X.MAX_SOCIETIES_PER_PERSON, "houseTopics": list(X.HOUSE_TOPICS)})


@bp.post("")
def found():
    user = _me()
    data = _payload()
    name = X.short(data.get("name"), 80)
    if len(name) < 3:
        return fail("Dale un nombre a la sociedad (al menos 3 letras).")
    if X.count_societies(user.id) >= X.MAX_SOCIETIES_PER_PERSON:
        return fail(f"Ya perteneces a {X.MAX_SOCIETIES_PER_PERSON} sociedades: sal de alguna antes de fundar otra.", 409)
    S.rate_limit(SocietyEvent.query.filter(SocietyEvent.kind == "founded", SocietyEvent.text == f"user:{user.id}"), SocietyEvent.created_at, "society_create")
    society = Society(name=name, motto=X.short(data.get("motto"), 160) or None, oath=X.long_text(data.get("oath"), 1200) or None, created_by=user.id)
    db.session.add(society)
    db.session.flush()
    member = SocietyMember(society_id=society.id, user_id=user.id, role="captain", name=_name(user))
    db.session.add(member)
    X.add_topic(society.id, X.GENERAL, general=True)
    topics, seen = [], {X.GENERAL.lower()}
    for t in (data.get("topics") or []):
        clean = X.short(t, 40) if isinstance(t, str) else ""
        if clean and clean.lower() not in seen:
            seen.add(clean.lower())
            topics.append(clean)
    if not 3 <= len(topics) <= 6:
        return fail("Elige de 3 a 6 temas de la casa.")
    for t in topics:
        X.add_topic(society.id, t)
    X.log(society.id, "founded", f"{_name(user)} fundó la sociedad.")
    db.session.add(SocietyEvent(society_id=society.id, kind="founded", text=f"user:{user.id}"))  # rate-limit marker, hidden from the actas
    db.session.commit()
    return ok(_full(society, member, user), 201)


@bp.get("/invite/<code>")
def peek_invite(code):
    """What an invitation says before it is accepted: the society's name, motto and oath."""
    user = _me()
    invite = SocietyInvite.query.filter_by(code=code).first()
    if not X.usable(invite):
        abort(404, description="Esta invitación no existe, caducó o ya se usó.")
    society = db.session.get(Society, invite.society_id)
    already = X.member_of(society.id, user.id) is not None
    return ok({"name": society.name, "motto": society.motto or "", "oath": society.oath or X.DEFAULT_OATH,
               "members": SocietyMember.query.filter_by(society_id=society.id).count(), "already": already, "societyId": society.id,
               "emblem": f"/api/sociedades/invite/{code}/emblem" if society.emblem_data else None})


@bp.get("/invite/<code>/emblem")
def invite_emblem(code):
    _me()
    invite = SocietyInvite.query.filter_by(code=code).first()
    society = db.session.get(Society, invite.society_id) if X.usable(invite) else None
    if not society or not society.emblem_data:
        abort(404, description="Sin escudo.")
    return _image(society.emblem_data, society.emblem_mime)


@bp.post("/join")
def join():
    user = _me()
    code = X.short(_payload().get("code"), 60)
    invite = SocietyInvite.query.filter_by(code=code).first()
    if not X.usable(invite):
        return fail("Esta invitación no existe, caducó o ya se usó.", 404)
    society = db.session.get(Society, invite.society_id)
    existing = X.member_of(society.id, user.id)
    if existing:
        return ok(_full(society, existing, user))
    if X.count_societies(user.id) >= X.MAX_SOCIETIES_PER_PERSON:
        return fail(f"Ya perteneces a {X.MAX_SOCIETIES_PER_PERSON} sociedades: sal de alguna antes de entrar en otra.", 409)
    if SocietyMember.query.filter_by(society_id=society.id).count() >= X.MAX_MEMBERS:
        return fail(f"Esta sociedad ya tiene {X.MAX_MEMBERS} miembros.", 409)
    alias = X.short(_payload().get("alias"), 40) or None
    member = SocietyMember(society_id=society.id, user_id=user.id, role="member", name=_name(user), alias=alias)
    db.session.add(member)
    invite.uses += 1
    shown = alias or _name(user)
    X.log(society.id, "joined", f"{shown} entró en la sociedad.")
    X.system_message(society, f"{shown} se unió a la sociedad.")
    db.session.commit()
    return ok(_full(society, member, user), 201)


# ── one society ───────────────────────────────────────────────────────────


@bp.get("/<int:sid>")
def detail(sid):
    user = _me()
    society, member = X.my_society(user, sid)
    out = _full(society, member, user)
    db.session.commit()
    return ok(out)


@bp.patch("/<int:sid>")
def edit(sid):
    user = _me()
    society, member = X.my_society(user, sid)
    X.need_guardian(member)
    data = _payload()
    if "name" in data:
        name = X.short(data.get("name"), 80)
        if len(name) < 3:
            return fail("El nombre necesita al menos 3 letras.")
        society.name = name
    if "motto" in data:
        society.motto = X.short(data.get("motto"), 160) or None
    if "oath" in data:
        society.oath = X.long_text(data.get("oath"), 1200) or None
        X.log(society.id, "oath", "Se reescribió el juramento.")
    db.session.commit()
    return ok(_full(society, member, user))


@bp.patch("/<int:sid>/me")
def edit_me(sid):
    user = _me()
    society, member = X.my_society(user, sid)
    member.alias = X.short(_payload().get("alias"), 40) or None
    db.session.commit()
    return ok(_full(society, member, user))


@bp.post("/<int:sid>/leave")
def leave(sid):
    user = _me()
    society, member = X.my_society(user, sid)
    others = SocietyMember.query.filter(SocietyMember.society_id == sid, SocietyMember.user_id != user.id).order_by(SocietyMember.joined_at).all()
    if member.role == "captain" and others:
        heir = next((m for m in others if m.role == "guardian"), others[0])
        heir.role = "captain"
        X.log(sid, "role", f"{heir.alias or heir.name} es ahora Capitán.")
    shown = member.alias or member.name
    if not others:
        db.session.delete(society)  # the last person out closes the door (everything hangs from it, ON DELETE CASCADE)
    else:
        db.session.delete(member)
        X.log(sid, "left", f"{shown} dejó la sociedad.")
        X.system_message(society, f"{shown} dejó la sociedad.")
    db.session.commit()
    return ok({"left": True})


@bp.post("/<int:sid>/dissolve")
def dissolve(sid):
    user = _me()
    society, member = X.my_society(user, sid)
    X.need_captain(member)
    if _payload().get("confirm") != society.name:
        return fail("Para disolverla escribe el nombre exacto de la sociedad.")
    db.session.delete(society)
    db.session.commit()
    return ok({"dissolved": True})


# ── members ───────────────────────────────────────────────────────────────


@bp.patch("/<int:sid>/members/<int:uid>")
def set_role(sid, uid):
    """Only the Captain names Guardians, or hands over the captaincy."""
    user = _me()
    society, me = X.my_society(user, sid)
    X.need_captain(me)
    target = X.member_of(sid, uid)
    role = _payload().get("role")
    if not target or uid == user.id or role not in ("guardian", "member", "captain"):
        return fail("No se puede cambiar ese cargo.", 400)
    if role == "captain":
        me.role = "guardian"
    target.role = role
    X.log(sid, "role", f"{target.alias or target.name} ahora es {'Capitán' if role == 'captain' else 'Guardián' if role == 'guardian' else 'Miembro'}.")
    db.session.commit()
    return ok(_full(society, X.member_of(sid, user.id), user))


@bp.delete("/<int:sid>/members/<int:uid>")
def expel(sid, uid):
    user = _me()
    society, me = X.my_society(user, sid)
    X.need_guardian(me)
    target = X.member_of(sid, uid)
    if not target or uid == user.id or target.role == "captain" or (target.role == "guardian" and me.role != "captain"):
        return fail("No puedes expulsar a esa persona.", 403)
    shown = target.alias or target.name
    db.session.delete(target)
    X.log(sid, "left", f"{shown} salió de la sociedad.")
    db.session.commit()
    return ok(_full(society, me, user))


# ── invitations ───────────────────────────────────────────────────────────


@bp.get("/<int:sid>/invites")
def list_invites(sid):
    user = _me()
    _, me = X.my_society(user, sid)
    X.need_guardian(me)
    rows = SocietyInvite.query.filter_by(society_id=sid, revoked_at=None).order_by(SocietyInvite.id.desc()).all()
    return ok([{"id": i.id, "code": i.code, "expiresAt": X.iso(i.expires_at), "maxUses": i.max_uses, "uses": i.uses, "usable": X.usable(i)} for i in rows])


@bp.post("/<int:sid>/invites")
def create_invite(sid):
    user = _me()
    _, me = X.my_society(user, sid)
    X.need_guardian(me)
    data = _payload()
    days = min(30, max(1, _int(data.get("days"), 7)))
    uses = min(30, max(1, _int(data.get("uses"), 1)))
    S.rate_limit(SocietyInvite.query.filter_by(created_by=user.id), SocietyInvite.created_at, "society_invite")
    if sum(1 for i in SocietyInvite.query.filter_by(society_id=sid, revoked_at=None).all() if X.usable(i)) >= X.MAX_PENDING_INVITES:
        return fail(f"Ya hay {X.MAX_PENDING_INVITES} invitaciones sin usar: revoca alguna.", 409)
    invite = SocietyInvite(society_id=sid, code=X.new_code(), created_by=user.id, expires_at=X.now() + timedelta(days=days), max_uses=uses)
    db.session.add(invite)
    db.session.commit()
    return ok({"id": invite.id, "code": invite.code, "expiresAt": X.iso(invite.expires_at), "maxUses": invite.max_uses, "uses": 0, "usable": True}, 201)


@bp.delete("/<int:sid>/invites/<int:iid>")
def revoke_invite(sid, iid):
    user = _me()
    _, me = X.my_society(user, sid)
    X.need_guardian(me)
    invite = db.session.get(SocietyInvite, iid)
    if not invite or invite.society_id != sid:
        abort(404, description="Invitación no encontrada.")
    invite.revoked_at = X.now()
    db.session.commit()
    return ok({"revoked": True})


# ── topics ────────────────────────────────────────────────────────────────


@bp.post("/<int:sid>/topics")
def create_topic(sid):
    user = _me()
    _, me = X.my_society(user, sid)
    X.need_guardian(me)
    if SocietyTopic.query.filter_by(society_id=sid).count() >= X.MAX_TOPICS:
        return fail(f"Ya hay {X.MAX_TOPICS} temas.", 409)
    topic = X.add_topic(sid, _payload().get("name"))
    if not topic:
        return fail("Escribe el nombre del tema.")
    db.session.commit()
    return ok({"id": topic.id, "name": topic.name, "general": topic.is_general}, 201)


@bp.delete("/<int:sid>/topics/<int:tid>")
def delete_topic(sid, tid):
    user = _me()
    _, me = X.my_society(user, sid)
    X.need_guardian(me)
    topic = db.session.get(SocietyTopic, tid)
    if not topic or topic.society_id != sid or topic.is_general:
        return fail("Ese tema no se puede quitar.", 400)
    db.session.delete(topic)
    db.session.commit()
    return ok({"deleted": True})


# ── el corrillo: messages ─────────────────────────────────────────────────


@bp.get("/<int:sid>/messages")
def list_messages(sid):
    """`topic` filters by table; `after` returns only newer messages (polling); `before` pages backwards; `kind=reading` is the mesa de lecturas."""
    user = _me()
    _, me = X.my_society(user, sid)
    q = SocietyMessage.query.filter(SocietyMessage.society_id == sid)
    topic = _int(request.args.get("topic"))
    if topic:
        q = q.filter(SocietyMessage.topic_id == topic)
    if request.args.get("kind") == "reading":
        q = q.filter(SocietyMessage.kind.in_(("poem", "quote", "book", "verse")), SocietyMessage.deleted_at.is_(None))
    after, before = _int(request.args.get("after")), _int(request.args.get("before"))
    limit = min(100, max(1, _int(request.args.get("limit"), 50)))
    if after:
        rows = q.filter(SocietyMessage.id > after).order_by(SocietyMessage.id).limit(limit).all()
    else:
        if before:
            q = q.filter(SocietyMessage.id < before)
        rows = list(reversed(q.order_by(SocietyMessage.id.desc()).limit(limit).all()))
    out = X.messages_dicts(rows, user.id, sid)
    if rows and not request.args.get("kind") == "reading":
        me.last_read_id = max(me.last_read_id, max(m.id for m in rows))
        db.session.commit()
    pinned = None
    if topic and not after and not before:
        pin = (SocietyMessage.query.filter(SocietyMessage.society_id == sid, SocietyMessage.topic_id == topic, SocietyMessage.pinned_at.isnot(None),
                                           SocietyMessage.deleted_at.is_(None)).order_by(SocietyMessage.pinned_at.desc()).first())
        pinned = X.messages_dicts([pin], user.id, sid)[0] if pin else None
    return ok({"messages": out, "pinned": pinned, "more": len(rows) == limit})


@bp.post("/<int:sid>/messages")
def post_message(sid):
    user = _me()
    society, me = X.my_society(user, sid)
    data = _payload()
    topic = db.session.get(SocietyTopic, _int(data.get("topicId"), 0))
    if not topic or topic.society_id != sid:
        return fail("Elige un tema para escribir.")
    kind = data.get("kind") if data.get("kind") in X.KINDS else "text"
    raw = data.get("meta")
    # a poem picked from Poesía or from the sender's own writings: the server loads its text, the browser's is ignored
    imported = isinstance(raw, dict) and kind in ("poem", "verse") and (raw.get("poemId") or raw.get("writingId"))
    if imported:
        body, imported_meta, problem = _imported_piece(user, kind, raw)
        if problem:
            return problem
    else:
        body = X.long_text(data.get("body"), X.MAX_MESSAGE_CHARS)
        if not body:
            return fail("Escribe algo antes de enviarlo.")
    key = X.short(data.get("clientKey"), 64) or None
    if key:
        dup = SocietyMessage.query.filter_by(society_id=sid, author_id=user.id, client_key=key).first()
        if dup:
            return ok(X.messages_dicts([dup], user.id, sid)[0])
    S.rate_limit(SocietyMessage.query.filter_by(author_id=user.id), SocietyMessage.created_at, "society_message")
    meta = None
    if imported:
        meta = imported_meta
    elif isinstance(raw, dict) and kind in ("poem", "quote", "book"):
        meta, problem = _message_meta(user, kind, raw)
        if problem:
            return problem
    reply = db.session.get(SocietyMessage, _int(data.get("replyTo"), 0))
    msg = SocietyMessage(society_id=sid, topic_id=topic.id, author_id=user.id, author_name=_name(user), kind=kind, body=body, meta=meta,
                         reply_to_id=reply.id if reply and reply.society_id == sid else None, client_key=key)
    db.session.add(msg)
    db.session.flush()
    me.last_read_id = max(me.last_read_id, msg.id)
    db.session.commit()
    return ok(X.messages_dicts([msg], user.id, sid)[0], 201)


# hosts of the catalog's covers (services/sources.py)
CATALOG_COVERS = ("covers.openlibrary.org", "books.google.com", "books.googleusercontent.com")


def _message_meta(user, kind, raw):
    """(meta, error). A book taken from the library is copied from the sender's own row: title, author, cover and
    year, nothing else of it (no notes, rating or status) and not its id."""
    meta = {k: X.short(raw.get(k), 200) for k in ("title", "author", "page") if raw.get(k)}
    if kind == "poem":
        return meta or None, None
    if raw.get("bookId") is not None:
        book = db.session.get(Book, _int(raw.get("bookId"), 0))
        if not book or book.user_id != user.id:
            return None, fail("Ese libro no está en tu biblioteca.", 404)
        meta["title"] = X.short(book.title, 200)
        meta.pop("author", None)
        if book.authors:
            meta["author"] = X.short(", ".join(book.authors[:3]), 200)
        if book.year:
            meta["year"] = str(book.year)
        cover = _cover(book.cover_url) or _cover(book.cover_alt_url)
    else:
        cover = _cover(raw.get("coverUrl"), CATALOG_COVERS)
    if cover and meta.get("title"):
        meta["coverUrl"] = cover
    return meta or None, None


def _cover(url, hosts=None):
    """An https image address other members can load, or None (private uploads and odd schemes stay out)."""
    if not isinstance(url, str) or len(url) > 1000:
        return None
    url = url.replace("http://books.google.com/", "https://books.google.com/", 1)
    u = urlparse(url)
    if u.scheme != "https" or not u.hostname or u.username or (hosts and u.hostname not in hosts):
        return None
    return url


# an imported poem keeps its whole text, so it may be longer than a typed message; it is never cut
MAX_POEM_CHARS = 20000


def _own_writing(user, wid):
    row = db.session.get(Writing, _int(wid, 0))
    return row if row and row.user_id == user.id and row.deleted_at is None else None


def _imported_piece(user, kind, raw):
    """(text exactly as stored, meta, error). Nothing of the original writing or poem is changed."""
    none = (None, None)
    if raw.get("poemId"):
        pid = str(raw["poemId"])[:600]
        try:
            rec = catalog.get_poem(pid, "intl")
        except (catalog.NotFound, ValueError):
            return *none, fail("No encontré ese poema en Poesía.", 404)
        except SourceUnavailable:
            return *none, fail("La fuente de ese poema no responde ahora. Inténtalo en un rato.", 503)
        if not rec.get("lines"):
            return *none, fail("Ese poema está protegido: solo puede leerse en su fuente.", 403)
        lines, meta = rec["lines"], {"title": rec.get("title") or "", "author": (rec.get("author") or {}).get("name") or "", "poemId": pid}
    else:
        row = _own_writing(user, raw.get("writingId"))
        if not row:
            return *none, fail("Ese escrito no es tuyo.", 404)
        lines, meta = (row.content or "").split("\n"), {"title": row.title or "", "author": _name(user), "own": True}
    if kind == "verse":
        chosen = sorted({i for i in raw.get("lines") or [] if isinstance(i, int) and 0 <= i < len(lines) and lines[i].strip()})
        if not chosen or len(chosen) > 40:
            return *none, fail("Elige de 1 a 40 versos del poema.")
        lines = [lines[i] for i in chosen]
    text = "\n".join(lines)
    if not text.strip():
        return *none, fail("Ese escrito está en blanco.")
    if len(text) > MAX_POEM_CHARS:
        return *none, fail(f"El poema es demasiado largo para compartirlo entero (más de {MAX_POEM_CHARS} caracteres). Elige unos versos.", 413)
    comment = X.long_text(raw.get("comment"), 1000)
    if comment:
        meta["comment"] = comment
    return text, {k: v for k, v in meta.items() if v}, None


@bp.get("/<int:sid>/my-writings")
def my_writings(sid):
    """The sender's own texts, to pick one to share. Only theirs, and only to them."""
    user = _me()
    X.my_society(user, sid)
    q = fold((request.args.get("q") or "").strip()[:100])
    rows = Writing.query.filter_by(user_id=user.id, deleted_at=None).order_by(Writing.updated_at.desc()).limit(500).all()
    out = []
    for w in rows:
        if not (w.content or "").strip() or (q and q not in fold(f"{w.title}\n{w.content}")):
            continue
        first = next(line.strip() for line in w.content.split("\n") if line.strip())
        out.append({"id": w.id, "title": w.title or "", "firstLine": first[:120]})
        if len(out) == 12:
            break
    return ok(out)


@bp.get("/<int:sid>/my-writings/<int:wid>")
def my_writing(sid, wid):
    user = _me()
    X.my_society(user, sid)
    row = _own_writing(user, wid)
    if not row:
        abort(404, description="Escrito no encontrado.")
    return ok({"id": row.id, "title": row.title or "", "text": row.content or ""})


def _message(sid, mid):
    msg = db.session.get(SocietyMessage, mid)
    if not msg or msg.society_id != sid or msg.kind == "system":
        abort(404, description="Mensaje no encontrado.")
    return msg


@bp.delete("/<int:sid>/messages/<int:mid>")
def delete_message(sid, mid):
    user = _me()
    _, me = X.my_society(user, sid)
    msg = _message(sid, mid)
    if msg.author_id != user.id and me.role not in ("captain", "guardian"):
        return fail("Solo puedes borrar tus mensajes.", 403)
    msg.deleted_at = X.now()
    msg.pinned_at = None
    msg.body = ""
    msg.meta = None
    db.session.commit()
    return ok({"deleted": True})


@bp.post("/<int:sid>/messages/<int:mid>/pin")
def pin_message(sid, mid):
    user = _me()
    _, me = X.my_society(user, sid)
    X.need_guardian(me)
    msg = _message(sid, mid)
    if msg.deleted_at:
        abort(404, description="Mensaje no encontrado.")
    if _payload().get("pinned", True):
        SocietyMessage.query.filter(SocietyMessage.society_id == sid, SocietyMessage.topic_id == msg.topic_id).update({"pinned_at": None})
        msg.pinned_at = X.now()
    else:
        msg.pinned_at = None
    db.session.commit()
    return ok({"pinned": bool(msg.pinned_at)})


@bp.post("/<int:sid>/messages/<int:mid>/seals")
def toggle_seal(sid, mid):
    """Puts a seal on a message, or takes it back if you had already put it."""
    user = _me()
    X.my_society(user, sid)
    msg = _message(sid, mid)
    seal = _payload().get("seal")
    if seal not in X.SEALS or msg.deleted_at:
        return fail("Sello no válido.")
    row = SocietyReaction.query.filter_by(message_id=mid, user_id=user.id, seal=seal).first()
    if row:
        db.session.delete(row)
    else:
        db.session.add(SocietyReaction(message_id=mid, user_id=user.id, seal=seal))
    db.session.commit()
    return ok(X.messages_dicts([msg], user.id, sid)[0])


# ── anthem & emblem: ballots ──────────────────────────────────────────────


def _image(data, mime):
    resp = Response(bytes(data), mimetype=mime or "image/webp")
    resp.headers["Cache-Control"] = "private, max-age=3600"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@bp.get("/<int:sid>/emblem")
def emblem(sid):
    user = _me()
    society, _ = X.my_society(user, sid)
    if not society.emblem_data:
        abort(404, description="Esta sociedad aún no tiene escudo.")
    return _image(society.emblem_data, society.emblem_mime)


@bp.get("/music/search")
def music_search():
    _me()
    term = X.short(request.args.get("q"), 80)
    if len(term) < 2:
        return ok([])
    try:
        return ok(M.provider.search(term))
    except M.MusicUnavailable:
        return fail("No se pudo consultar el catálogo de música. Inténtalo en un rato.", 503)


def _ballot(sid, kind):
    if kind not in X.BALLOT_KINDS:
        abort(404, description="Votación no encontrada.")
    return SocietyBallot.query.filter_by(society_id=sid, kind=kind).order_by(SocietyBallot.id.desc()).first()


@bp.get("/<int:sid>/ballots/<kind>")
def get_ballot(sid, kind):
    user = _me()
    society, _ = X.my_society(user, sid)
    X.refresh_ballots(society)
    db.session.commit()
    ballot = _ballot(sid, kind)
    history = (SocietyBallot.query.filter_by(society_id=sid, kind=kind, status="closed").order_by(SocietyBallot.id.desc()).limit(10).all())
    past = []
    for b in history:
        winner = db.session.get(SocietyProposal, b.winner_id) if b.winner_id else None
        if winner:
            past.append({"closedAt": X.iso(b.closed_at), "song": winner.song, "image": None if kind == "anthem" else f"/api/sociedades/{sid}/proposals/{winner.id}/image"})
    live = ballot if ballot and ballot.status != "closed" else None
    return ok({"ballot": X.ballot_dict(live, user.id, sid) if live else None, "history": past,
               "current": society.anthem if kind == "anthem" else bool(society.emblem_data)})


@bp.post("/<int:sid>/ballots/<kind>")
def open_ballot(sid, kind):
    user = _me()
    society, me = X.my_society(user, sid)
    X.need_guardian(me)
    X.refresh_ballots(society)
    if kind not in X.BALLOT_KINDS:
        abort(404, description="Votación no encontrada.")
    current = _ballot(sid, kind)
    if current and current.status != "closed":
        return fail("Ya hay una votación abierta.", 409)
    days = min(7, max(1, _int(_payload().get("days"), 3)))
    ballot = SocietyBallot(society_id=sid, kind=kind, opened_by=user.id, closes_at=X.now() + timedelta(days=days))
    db.session.add(ballot)
    X.system_message(society, "Se abrió la votación del " + ("himno." if kind == "anthem" else "escudo."))
    db.session.commit()
    return ok(X.ballot_dict(ballot, user.id, sid), 201)


def _open_ballot(sid, kind):
    ballot = _ballot(sid, kind)
    if not ballot or ballot.status != "open" or ballot.closes_at <= X.now():
        abort(409, description="No hay una votación abierta.")
    return ballot


@bp.post("/<int:sid>/ballots/<kind>/proposals")
def propose(sid, kind):
    user = _me()
    X.my_society(user, sid)
    ballot = _open_ballot(sid, kind)
    if SocietyProposal.query.filter_by(ballot_id=ballot.id, removed_at=None).count() >= X.MAX_PROPOSALS:
        return fail(f"Ya hay {X.MAX_PROPOSALS} propuestas.", 409)
    S.rate_limit(SocietyProposal.query.filter_by(proposer_id=user.id), SocietyProposal.created_at, "society_proposal")
    if kind == "anthem":
        prop, audio, problem = _anthem_proposal(ballot, user)
        if problem:
            return problem
    else:
        from .studio import _sniff

        file = request.files.get("file")
        if not file:
            return fail("Sube la imagen del escudo.")
        blob = file.read(X.MAX_EMBLEM_BYTES + 1)
        if len(blob) > X.MAX_EMBLEM_BYTES:
            return fail(f"La imagen pesa más de {X.MAX_EMBLEM_BYTES // 1024} KB (la app la reduce antes de subirla).", 413)
        mime, _ = _sniff(blob[:16])
        if not mime or mime == "image/gif":
            return fail("Formato no compatible. Usa JPG, PNG o WebP.", 415)
        prop = SocietyProposal(ballot_id=ballot.id, proposer_id=user.id, image_data=blob, image_mime=mime,
                               caption=X.short(request.form.get("caption"), 120) or None)
    db.session.add(prop)
    if kind == "anthem" and audio:
        db.session.flush()
        db.session.add(SocietyAnthemAudio(proposal_id=prop.id, data=audio, size=len(audio)))
        # reassigned, not mutated: the JSON column only notices a new object
        prop.song = {**prop.song, "audioUrl": f"/api/sociedades/{sid}/proposals/{prop.id}/audio", "sync_state": "ok"}
    db.session.commit()
    return ok(X.ballot_dict(ballot, user.id, sid), 201)


def _anthem_proposal(ballot, user):
    """(proposal, mp3 bytes or None, error response or None) from any of the four sources."""
    data = request.form if request.files else _payload()
    source = data.get("source") or ("mp3" if request.files else "itunes")
    title, artist = X.short(data.get("title"), 200), X.short(data.get("artist"), 200)
    audio = None
    try:
        if source == "itunes":
            found = M.provider.lookup(data.get("trackId"))
            if not found:
                return None, None, fail("No encontré esa canción.", 404)
            song = A.from_catalog(found)
        elif source == "spotify":
            tid = A.spotify_id(data.get("url"))
            if not tid:
                return None, None, fail("Pega el enlace o la URI de una canción de Spotify.")
            info = A.spotify_oembed(tid)
            title = title or info.get("title", "")
            if not title:
                return None, None, fail("No pude leer el título: escríbelo.")
            song = A.card("spotify", tid, title, artist, info.get("cover"), storeUrl=f"https://open.spotify.com/track/{tid}",
                          embedUrl=f"https://open.spotify.com/embed/track/{tid}")
        elif source == "apple":
            ids = A.apple_ids(data.get("url"))
            if not ids:
                return None, None, fail("Pega el enlace de una canción de Apple Music.")
            country, album, track = ids
            try:
                found = M.provider.lookup(track) or {}
            except M.MusicUnavailable:
                found = {}
            title, artist = title or found.get("title", ""), artist or found.get("artist", "")
            if not title:
                return None, None, fail("No pude leer el título: escríbelo.")
            tail = f"album/{album}?i={track}" if album else f"song/{track}"
            song = A.card("apple", track, title, artist, found.get("artworkUrl"), previewUrl=found.get("previewUrl"),
                          storeUrl=f"https://music.apple.com/{country}/{tail}", embedUrl=f"https://embed.music.apple.com/{country}/{tail}")
        elif source == "mp3":
            file = request.files.get("file")
            if not file:
                return None, None, fail("Elige el archivo MP3.")
            audio = file.read(A.MAX_AUDIO_BYTES + 1)
            if len(audio) > A.MAX_AUDIO_BYTES:
                return None, None, fail(f"El MP3 pesa más de {A.MAX_AUDIO_BYTES // (1024 * 1024)} MB.", 413)
            if not A.is_mp3(audio[:4]):
                return None, None, fail("Ese archivo no es un MP3.", 415)
            if not title:
                return None, None, fail("Escribe el título.")
            song = A.card("mp3", hashlib.sha256(audio).hexdigest()[:32], title, artist)
        else:
            return None, None, fail("Fuente no reconocida.")
    except M.MusicUnavailable:
        return None, None, fail("No se pudo consultar el catálogo de música. Inténtalo en un rato.", 503)
    if any((p.song or {}).get("id") == song["id"] for p in SocietyProposal.query.filter_by(ballot_id=ballot.id, removed_at=None)):
        return None, None, fail("Esa canción ya está propuesta.", 409)
    return SocietyProposal(ballot_id=ballot.id, proposer_id=user.id, song=song), audio, None


@bp.get("/<int:sid>/proposals/<int:pid>/audio")
def proposal_audio(sid, pid):
    user = _me()
    X.my_society(user, sid)
    prop = db.session.get(SocietyProposal, pid)
    ballot = db.session.get(SocietyBallot, prop.ballot_id) if prop else None
    row = db.session.get(SocietyAnthemAudio, pid) if ballot and ballot.society_id == sid else None
    if not row:
        abort(404, description="Audio no encontrado.")
    return _image(row.data, "audio/mpeg")


@bp.get("/<int:sid>/proposals/<int:pid>/image")
def proposal_image(sid, pid):
    user = _me()
    X.my_society(user, sid)
    prop = db.session.get(SocietyProposal, pid)
    ballot = db.session.get(SocietyBallot, prop.ballot_id) if prop else None
    if not prop or ballot.society_id != sid or not prop.image_data:
        abort(404, description="Imagen no encontrada.")
    return _image(prop.image_data, prop.image_mime)


@bp.delete("/<int:sid>/ballots/<kind>/proposals/<int:pid>")
def remove_proposal(sid, kind, pid):
    user = _me()
    _, me = X.my_society(user, sid)
    ballot = _open_ballot(sid, kind)
    prop = db.session.get(SocietyProposal, pid)
    if not prop or prop.ballot_id != ballot.id or prop.removed_at:
        abort(404, description="Propuesta no encontrada.")
    if prop.proposer_id != user.id and me.role not in ("captain", "guardian"):
        return fail("Solo quien la propuso o un Guardián puede retirarla.", 403)
    prop.removed_at = X.now()
    SocietyAnthemAudio.query.filter_by(proposal_id=pid).delete()
    SocietyVote.query.filter_by(ballot_id=ballot.id, proposal_id=pid).delete()
    db.session.commit()
    return ok(X.ballot_dict(ballot, user.id, sid))


@bp.post("/<int:sid>/ballots/<kind>/vote")
def vote(sid, kind):
    """One person, one vote, changeable until it closes. Votes are secret: nobody sees who voted for what."""
    user = _me()
    X.my_society(user, sid)
    ballot = _open_ballot(sid, kind)
    prop = db.session.get(SocietyProposal, _int(_payload().get("proposalId"), 0))
    if not prop or prop.ballot_id != ballot.id or prop.removed_at:
        return fail("Esa propuesta no existe.", 404)
    row = SocietyVote.query.filter_by(ballot_id=ballot.id, user_id=user.id).first()
    if row:
        row.proposal_id = prop.id
    else:
        db.session.add(SocietyVote(ballot_id=ballot.id, user_id=user.id, proposal_id=prop.id))
    db.session.commit()
    return ok(X.ballot_dict(ballot, user.id, sid))


@bp.post("/<int:sid>/ballots/<kind>/close")
def close_ballot(sid, kind):
    user = _me()
    society, me = X.my_society(user, sid)
    X.need_guardian(me)
    ballot = _ballot(sid, kind)
    if not ballot or ballot.status != "open":
        return fail("No hay una votación abierta.", 409)
    X.settle(society, ballot)
    db.session.commit()
    return ok(X.ballot_dict(ballot, user.id, sid))


@bp.post("/<int:sid>/ballots/<kind>/resolve")
def resolve_tie(sid, kind):
    """A tie waits for the Captain, who picks among the leaders."""
    user = _me()
    society, me = X.my_society(user, sid)
    X.need_captain(me)
    ballot = _ballot(sid, kind)
    if not ballot or ballot.status != "tied":
        return fail("No hay ningún empate que resolver.", 409)
    counts = X.tally(ballot)
    top = max(counts.values())
    prop = db.session.get(SocietyProposal, _int(_payload().get("proposalId"), 0))
    if not prop or prop.ballot_id != ballot.id or prop.removed_at or counts.get(prop.id, 0) != top:
        return fail("Elige una de las propuestas empatadas.")
    X.apply_winner(society, ballot, prop)
    db.session.commit()
    return ok(X.ballot_dict(ballot, user.id, sid))


# ── cuaderno de actas ─────────────────────────────────────────────────────


@bp.get("/<int:sid>/events")
def events(sid):
    user = _me()
    X.my_society(user, sid)
    rows = SocietyEvent.query.filter(SocietyEvent.society_id == sid, ~SocietyEvent.text.like("user:%")).order_by(SocietyEvent.id.desc()).limit(200).all()
    return ok([{"id": e.id, "kind": e.kind, "text": e.text, "at": X.iso(e.created_at)} for e in rows])


# ── topics the members wish for, and the verso del día ────────────────────


@bp.post("/<int:sid>/topic-proposals")
def propose_topic(sid):
    user = _me()
    _, me = X.my_society(user, sid)
    name = X.short(_payload().get("name"), 40)
    if not name:
        return fail("Escribe el nombre del tema.")
    if SocietyTopic.query.filter(SocietyTopic.society_id == sid, db.func.lower(SocietyTopic.name) == name.lower()).first():
        return fail("Ese tema ya está en la casa.", 409)
    pending = SocietyTopicProposal.query.filter_by(society_id=sid).all()
    if any(p.name.lower() == name.lower() for p in pending):
        return fail("Ese tema ya está propuesto.", 409)
    if sum(1 for p in pending if p.proposer_id == user.id) >= 3:
        return fail("Ya tienes 3 temas esperando respuesta.", 409)
    row = SocietyTopicProposal(society_id=sid, name=name, proposer_id=user.id, proposer_name=me.alias or me.name)
    db.session.add(row)
    db.session.commit()
    return ok({"id": row.id, "name": row.name}, 201)


def _wish(sid, pid):
    row = db.session.get(SocietyTopicProposal, pid)
    if not row or row.society_id != sid:
        abort(404, description="Propuesta no encontrada.")
    return row


@bp.post("/<int:sid>/topic-proposals/<int:pid>/approve")
def approve_topic(sid, pid):
    user = _me()
    _, me = X.my_society(user, sid)
    X.need_guardian(me)
    row = _wish(sid, pid)
    if SocietyTopic.query.filter_by(society_id=sid).count() >= X.MAX_TOPICS:
        return fail(f"Ya hay {X.MAX_TOPICS} temas.", 409)
    topic = X.add_topic(sid, row.name)
    db.session.delete(row)
    db.session.commit()
    return ok({"id": topic.id, "name": topic.name})


@bp.delete("/<int:sid>/topic-proposals/<int:pid>")
def drop_topic_proposal(sid, pid):
    user = _me()
    _, me = X.my_society(user, sid)
    row = _wish(sid, pid)
    if row.proposer_id != user.id:
        X.need_guardian(me)
    db.session.delete(row)
    db.session.commit()
    return ok({"deleted": True})


@bp.put("/<int:sid>/verse")
def set_day_verse(sid):
    """A Guardian pins a verse by hand; an empty one takes it down."""
    user = _me()
    _, me = X.my_society(user, sid)
    X.need_guardian(me)
    body = X.long_text(_payload().get("body"), 600)
    verse = db.session.get(SocietyDayVerse, sid)
    if not body:
        if verse:
            db.session.delete(verse)
    else:
        verse = verse or SocietyDayVerse(society_id=sid)
        verse.body, verse.author, verse.set_by, verse.updated_at = body, X.short(_payload().get("author"), 120) or None, user.id, X.now()
        db.session.add(verse)
    db.session.commit()
    return ok({"saved": bool(body)})


from routes import societies_rooms  # noqa: E402,F401  letters, challenges, library, anthology (same blueprint)
