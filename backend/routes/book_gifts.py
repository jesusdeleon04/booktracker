"""
Obsequios de libros: a Writer's Studio book sent privately to one or several friends.

A gift is the model of «Obsequios» (one envelope per recipient) carrying a frozen `BookCopy` and an
optional dedication note, so it also covers "a book with a letter". The sender decides the download
permission when sending (OFF by default). Rules:
* Only accepted, unblocked friends can be addressed; daily limit; `clientKey` makes a double click one gift.
* The recipient reads it in the reading room; the copy and its media are served only, with session, to the
  sender and to its recipients (everything else answers 404, like a gift that does not exist).
* When the friendship ends or somebody blocks, the gift stops being available to the recipient (404) but is
  not deleted, so it is back if the friendship returns. Deleting the original leaves the copy intact.
* Hiding a gift only removes it from the hider's view; the row (and an orphan copy) goes when nobody keeps it.
"""
import secrets

from flask import Blueprint, abort, request

from models import db
from services import book_copies as copies
from services import social as S
from services.serializers import iso
from social_models import BookCopy, BookGift, BookGiftRecipient, Notification

from . import book_publications as bp_pub
from .common import fail, ok
from .social import GONE, _int, _page, _payload, people

bp = Blueprint("book_gifts", __name__, url_prefix="/api/book-gifts")


def _access(gift_id, user):
    gift = db.session.get(BookGift, gift_id)
    if not gift or not S.can_read_gift(gift, user.id):
        abort(404, description="Este obsequio no existe o no es para ti.")
    return gift, S.gift_envelope(gift, user.id)


def _copy(gift):
    return db.session.get(BookCopy, gift.copy_id)


def _base(gift):
    return f"/api/book-gifts/{gift.id}"


def _summary(gift, copy):
    return {
        "title": copy.title, "subtitle": copy.subtitle or "", "authorName": copy.author_name or "", "edition": copy.edition,
        "words": copy.word_count, "chapters": copy.chapter_count, "hasCover": copy.cover_data is not None,
        "cover": {"url": f"{_base(gift)}/cover", "width": copy.cover_width, "height": copy.cover_height} if copy.cover_data else None,
    }


@bp.post("")
def send():
    user = S.require_social()
    profile = S.ensure_profile(user)
    data = _payload()
    category = bp_pub._category(user, data.get("bookId", data.get("categoryId")))
    if not category:
        return fail("Ese libro no está en tu estudio.", 404)
    key = str(data.get("clientKey") or "").strip()[:64] or secrets.token_hex(16)
    existing = BookGift.query.filter_by(sender_id=user.id, client_key=key).first()
    if existing:
        return ok({"id": existing.id, "duplicate": True})
    ids = []
    for value in data.get("recipients") or []:
        i = _int(value)
        if i and i not in ids:
            ids.append(i)
    if not ids:
        return fail("Elige a quién enviar el libro.")
    if len(ids) > 10:
        return fail("Un libro puede enviarse a 10 amigos a la vez.")
    targets = [S.require_friend(user, i) for i in ids]
    S.rate_limit(BookGift.query.filter_by(sender_id=user.id), BookGift.sent_at, "book_gift", len(targets))
    try:
        copy = bp_pub.freeze_for(user, category)
    except (copies.CopyError, copies.epub_builder.BookTooBig) as err:
        db.session.rollback()
        return bp_pub._copy_error(err)
    gift = BookGift(sender_id=user.id, sender_name=S.display_name(user, profile)[:120], sender_username=profile.username,
                    copy_id=copy.id, client_key=key, note=str(data.get("note") or "").replace("\r\n", "\n").strip()[:500],
                    download_allowed=data.get("downloadAllowed") is True)
    db.session.add(gift)
    db.session.flush()
    for target in targets:
        db.session.add(BookGiftRecipient(gift_id=gift.id, recipient_id=target.id, recipient_name=S.display_name(target)[:120]))
        S.notify(target.id, "book_gift", user.id, gift.id)
    db.session.commit()
    return ok({"id": gift.id, "recipients": len(targets)}, 201)


