"""
Libros publicados: a Writer's Studio book (a category) published in the Tertulia.

* The studio book stays private. Publishing freezes a copy (`BookCopy`: sheet, chapters, blocks, edition,
  cover and media with new tokens). Editing the original never changes what friends read; the author
  decides when to "Actualizar publicación" (a new copy replaces the old one).
* Audience: "private" or "friends" (accepted, unblocked friends). No public audience.
* Download (PDF and EPUB) is the author's decision and is OFF by default. The EPUB is refused by the
  server to readers when it is off; the PDF is drawn by the reader's browser from what they can already
  read, so the app hides it (the text itself is readable, as with any reader).
* Every route goes through `S.can_read_published_book`: whatever the caller may not read answers 404 —
  also its cover, media and EPUB. Reactions are discreet; replies are private threads reader <-> author.
"""
import io
from datetime import datetime

from flask import Blueprint, Response, abort, request, send_file

from models import StudioCategory, User, db
from services import book_copies as copies
from services import social as S
from services.serializers import iso
from social_models import BookCopy, BookGift, PublishedBook, PublishedBookComment, PublishedBookReaction

from .common import fail, ok
from .social import GONE, _int, _page, _payload, people

bp = Blueprint("book_publications", __name__, url_prefix="/api/book-publications")

AUDIENCES = ("private", "friends")
REACTIONS = {
    "gracias": "Gracias por compartirlo",
    "pensando": "Me quedé pensando",
    "conmovido": "Me ha conmovido",
    "bien_escrito": "Qué bien escrito",
}


def author_name(user):
    try:
        return S.display_name(user)
    except Exception:
        return ""


def freeze_for(user, category):
    """Freeze `category`'s book from the author's studio; CopyError / BookTooBig become responses."""
    from .studio_books import _loader

    return copies.freeze(user, category, author_name(user), _loader(user))


def _get(book_id, user):
    pb = db.session.get(PublishedBook, book_id)
    if not pb or not S.can_read_published_book(pb, user.id):
        abort(404, description="Este libro no existe o no está disponible para ti.")
    return pb


def _mine(book_id, user):
    pb = PublishedBook.query.filter_by(id=book_id, author_id=user.id).first()
    if not pb:
        abort(404, description="Este libro no existe o no es tuyo.")
    return pb


def _copy(pb):
    return db.session.get(BookCopy, pb.copy_id)


def _base(pb):
    return f"/api/book-publications/{pb.id}"


def _threads(pb, user):
    q = PublishedBookComment.query.filter_by(book_id=pb.id)
    if pb.author_id != user.id:
        q = q.filter_by(thread_user_id=user.id)
    rows = q.order_by(PublishedBookComment.created_at, PublishedBookComment.id).all()
    cards = people({r.thread_user_id for r in rows} | {r.author_id for r in rows})
    threads = {}
    for r in rows:
        t = threads.setdefault(r.thread_user_id, {"reader": cards.get(r.thread_user_id, GONE), "messages": []})
        t["messages"].append({"id": r.id, "mine": r.author_id == user.id, "fromAuthor": r.author_id == pb.author_id,
                              "body": r.body, "createdAt": iso(r.created_at)})
    return list(threads.values())


def card(pb, copy=None):
    copy = copy or _copy(pb)
    return {
        "id": pb.id, "title": copy.title, "subtitle": copy.subtitle or "", "authorName": copy.author_name or "",
        "edition": copy.edition, "words": copy.word_count, "chapters": copy.chapter_count,
        "hasCover": copy.cover_data is not None, "audience": pb.audience, "downloadAllowed": bool(pb.download_allowed),
        "publishedAt": iso(pb.published_at), "updatedAt": iso(pb.updated_at), "withdrawn": pb.withdrawn_at is not None,
        "cover": {"url": f"{_base(pb)}/cover", "width": copy.cover_width, "height": copy.cover_height} if copy.cover_data else None,
    }


def _full(pb, user):
    copy = _copy(pb)
    out = card(pb, copy)
    mine = pb.author_id == user.id
    mine_reaction = PublishedBookReaction.query.filter_by(book_id=pb.id, user_id=user.id).first()
    out.update({
        "author": people([pb.author_id]).get(pb.author_id, GONE), "mine": mine,
        "myReaction": mine_reaction.reaction if mine_reaction else None,
        "reactionOptions": [{"key": k, "label": v} for k, v in REACTIONS.items()],
        "threads": _threads(pb, user),
        "canDownload": mine or bool(pb.download_allowed),
        "sourceCategoryId": pb.source_category_id if mine else None,
        "sourceBookId": pb.source_category_id if mine else None,  # the same number: the book is the category
    })
    if mine:
        rows = PublishedBookReaction.query.filter_by(book_id=pb.id).order_by(PublishedBookReaction.created_at).all()
        cards = people(r.user_id for r in rows)
        out["reactions"] = [{"person": cards.get(r.user_id, GONE), "reaction": r.reaction,
                             "label": REACTIONS.get(r.reaction, "")} for r in rows]
    return out


