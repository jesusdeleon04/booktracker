"""
/api/pareja — Nuestro Libro, the universe of a couple inside the Tertulia.

Spaces: la entrada (state + summary), la carta abierta (letters), nuestro libro
(the chronological book), el archivo (objects and photos) and el laboratorio de
citas (plans). Everything is private to the two people of a couple.
"""
import secrets
from datetime import datetime

from flask import Blueprint, Response, abort, request, send_file
from models import User, db
from pareja_models import Couple, CoupleChapter, CoupleLetter, CoupleMedia, CoupleObject, CouplePlan
from services import pareja as P
from services import pareja_farewell as F
from services import pareja_music as M
from services import social as S
from social_models import Notification

from .common import fail, ok
from .social import _int, _payload, people

bp = Blueprint("pareja", __name__, url_prefix="/api/pareja")


def _now():
    return datetime.utcnow()


def _me():
    user = S.require_social()
    S.ensure_profile(user)
    return user


def _name(user):
    return S.display_name(user)[:120]


def _clear_notifications(user_id, kind, ref_id):
    Notification.query.filter_by(user_id=user_id, kind=kind, ref_id=ref_id).delete()


# ── the doorway: state, candidates, invitation ────────────────────────────


def _state(user):
    F.sweep_expired()  # books closed more than 30 days ago are erased the first time anyone looks, once a day
    couple = P.open_couple(user.id)
    if couple is None:
        closed = P.last_closed(user.id)
        if closed is None:
            return {"status": "none", "couple": None}
        couple = closed
        status = "closed"
    else:
        status = couple.status if couple.status == "active" else ("pending_out" if couple.inviter_id == user.id else "pending_in")
    oid = P.other_id(couple, user.id)
    cards = people([oid])
    out = {"status": status, "couple": P.couple_dict(couple, user.id, cards)}
    if status in ("active", "closed"):
        out["locked"] = bool(oid and S.blocked_between(user.id, oid))
        out["summary"] = _summary(user, couple)
    if status == "closed":
        out["farewell"] = F.farewell_state(couple, user.id)
    return out


def _summary(user, couple):
    letters = CoupleLetter.query.filter(CoupleLetter.couple_id == couple.id, CoupleLetter.withdrawn_at.is_(None))
    sent = [l for l in letters.filter(CoupleLetter.status == "sent").order_by(CoupleLetter.sent_at.desc(), CoupleLetter.id.desc()).all()
            if P.letter_visible(l, user.id)]
    objects = CoupleObject.query.filter_by(couple_id=couple.id, withdrawn_at=None).count()
    drafts = letters.filter(CoupleLetter.status == "draft", CoupleLetter.author_id == user.id, CoupleLetter.hidden_author_at.is_(None)).count()
    last = sent[0] if sent else None
    return {
        "unreadLetters": P.recent_unread(user.id, couple.id), "drafts": drafts, "letters": len(sent), "objects": objects,
        "plans": P.planned_count(couple.id), "proposals": P.proposals_for(user.id, couple.id),
        "lastLetter": P.letter_dict(last, user.id) if last else None,
    }


@bp.get("/state")
def state():
    return ok(_state(_me()))


@bp.get("/candidates")
def candidates():
    """Accepted friends who are free to be invited (nobody who is already in an open couple)."""
    user = _me()
    ids = S.friend_ids(user.id) - S.hidden_ids(user.id)
    busy = set()
    for c in Couple.query.filter(Couple.status.in_(("pending", "active"))).all():
        busy.update(i for i in (c.inviter_id, c.partner_id) if i)
    cards = people(i for i in ids if i not in busy)
    return ok(sorted(cards.values(), key=lambda c: (c["name"] or "").lower()))


@bp.post("/invite")
def invite():
    user = _me()
    if P.open_couple(user.id):
        return fail("Ya tienes un universo abierto o una invitación en curso.", 409)
    target = S.require_friend(user, _int(_payload().get("userId")))
    if P.open_couple(target.id):
        return fail("Esa persona ya tiene un universo o una invitación en curso.", 409)
    S.rate_limit(Couple.query.filter_by(inviter_id=user.id), Couple.created_at, "couple_invite")
    couple = Couple(inviter_id=user.id, partner_id=target.id, inviter_name=_name(user), partner_name=_name(target), status="pending",
                    message=P.short(_payload().get("message"), 280) or None)
    db.session.add(couple)
    db.session.flush()
    S.notify(target.id, "couple_invite", user.id, couple.id)
    db.session.commit()
    return ok(_state(user), 201)