@bp.get("")
def list_gifts():
    user = S.require_social()
    box = request.args.get("box", "inbox")
    offset, limit = _page()
    if box == "sent":
        rows = (BookGift.query.filter(BookGift.sender_id == user.id, BookGift.sender_hidden_at.is_(None))
                .order_by(BookGift.sent_at.desc(), BookGift.id.desc()).offset(offset).limit(limit + 1).all())
        more = len(rows) > limit
        rows = rows[:limit]
        envs = BookGiftRecipient.query.filter(BookGiftRecipient.gift_id.in_([r.id for r in rows])).all() if rows else []
        cards = people(e.recipient_id for e in envs)
        by_gift = {}
        for e in envs:
            by_gift.setdefault(e.gift_id, []).append({"person": cards.get(e.recipient_id) or {**GONE, "name": e.recipient_name},
                                                      "readAt": iso(e.read_at)})
        items = [{"id": r.id, "sentAt": iso(r.sent_at), "note": r.note, "downloadAllowed": r.download_allowed,
                  "recipients": by_gift.get(r.id, []), **_summary(r, _copy(r))} for r in rows]
        return ok({"items": items, "next": offset + limit if more else None})

    q = (db.session.query(BookGiftRecipient, BookGift).join(BookGift, BookGift.id == BookGiftRecipient.gift_id)
         .filter(BookGiftRecipient.recipient_id == user.id, BookGiftRecipient.hidden_at.is_(None))
         .order_by(BookGiftRecipient.delivered_at.desc(), BookGiftRecipient.id.desc()))
    rows = [(e, g) for e, g in q.offset(offset).limit(limit + 1).all()]
    more = len(rows) > limit
    rows = rows[:limit]
    # what the access rule hides (ended friendship, blocks) is not listed either
    rows = [(e, g) for e, g in rows if S.can_read_gift(g, user.id)]
    cards = people(g.sender_id for _, g in rows)
    unread = sum(1 for e, g in rows if e.read_at is None)
    items = [{"id": g.id, "sentAt": iso(g.sent_at), "deliveredAt": iso(e.delivered_at), "readAt": iso(e.read_at),
              "note": g.note if e.read_at else None, "downloadAllowed": g.download_allowed,
              "sender": cards.get(g.sender_id) or {**GONE, "name": g.sender_name}, **_summary(g, _copy(g))} for e, g in rows]
    return ok({"items": items, "next": offset + limit if more else None, "unread": unread})


@bp.get("/<int:gift_id>")
def get_gift(gift_id):
    user = S.require_social()
    gift, env = _access(gift_id, user)
    out = {"id": gift.id, "sentAt": iso(gift.sent_at), "note": gift.note, "role": "recipient" if env else "sender",
           "readAt": iso(env.read_at) if env else None, "downloadAllowed": bool(gift.download_allowed),
           "canDownload": gift.sender_id == user.id or bool(gift.download_allowed),
           "sender": people([gift.sender_id]).get(gift.sender_id) or {**GONE, "name": gift.sender_name},
           **_summary(gift, _copy(gift))}
    if gift.sender_id == user.id:
        envs = BookGiftRecipient.query.filter_by(gift_id=gift.id).all()
        cards = people(e.recipient_id for e in envs)
        out["recipients"] = [{"person": cards.get(e.recipient_id) or {**GONE, "name": e.recipient_name}, "readAt": iso(e.read_at)} for e in envs]
    return ok(out)


@bp.post("/<int:gift_id>/read")
def mark_read(gift_id):
    from datetime import datetime

    user = S.require_social()
    gift, env = _access(gift_id, user)
    if env and env.read_at is None:
        env.read_at = datetime.utcnow()
        Notification.query.filter_by(user_id=user.id, kind="book_gift", ref_id=gift.id, read_at=None).update(
            {"read_at": datetime.utcnow()}, synchronize_session=False)
        db.session.commit()
    return ok({"readAt": iso(env.read_at) if env else None})


@bp.post("/<int:gift_id>/hide")
def hide(gift_id):
    from datetime import datetime

    user = S.require_social()
    gift, env = _access(gift_id, user)
    now = datetime.utcnow()
    if env:
        env.hidden_at = now
    if gift.sender_id == user.id:
        gift.sender_hidden_at = now
    db.session.flush()
    kept = BookGiftRecipient.query.filter_by(gift_id=gift.id, hidden_at=None).count()
    sender_keeps = gift.sender_id is not None and gift.sender_hidden_at is None
    if not kept and not sender_keeps:
        copy_id = gift.copy_id
        db.session.delete(gift)
        db.session.flush()
        copies.delete_if_orphan(copy_id)
    db.session.commit()
    return ok({"hidden": True})


@bp.get("/<int:gift_id>/read-payload")
def read_payload(gift_id):
    user = S.require_social()
    gift, _ = _access(gift_id, user)
    payload = copies.read_payload(_copy(gift), _base(gift))
    payload["downloadAllowed"] = gift.sender_id == user.id or bool(gift.download_allowed)
    return ok(payload)


@bp.get("/<int:gift_id>/cover")
def cover(gift_id):
    user = S.require_social()
    return bp_pub.serve_cover(_copy(_access(gift_id, user)[0]))


@bp.get("/<int:gift_id>/media/<token>")
def media(gift_id, token):
    user = S.require_social()
    return bp_pub.serve_media(_copy(_access(gift_id, user)[0]), token)


@bp.get("/<int:gift_id>/file.epub")
def file_epub(gift_id):
    user = S.require_social()
    gift, _ = _access(gift_id, user)
    if gift.sender_id != user.id and not gift.download_allowed:
        return fail("Quien te lo envió no permite descargar este libro.", 403)
    return bp_pub.serve_epub(_copy(gift))