def _category(user, category_id):
    return StudioCategory.query.filter_by(id=_int(category_id), user_id=user.id).first()


def _copy_error(err):
    return fail(str(err), getattr(err, "status", 400))


# ── publish / manage ──────────────────────────────────────────────────────


@bp.post("")
def publish():
    user = S.require_social()
    S.ensure_profile(user)
    data = _payload()
    category = _category(user, data.get("bookId", data.get("categoryId")))
    if not category:
        return fail("Ese libro no está en tu estudio.", 404)
    audience = data.get("audience")
    if audience not in AUDIENCES:
        return fail("Elige quién puede leerlo antes de publicar.")
    key = str(data.get("clientKey") or "").strip()[:64]
    if not key:
        return fail("Falta la clave de la publicación.")
    existing = PublishedBook.query.filter_by(author_id=user.id, client_key=key).first()
    if existing:  # the same "publish" twice: one publication
        return ok(_full(existing, user))
    again = PublishedBook.query.filter_by(author_id=user.id, source_category_id=category.id).first()
    if again:
        return fail("Este libro ya está publicado. Puedes actualizarlo o cambiar su audiencia.", 409, existingId=again.id)
    S.rate_limit(PublishedBook.query.filter_by(author_id=user.id), PublishedBook.created_at, "book_publication")
    try:
        copy = freeze_for(user, category)
    except (copies.CopyError, copies.epub_builder.BookTooBig) as err:
        db.session.rollback()
        return _copy_error(err)
    pb = PublishedBook(author_id=user.id, copy_id=copy.id, source_category_id=category.id, client_key=key,
                       audience=audience, download_allowed=bool(data.get("downloadAllowed") is True),
                       withdrawn_at=None if audience == "friends" else datetime.utcnow())
    db.session.add(pb)
    db.session.commit()
    return ok(_full(pb, user), 201)


@bp.get("")
def list_books():
    user = S.require_social()
    scope = request.args.get("scope", "feed")
    offset, limit = _page()
    if scope == "mine":
        q = PublishedBook.query.filter_by(author_id=user.id).order_by(PublishedBook.created_at.desc(), PublishedBook.id.desc())
    else:
        q = S.readable_published_books(user.id)
    rows = q.offset(offset).limit(limit + 1).all()
    more = len(rows) > limit
    rows = rows[:limit]
    cards = people(r.author_id for r in rows)
    items = []
    for r in rows:
        c = card(r)
        c["author"] = cards.get(r.author_id, GONE)
        c["mine"] = r.author_id == user.id
        items.append(c)
    return ok({"items": items, "more": more})


@bp.get("/by-category/<int:category_id>")
@bp.get("/by-book/<int:category_id>")
def by_category(category_id):
    user = S.require_social()
    pb = PublishedBook.query.filter_by(author_id=user.id, source_category_id=category_id).first()
    return ok({"publication": card(pb) if pb else None})


@bp.get("/<int:book_id>")
def get_book(book_id):
    user = S.require_social()
    return ok(_full(_get(book_id, user), user))


@bp.patch("/<int:book_id>")
def update_book(book_id):
    """Audience and download permission (the author's decisions)."""
    user = S.require_social()
    pb = _mine(book_id, user)
    data = _payload()
    if "audience" in data:
        if data["audience"] not in AUDIENCES:
            return fail("Audiencia no válida.")
        pb.audience = data["audience"]
        pb.withdrawn_at = datetime.utcnow() if data["audience"] == "private" else None
    if "downloadAllowed" in data:
        if not isinstance(data["downloadAllowed"], bool):
            return fail("El permiso de descarga no es válido.")
        pb.download_allowed = data["downloadAllowed"]
    db.session.commit()
    return ok(_full(pb, user))


@bp.post("/<int:book_id>/withdraw")
def withdraw(book_id):
    user = S.require_social()
    pb = _mine(book_id, user)
    pb.audience = "private"
    pb.withdrawn_at = datetime.utcnow()
    db.session.commit()
    return ok(_full(pb, user))


@bp.post("/<int:book_id>/refresh")
def refresh(book_id):
    """«Actualizar publicación»: a new frozen copy from the studio book as it is now."""
    user = S.require_social()
    pb = _mine(book_id, user)
    category = _category(user, pb.source_category_id) if pb.source_category_id else None
    if not category:
        return fail("El libro original ya no está en tu estudio.", 404)
    try:
        copy = freeze_for(user, category)
    except (copies.CopyError, copies.epub_builder.BookTooBig) as err:
        db.session.rollback()
        return _copy_error(err)
    old = pb.copy_id
    pb.copy_id = copy.id
    pb.updated_at = datetime.utcnow()
    db.session.flush()
    copies.delete_if_orphan(old)
    db.session.commit()
    return ok(_full(pb, user))


@bp.delete("/<int:book_id>")
def delete_book(book_id):
    user = S.require_social()
    pb = _mine(book_id, user)
    from social_models import Notification

    Notification.query.filter(Notification.kind.in_(("pubbook_comment", "pubbook_reply")), Notification.ref_id == pb.id).delete(synchronize_session=False)
    copy_id = pb.copy_id
    db.session.delete(pb)
    db.session.flush()
    copies.delete_if_orphan(copy_id)
    db.session.commit()
    return ok({"deleted": book_id})