def _pending(user, as_invited):
    couple = P.open_couple(user.id)
    if couple is None or couple.status != "pending" or (couple.partner_id == user.id) != as_invited:
        abort(404, description="No hay ninguna invitación pendiente.")
    return couple


@bp.post("/invite/accept")
def accept():
    user = _me()
    couple = _pending(user, True)
    if couple.inviter_id is None or S.blocked_between(user.id, couple.inviter_id) or not S.are_friends(user.id, couple.inviter_id):
        abort(403, description="Esta invitación ya no se puede aceptar.")
    couple.status, couple.accepted_at, couple.partner_name = "active", _now(), _name(user)
    _clear_notifications(user.id, "couple_invite", couple.id)
    S.notify(couple.inviter_id, "couple_accept", user.id, couple.id)
    db.session.commit()
    return ok(_state(user))


@bp.post("/invite/decline")
def decline():
    user = _me()
    couple = _pending(user, True)
    couple.status, couple.message = "declined", None  # «Ahora no» leaves no trace of what was written
    _clear_notifications(user.id, "couple_invite", couple.id)
    db.session.commit()
    return ok(_state(user))


@bp.delete("/invite")
def cancel_invite():
    user = _me()
    couple = _pending(user, False)
    _clear_notifications(couple.partner_id, "couple_invite", couple.id)
    db.session.delete(couple)
    db.session.commit()
    return ok(_state(user))


@bp.post("/close")
def close():
    """Either of the two closes the book: it stays, read-only, for both."""
    user = _me()
    couple = P.open_couple(user.id)
    if couple is None or couple.status != "active":
        return fail("No hay un universo abierto que cerrar.", 404)
    couple.status, couple.closed_at, couple.closed_by = "closed", _now(), user.id
    db.session.commit()
    return ok(_state(user))


def _closed_book(user):
    couple = P.last_closed(user.id)
    if couple is None:
        abort(404, description="No hay un libro cerrado.")
    return couple


@bp.get("/farewell/export")
def farewell_export():
    """Each person's own copy of the closed book: index.html, letters (.txt), photos and datos.json in one .zip."""
    user = _me()
    couple = _closed_book(user)
    return send_file(F.build_zip(couple, user.id), mimetype="application/zip", as_attachment=True,
                     download_name=f"eros-{couple.closed_at.date().isoformat() if couple.closed_at else 'cerrado'}.zip")


@bp.post("/farewell/confirm")
def farewell_confirm():
    """«Ya tengo mi copia»: when both have said it, the universe is erased for good (otherwise 30 days after closing)."""
    user = _me()
    couple = _closed_book(user)
    erased = F.confirm(couple, user.id)
    return ok({"erased": erased, **_state(user)})


@bp.patch("/couple")
def edit_couple():
    user = _me()
    couple = P.my_book(user, need_active=True)
    data = _payload()
    if "startedOn" in data:
        couple.started_on = P.clean_date(data.get("startedOn"))
    db.session.commit()
    return ok(_state(user))


# ── la carta abierta ──────────────────────────────────────────────────────


def _my_letter(letter_id, user, couple=None):
    letter = db.session.get(CoupleLetter, letter_id)
    couple = couple or (db.session.get(Couple, letter.couple_id) if letter else None)
    if not letter or not couple or not P.is_member(couple, user.id) or couple.status not in ("active", "closed") \
            or not P.letter_visible(letter, user.id):
        abort(404, description="Esta carta no existe o no es para ti.")
    return letter, couple


@bp.get("/letters")
def list_letters():
    user = _me()
    couple = P.my_book(user)
    box = request.args.get("box", "all")  # all | drafts | received | sent
    rows = CoupleLetter.query.filter_by(couple_id=couple.id).order_by(
        CoupleLetter.sent_at.desc(), CoupleLetter.updated_at.desc(), CoupleLetter.id.desc()).all()
    rows = [l for l in rows if P.letter_visible(l, user.id)]
    if box == "drafts":
        rows = [l for l in rows if l.status == "draft"]
    elif box == "received":
        rows = [l for l in rows if l.author_id != user.id]
    elif box == "sent":
        rows = [l for l in rows if l.author_id == user.id and l.status == "sent"]
    return ok([P.letter_dict(l, user.id) for l in rows])


def _letter_fields(letter, data, partial):
    if not partial or "subject" in data:
        letter.subject = P.short(data.get("subject"), 300)
    if not partial or "dedication" in data:
        letter.dedication = P.short(data.get("dedication"), 160) or None
    if not partial or "content" in data:
        content = (data.get("content") if isinstance(data.get("content"), str) else "").replace("\r\n", "\n")
        if len(content) > P.MAX_LETTER_CHARS:
            abort(400, description="La carta es demasiado larga.")
        letter.content, letter.word_count = content, P.word_count(content)
    if "stationery" in data:
        letter.stationery = data["stationery"] if data["stationery"] in P.STATIONERY else "marfil"
    if "seal" in data:
        letter.seal = data["seal"] if data["seal"] in P.SEALS else "lacre"
    if "chapterId" in data:
        letter.chapter_id = _chapter_id(letter.couple_id, data.get("chapterId"))


def _chapter_id(couple_id, value):
    cid = _int(value)
    if not cid:
        return None
    chapter = db.session.get(CoupleChapter, cid)
    if not chapter or chapter.couple_id != couple_id or chapter.withdrawn_at:
        abort(400, description="Ese capítulo no existe en vuestro libro.")
    return chapter.id


@bp.post("/letters")
def create_letter():
    """Saves a draft (private to its author). The same clientKey returns the same draft."""
    user = _me()
    couple = P.my_book(user, need_active=True)
    data = _payload()
    key = P.short(data.get("clientKey"), 64) or secrets.token_hex(16)
    existing = CoupleLetter.query.filter_by(couple_id=couple.id, author_id=user.id, client_key=key).first()
    if existing:
        return ok(P.letter_dict(existing, user.id, full=True))
    letter = CoupleLetter(couple_id=couple.id, author_id=user.id, author_name=_name(user), client_key=key, status="draft")
    _letter_fields(letter, data, partial=False)
    db.session.add(letter)
    db.session.commit()
    return ok(P.letter_dict(letter, user.id, full=True), 201)


@bp.patch("/letters/<int:letter_id>")
def edit_letter(letter_id):
    user = _me()
    couple = P.my_book(user, need_active=True)
    letter, _ = _my_letter(letter_id, user, couple)
    if letter.author_id != user.id:
        abort(404, description="Esta carta no existe o no es para ti.")
    if letter.status == "sent":
        return fail("Una carta enviada ya no se puede modificar.", 409)
    _letter_fields(letter, _payload(), partial=True)
    letter.updated_at = _now()
    db.session.commit()
    return ok(P.letter_dict(letter, user.id, full=True))


@bp.delete("/letters/<int:letter_id>")
def delete_draft(letter_id):
    user = _me()
    letter, _ = _my_letter(letter_id, user)
    if letter.author_id != user.id or letter.status != "draft":
        return fail("Solo puedes tirar un borrador tuyo. Una carta enviada se oculta o, al cerrar el libro, se retira.", 409)
    db.session.delete(letter)
    db.session.commit()
    return ok({"deleted": True})


@bp.post("/letters/<int:letter_id>/send")
def send_letter(letter_id):
    user = _me()
    couple = P.my_book(user, need_active=True)
    letter, _ = _my_letter(letter_id, user, couple)
    if letter.author_id != user.id:
        abort(404, description="Esta carta no existe o no es para ti.")
    if letter.status == "sent":
        return ok(P.letter_dict(letter, user.id))  # the same "send" twice: one letter
    if not (letter.content or "").strip():
        return fail("La carta está en blanco: escribe algo antes de enviarla.")
    S.rate_limit(CoupleLetter.query.filter_by(author_id=user.id).filter(CoupleLetter.status == "sent"), CoupleLetter.sent_at, "couple_letter")
    letter.status, letter.sent_at, letter.author_name = "sent", _now(), _name(user)
    oid = P.other_id(couple, user.id)
    if oid:
        S.notify(oid, "couple_letter", user.id, letter.id)
    db.session.commit()
    return ok(P.letter_dict(letter, user.id), 200)