# ── reading: payload, cover, media, EPUB ──────────────────────────────────


def serve_cover(copy):
    if not copy.cover_data:
        return fail("Este libro no tiene portada.", 404)
    resp = Response(bytes(copy.cover_data), mimetype=copy.cover_mime or "image/jpeg")
    resp.headers["Cache-Control"] = "private, no-store"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


def serve_media(copy, token):
    row = copies.media_for(copy, token)
    if not row:
        return fail("Este archivo no existe.", 404)
    resp = send_file(io.BytesIO(bytes(row.data)), mimetype=row.mime, conditional=True, max_age=0)
    resp.headers["Cache-Control"] = "private, no-store"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


def serve_epub(copy):
    from services import epub_builder

    try:
        path = copies.epub_for(copy)
    except epub_builder.BookTooBig as err:
        return fail(str(err), 413)
    except Exception:
        return fail("No se pudo preparar el EPUB. Inténtalo de nuevo en un momento.", 502)
    name = "".join(ch for ch in (copy.title or "libro") if ch not in '/:*?"<>|' + chr(92)).strip()[:80] or "libro"
    resp = send_file(path, mimetype="application/epub+zip", as_attachment=True, download_name=f"{name}.epub", max_age=0)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Cache-Control"] = "private, no-store"
    return resp


@bp.get("/<int:book_id>/read")
def read(book_id):
    user = S.require_social()
    pb = _get(book_id, user)
    payload = copies.read_payload(_copy(pb), _base(pb))
    payload["downloadAllowed"] = pb.author_id == user.id or bool(pb.download_allowed)
    return ok(payload)


@bp.get("/<int:book_id>/cover")
def cover(book_id):
    user = S.require_social()
    return serve_cover(_copy(_get(book_id, user)))


@bp.get("/<int:book_id>/media/<token>")
def media(book_id, token):
    user = S.require_social()
    return serve_media(_copy(_get(book_id, user)), token)


@bp.get("/<int:book_id>/file.epub")
def file_epub(book_id):
    user = S.require_social()
    pb = _get(book_id, user)
    if pb.author_id != user.id and not pb.download_allowed:
        return fail("El autor no permite descargar este libro.", 403)
    return serve_epub(_copy(pb))


# ── reactions & replies ───────────────────────────────────────────────────


@bp.post("/<int:book_id>/react")
def react(book_id):
    user = S.require_social()
    pb = _get(book_id, user)
    if pb.author_id == user.id:
        return fail("Tu propio libro no se puede reaccionar.")
    key = _payload().get("reaction")
    row = PublishedBookReaction.query.filter_by(book_id=pb.id, user_id=user.id).first()
    if key in (None, ""):
        if row:
            db.session.delete(row)
    elif key in REACTIONS:
        if row:
            row.reaction = key
        else:
            db.session.add(PublishedBookReaction(book_id=pb.id, user_id=user.id, reaction=key))
    else:
        return fail("Reacción no válida.")
    db.session.commit()
    return ok({"reaction": key or None})


@bp.post("/<int:book_id>/comments")
def comment(book_id):
    user = S.require_social()
    pb = _get(book_id, user)
    data = _payload()
    body = (data.get("body") or "").strip()[:1000]
    if not body:
        return fail("Escribe algo antes de enviarlo.")
    S.rate_limit(PublishedBookComment.query.filter_by(author_id=user.id), PublishedBookComment.created_at, "comment")
    if pb.author_id == user.id:
        thread = _int(data.get("threadUserId"))
        started = PublishedBookComment.query.filter_by(book_id=pb.id, thread_user_id=thread).first() if thread else None
        if not started:
            return fail("Solo puedes responder a quien te ha escrito.", 404)
        reader = db.session.get(User, thread)
        if reader is None or S.blocked_between(user.id, thread) or not S.are_friends(user.id, thread):
            return fail("Ya no puedes escribirle a esta persona.", 403)
        db.session.add(PublishedBookComment(book_id=pb.id, thread_user_id=thread, author_id=user.id, body=body))
        S.notify(thread, "pubbook_reply", user.id, pb.id)
    else:
        db.session.add(PublishedBookComment(book_id=pb.id, thread_user_id=user.id, author_id=user.id, body=body))
        S.notify(pb.author_id, "pubbook_comment", user.id, pb.id)
    db.session.commit()
    return ok({"threads": _threads(pb, user)}, 201)


@bp.delete("/<int:book_id>/comments/<int:comment_id>")
def delete_comment(book_id, comment_id):
    user = S.require_social()
    pb = _get(book_id, user)
    row = PublishedBookComment.query.filter_by(id=comment_id, book_id=pb.id, author_id=user.id).first()
    if not row:
        return fail("Ese mensaje no es tuyo.", 404)
    db.session.delete(row)
    db.session.commit()
    return ok({"threads": _threads(pb, user)})