@bp.get("/letters/<int:letter_id>")
def read_letter(letter_id):
    user = _me()
    letter, couple = _my_letter(letter_id, user)
    first = letter.author_id != user.id and letter.status == "sent" and letter.read_at is None
    if first:  # the envelope was still sealed: the page plays the opening once
        letter.read_at = _now()
        _clear_notifications(user.id, "couple_letter", letter.id)
        db.session.commit()
    return ok({**P.letter_dict(letter, user.id, full=True), "coupleStatus": couple.status, "firstOpen": first})


@bp.post("/letters/<int:letter_id>/hide")
def hide_letter(letter_id):
    """Keeps a letter out of my own book. The other person still has it."""
    user = _me()
    letter, _ = _my_letter(letter_id, user)
    if letter.author_id == user.id:
        letter.hidden_author_at = _now()
    else:
        letter.hidden_partner_at = _now()
    db.session.commit()
    return ok({"hidden": True})


@bp.post("/letters/<int:letter_id>/withdraw")
def withdraw_letter(letter_id):
    """After the book is closed, whoever wrote a letter may take it out of both copies."""
    user = _me()
    letter, couple = _my_letter(letter_id, user)
    if couple.status != "closed":
        return fail("Solo puedes retirar lo tuyo cuando el libro está cerrado.", 409)
    if letter.author_id != user.id:
        abort(404, description="Esta carta no existe o no es para ti.")
    letter.withdrawn_at = _now()
    db.session.commit()
    return ok({"withdrawn": True})


# ── chapters, objects, photos ─────────────────────────────────────────────


@bp.post("/chapters")
def create_chapter():
    user = _me()
    couple = P.my_book(user, need_active=True)
    title = P.short(_payload().get("title"), 120)
    if not title:
        return fail("Ponle un nombre al capítulo.")
    last = CoupleChapter.query.filter_by(couple_id=couple.id).count()
    chapter = CoupleChapter(couple_id=couple.id, author_id=user.id, title=title, position=last)
    db.session.add(chapter)
    db.session.commit()
    return ok({"id": chapter.id, "title": chapter.title, "position": chapter.position}, 201)


@bp.patch("/chapters/<int:chapter_id>")
def rename_chapter(chapter_id):
    user = _me()
    couple = P.my_book(user, need_active=True)
    chapter = db.session.get(CoupleChapter, chapter_id)
    if not chapter or chapter.couple_id != couple.id or chapter.withdrawn_at:
        abort(404, description="Ese capítulo no existe.")
    title = P.short(_payload().get("title"), 120)
    if not title:
        return fail("Ponle un nombre al capítulo.")
    chapter.title = title
    db.session.commit()
    return ok({"id": chapter.id, "title": chapter.title, "position": chapter.position})


@bp.post("/objects")
def create_object():
    user = _me()
    couple = P.my_book(user, need_active=True)
    data = _payload()
    kind = data.get("kind")
    if kind not in P.OBJECT_KINDS:
        return fail("Ese tipo de pieza no existe.")
    title, body = P.short(data.get("title"), 200), (data.get("body") if isinstance(data.get("body"), str) else "").strip()[:20000]
    url = P.short(data.get("url"), 600)
    media_id = None
    card = None
    if kind == "song" and data.get("musicId"):
        try:
            card = M.provider.lookup(str(data["musicId"]))
        except M.MusicUnavailable:
            return fail("No se pudo consultar el catálogo de música. Inténtalo en un rato.", 503)
        if not card:
            return fail("Esa canción no está en el catálogo.")
        title, url = card["title"], card["storeUrl"] or ""
    elif kind in ("song", "video"):
        if not url.lower().startswith(("http://", "https://")):
            return fail("Pega el enlace completo (empieza por https://).")
        if not title:
            return fail("Escribe el título tú: la app no lo adivina.")
    else:
        url = ""
    if kind == "photo":
        media = db.session.get(CoupleMedia, _int(data.get("mediaId")) or 0)
        if not media or media.couple_id != couple.id:
            return fail("Sube primero la foto.")
        media_id = media.id
    elif kind in ("memory", "quote", "milestone") and not (title or body):
        return fail("Escribe algo antes de guardarlo.")
    S.rate_limit(CoupleObject.query.filter_by(author_id=user.id), CoupleObject.created_at, "couple_object")
    obj = CoupleObject(couple_id=couple.id, author_id=user.id, author_name=_name(user), kind=kind, title=title, body=body,
                       source=(card["artist"] if card else P.short(data.get("source"), 200)) or None, url=url or None, media_id=media_id,
                       music_provider=card["provider"] if card else None, music_id=card["id"] if card else None,
                       artwork_url=card["artworkUrl"] if card else None, preview_url=card["previewUrl"] if card else None,
                       store_url=card["storeUrl"] if card else None,
                       happened_on=P.clean_date(data.get("happenedOn")), chapter_id=_chapter_id(couple.id, data.get("chapterId")))
    db.session.add(obj)
    db.session.commit()
    return ok(P.object_dict(obj, user.id), 201)


@bp.patch("/objects/<int:object_id>")
def edit_object(object_id):
    """Its author rewrites a piece where it lies. Only what the request names changes."""
    user = _me()
    couple = P.my_book(user, need_active=True)
    obj = db.session.get(CoupleObject, object_id)
    if not obj or obj.couple_id != couple.id or obj.withdrawn_at or obj.author_id != user.id:
        abort(404, description="Esta pieza no existe o no es tuya.")
    data = _payload()
    kind = data.get("kind", obj.kind)
    if kind not in P.OBJECT_KINDS or (kind == "photo") != (obj.kind == "photo"):
        return fail("Una foto no se convierte en otra cosa, ni al revés.")
    title = P.short(data.get("title"), 200) if "title" in data else obj.title
    body = obj.body
    if "body" in data:
        body = (data.get("body") if isinstance(data.get("body"), str) else "").strip()[:20000]
    url = P.short(data.get("url"), 600) if "url" in data else (obj.url or "")
    card = None
    if kind == "song" and data.get("musicId") and str(data["musicId"]) != (obj.music_id or ""):
        try:
            card = M.provider.lookup(str(data["musicId"]))
        except M.MusicUnavailable:
            return fail("No se pudo consultar el catálogo de música. Inténtalo en un rato.", 503)
        if not card:
            return fail("Esa canción no está en el catálogo.")
        title, url = card["title"], card["storeUrl"] or ""
    catalog = bool(card) or (kind == "song" and bool(obj.music_id))
    if kind in ("song", "video"):
        if not catalog and not url.lower().startswith(("http://", "https://")):
            return fail("Pega el enlace completo (empieza por https://).")
        if not title:
            return fail("Escribe el título tú: la app no lo adivina.")
    elif kind in ("memory", "quote", "milestone") and not (title or body):
        return fail("Escribe algo antes de guardarlo.")
    obj.kind, obj.title, obj.body = kind, title, body
    if card:
        obj.source, obj.music_provider, obj.music_id = card["artist"], card["provider"], card["id"]
        obj.artwork_url, obj.preview_url, obj.store_url = card["artworkUrl"], card["previewUrl"], card["storeUrl"]
    elif kind != "song" and obj.music_id:  # it is no longer a song: the catalog card goes with it
        obj.source = obj.music_provider = obj.music_id = obj.artwork_url = obj.preview_url = obj.store_url = None
    obj.url = (url or None) if kind in ("song", "video") else None
    if "source" in data and not obj.music_id:
        obj.source = P.short(data.get("source"), 200) or None
    if "happenedOn" in data:
        obj.happened_on = P.clean_date(data.get("happenedOn"))
    db.session.commit()
    return ok(P.object_dict(obj, user.id))


@bp.get("/music/search")
def music_search():
    """Songs from the catalog, to dedicate one. Only people in an open universe may search."""
    user = _me()
    P.my_book(user, need_active=True)
    term = P.short(request.args.get("q"), 80)
    if len(term) < 2:
        return ok([])
    try:
        return ok(M.provider.search(term))
    except M.MusicUnavailable:
        return fail("No se pudo consultar el catálogo de música. Inténtalo en un rato.", 503)


@bp.get("/objects")
def list_objects():
    user = _me()
    couple = P.my_book(user)
    q = CoupleObject.query.filter_by(couple_id=couple.id, withdrawn_at=None)
    if request.args.get("kind") in P.OBJECT_KINDS:
        q = q.filter_by(kind=request.args["kind"])
    rows = q.order_by(CoupleObject.created_at.desc(), CoupleObject.id.desc()).all()
    return ok([P.object_dict(o, user.id) for o in rows])


@bp.delete("/objects/<int:object_id>")
def withdraw_object(object_id):
    """Only its author takes a piece back. While the book is open it disappears for both."""
    user = _me()
    couple = P.my_book(user)
    obj = db.session.get(CoupleObject, object_id)
    if not obj or obj.couple_id != couple.id or obj.withdrawn_at or obj.author_id != user.id:
        abort(404, description="Esta pieza no existe o no es tuya.")
    obj.withdrawn_at = _now()
    db.session.commit()
    return ok({"withdrawn": True})


@bp.post("/media")
def upload_photo():
    user = _me()
    couple = P.my_book(user, need_active=True)
    from .studio import _sniff

    file = request.files.get("file")
    if not file:
        return fail("No se recibió ninguna foto.")
    blob = file.read(P.MAX_PHOTO_BYTES + 1)
    if len(blob) > P.MAX_PHOTO_BYTES:
        return fail(f"La foto pesa más de {P.MAX_PHOTO_BYTES // 1024} KB (la app la reduce antes de subirla).", 413)
    mime, _ = _sniff(blob[:16])
    if not mime or mime == "image/gif":
        return fail("Formato no compatible. Usa JPG, PNG o WebP.", 415)
    if CoupleMedia.query.filter_by(couple_id=couple.id).count() >= P.MAX_PHOTOS:
        return fail(f"El archivo ya guarda {P.MAX_PHOTOS} fotos: retira alguna antes de añadir otra.", 409)
    media = CoupleMedia(couple_id=couple.id, uploader_id=user.id, token=secrets.token_hex(16), data=blob, mime=mime,
                        width=_int(request.form.get("width")), height=_int(request.form.get("height")), size=len(blob))
    db.session.add(media)
    db.session.commit()
    return ok({"id": media.id, "url": f"/api/pareja/media/{media.id}"}, 201)


@bp.get("/media/<int:media_id>")
def photo(media_id):
    user = _me()
    media = db.session.get(CoupleMedia, media_id)
    couple = db.session.get(Couple, media.couple_id) if media else None
    live = media and CoupleObject.query.filter_by(media_id=media.id, withdrawn_at=None).first()
    if not media or not couple or not P.is_member(couple, user.id) or couple.status not in ("active", "closed") \
            or not (live or (media.uploader_id == user.id and CoupleObject.query.filter_by(media_id=media.id).first() is None)):
        abort(404, description="Foto no encontrada.")
    resp = Response(bytes(media.data), mimetype=media.mime)
    resp.headers["Cache-Control"] = "private, max-age=3600"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


# ── el laboratorio de citas ───────────────────────────────────────────────


@bp.get("/plans")
def list_plans():
    user = _me()
    couple = P.my_book(user)
    rows = CouplePlan.query.filter_by(couple_id=couple.id, withdrawn_at=None).order_by(CouplePlan.created_at.desc(), CouplePlan.id.desc()).all()
    return ok([P.plan_dict(p, user.id) for p in rows])


@bp.post("/plans")
def create_plan():
    user = _me()
    couple = P.my_book(user, need_active=True)
    data = _payload()
    title = P.short(data.get("title"), 200)
    if not title:
        return fail("Ponle título a la cita.")
    plan = CouplePlan(couple_id=couple.id, author_id=user.id, author_name=_name(user), title=title,
                      note=(data.get("note") if isinstance(data.get("note"), str) else "").strip()[:5000],
                      place=P.short(data.get("place"), 200) or None, planned_for=P.clean_date(data.get("plannedFor")), status="idea")
    db.session.add(plan)
    db.session.commit()
    return ok(P.plan_dict(plan, user.id), 201)


@bp.patch("/plans/<int:plan_id>")
def edit_plan(plan_id):
    """idea → proposed (its author) → planned (the other person accepts) → done (either, with a memory)."""
    user = _me()
    couple = P.my_book(user, need_active=True)
    plan = db.session.get(CouplePlan, plan_id)
    if not plan or plan.couple_id != couple.id or plan.withdrawn_at:
        abort(404, description="Esta cita no existe.")
    data = _payload()
    mine = plan.author_id == user.id
    if plan.status != "done" and mine:
        if "title" in data and P.short(data["title"], 200):
            plan.title = P.short(data["title"], 200)
        if "note" in data:
            plan.note = (data["note"] if isinstance(data["note"], str) else "").strip()[:5000]
        if "place" in data:
            plan.place = P.short(data["place"], 200) or None
        if "plannedFor" in data:
            plan.planned_for = P.clean_date(data["plannedFor"])
    action = data.get("action")
    if action == "propose" and mine and plan.status == "idea":
        plan.status = "proposed"
    elif action == "accept" and not mine and plan.status == "proposed":
        plan.status = "planned"
    elif action == "decline" and not mine and plan.status == "proposed":
        plan.status = "idea"
    elif action == "done" and plan.status in ("idea", "proposed", "planned"):
        memory = (data.get("memory") if isinstance(data.get("memory"), str) else "").strip()[:20000]
        plan.status, plan.memory, plan.done_at = "done", memory, _now()
    elif action:
        return fail("Esa acción no se puede hacer ahora.", 409)
    db.session.commit()
    return ok(P.plan_dict(plan, user.id))


@bp.delete("/plans/<int:plan_id>")
def withdraw_plan(plan_id):
    user = _me()
    couple = P.my_book(user)
    plan = db.session.get(CouplePlan, plan_id)
    if not plan or plan.couple_id != couple.id or plan.withdrawn_at or plan.author_id != user.id:
        abort(404, description="Esta cita no existe o no es tuya.")
    plan.withdrawn_at = _now()
    db.session.commit()
    return ok({"withdrawn": True})


# ── nuestro libro ─────────────────────────────────────────────────────────


@bp.get("/book")
def book():
    """The living book: chapters and, in order, every sent letter, written piece and lived date."""
    user = _me()
    couple = P.my_book(user)
    entries = []
    for l in CoupleLetter.query.filter_by(couple_id=couple.id, status="sent").all():
        if P.letter_visible(l, user.id):
            d = P.letter_dict(l, user.id)
            entries.append({"type": "letter", "id": l.id, "date": (l.sent_at or l.created_at).date().isoformat(),
                            "createdAt": d["sentAt"], "chapterId": l.chapter_id, "letter": d})
    for o in CoupleObject.query.filter_by(couple_id=couple.id, withdrawn_at=None).all():
        d = P.object_dict(o, user.id)
        entries.append({"type": "object", "id": o.id, "date": o.happened_on or o.created_at.date().isoformat(),
                        "createdAt": d["createdAt"], "chapterId": o.chapter_id, "object": d})
    for p in CouplePlan.query.filter_by(couple_id=couple.id, status="done", withdrawn_at=None).all():
        entries.append({"type": "plan", "id": p.id, "date": p.planned_for or (p.done_at or p.created_at).date().isoformat(),
                        "createdAt": P.plan_dict(p, user.id)["doneAt"], "chapterId": None, "plan": P.plan_dict(p, user.id)})
    entries.sort(key=P.entry_sort_key)
    chapters = CoupleChapter.query.filter_by(couple_id=couple.id, withdrawn_at=None).order_by(CoupleChapter.position, CoupleChapter.id).all()
    oid = P.other_id(couple, user.id)
    return ok({
        "couple": P.couple_dict(couple, user.id, people([oid])),
        "chapters": [{"id": c.id, "title": c.title, "position": c.position} for c in chapters],
        "entries": entries,
    })


@bp.get("/summary")
def summary():
    user = _me()
    couple = open_or_closed = P.open_couple(user.id) or P.last_closed(user.id)
    if couple is None or couple.status in ("pending", "declined"):
        return ok({"unreadLetters": 0, "pendingInvite": bool(couple and couple.status == "pending" and couple.partner_id == user.id)})
    return ok({**_summary(user, open_or_closed), "pendingInvite": False})


from . import pareja_sheets  # noqa: E402,F401  the album's sheets hang from this same blueprint
from . import pareja_keepsakes  # noqa: E402,F401
