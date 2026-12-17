"""/api/pareja/keepsakes — the reliquias of Eros. Both members, nobody else; each edits only what they made."""
import io
from datetime import datetime

from flask import abort, request, send_file

from models import db
from pareja_keepsake_models import KINDS, CoupleKeepsake
from pareja_models import CoupleMedia
from pareja_sheets_models import PAPERS
from services import pareja as P
from services import pareja_keepsakes as K
from services import pareja_sheets as H

from .common import fail, ok
from .pareja import _me, _name, _now, bp
from .social import _int, _payload

MAX_KEEPSAKES = 600
TABLE = "couple_keepsakes"


def _book(user, write=False):
    couple = P.my_book(user, need_active=write)
    H.require_ready(TABLE)
    return couple


def _keepsake(keepsake_id, couple):
    k = db.session.get(CoupleKeepsake, keepsake_id)
    if not k or k.couple_id != couple.id or k.withdrawn_at:
        abort(404, description="Esa reliquia no existe.")
    return k


def _mine(keepsake_id, couple, user):
    k = _keepsake(keepsake_id, couple)
    if k.author_id != user.id:
        abort(403, description="Solo quien la hizo puede cambiarla.")
    if k.locked:
        abort(409, description="Está fijada: suéltala antes de cambiarla.")
    return k


def _fill(k, couple, data):
    """Copies what the request names, and remembers each of those as written by a person."""
    written = set()
    if "title" in data:
        k.title, _ = P.short(data.get("title"), 200), written.add("title")
    if "body" in data:
        k.body = (data.get("body") if isinstance(data.get("body"), str) else "").strip()[:20000]
        written.add("body")
    if "paper" in data:
        if data["paper"] not in PAPERS:
            abort(400, description="Ese papel no existe.")
        k.paper, _ = data["paper"], written.add("paper")
    if "openAt" in data and k.kind == "capsule":
        k.open_at, _ = P.clean_date(data.get("openAt")), written.add("openAt")
    if "mediaId" in data:
        media = db.session.get(CoupleMedia, _int(data.get("mediaId")) or 0)
        if not media or media.couple_id != couple.id:
            abort(400, description="Esa foto no es de vuestro libro.")
        k.media_id, _ = media.id, written.add("photo")
    extra = data.get("extra") if isinstance(data.get("extra"), dict) else {}
    before = dict(k.extra or {})
    k.extra = K.clean_extra(k.kind, extra, before)
    written |= {name for name in extra if name in K.EXTRA[k.kind]}
    k.author_fields = sorted(set(k.author_fields or []) | written)


@bp.get("/keepsakes")
def keepsakes():
    user = _me()
    couple = P.my_book(user)
    if not H.ready(TABLE):
        return ok({"available": False, "items": []})
    rows = CoupleKeepsake.query.filter_by(couple_id=couple.id, withdrawn_at=None).order_by(CoupleKeepsake.id.desc()).all()
    return ok({"available": True, "items": [K.keepsake_dict(k, user.id) for k in rows]})


@bp.post("/keepsakes")
def create_keepsake():
    user = _me()
    couple = _book(user, write=True)
    data = _payload()
    kind = data.get("kind")
    if kind not in KINDS:
        return fail("Ese tipo de reliquia no existe.")
    if CoupleKeepsake.query.filter_by(couple_id=couple.id, withdrawn_at=None).count() >= MAX_KEEPSAKES:
        return fail("Ya no caben más reliquias.", 409)
    k = CoupleKeepsake(couple_id=couple.id, author_id=user.id, author_name=_name(user), kind=kind, extra={}, author_fields=[])
    _fill(k, couple, data)
    if not (k.title or k.body or k.media_id or (k.extra or {}).get("sky") or (k.extra or {}).get("spotify")):
        return fail("Está en blanco: escribe algo antes de guardarla.")
    db.session.add(k)
    db.session.commit()
    return ok(K.keepsake_dict(k, user.id), 201)


@bp.patch("/keepsakes/<int:keepsake_id>")
def edit_keepsake(keepsake_id):
    user = _me()
    couple = _book(user, write=True)
    data = _payload()
    k = _keepsake(keepsake_id, couple)
    if "locked" in data:
        if k.author_id != user.id:
            return fail("Solo quien la hizo puede fijarla o soltarla.", 403)
        k.locked = bool(data["locked"])
    if set(data) - {"locked"}:
        k = _mine(keepsake_id, couple, user)
        _fill(k, couple, data)
        k.updated_at = _now()
    db.session.commit()
    return ok(K.keepsake_dict(k, user.id))


@bp.delete("/keepsakes/<int:keepsake_id>")
def withdraw_keepsake(keepsake_id):
    user = _me()
    couple = _book(user)
    if couple.status == "active":
        _book(user, write=True)
    k = _mine(keepsake_id, couple, user)
    k.withdrawn_at, k.audio, k.audio_mime, k.audio_size = _now(), None, None, 0
    db.session.commit()
    return ok({"withdrawn": True})


@bp.post("/keepsakes/<int:keepsake_id>/open")
def open_keepsake(keepsake_id):
    user = _me()
    couple = _book(user)
    k = _keepsake(keepsake_id, couple)
    if K.sealed_for(k, user.id):
        if K.too_soon(k):
            return fail("Todavía no: está sellada hasta su fecha.", 409)
        k.opened_at = _now()
        db.session.commit()
    return ok(K.keepsake_dict(k, user.id))


@bp.post("/keepsakes/<int:keepsake_id>/turn")
def add_turn(keepsake_id):
    """A four-handed text: one turn each, never two in a row."""
    user = _me()
    couple = _book(user, write=True)
    k = _keepsake(keepsake_id, couple)
    if k.kind != "story":
        return fail("Eso no se escribe por turnos.")
    text = (_payload().get("text") or "") if isinstance(_payload().get("text"), str) else ""
    text = text.strip()[:2000]
    turns = list((k.extra or {}).get("turns", []))
    if not text:
        return fail("El turno está en blanco.")
    if (turns[-1]["authorId"] if turns else k.author_id) == user.id and (turns or k.body):
        return fail("Ahora le toca a la otra persona.", 409)
    if len(turns) >= 200:
        return fail("Este texto ya está completo.", 409)
    turns.append({"authorId": user.id, "name": _name(user), "text": text, "at": datetime.utcnow().date().isoformat()})
    k.extra = {**(k.extra or {}), "turns": turns}
    k.updated_at = _now()
    db.session.commit()
    return ok(K.keepsake_dict(k, user.id), 201)


@bp.post("/keepsakes/<int:keepsake_id>/redeem")
def redeem_voucher(keepsake_id):
    user = _me()
    couple = _book(user, write=True)
    k = _keepsake(keepsake_id, couple)
    if k.kind != "voucher" or k.author_id == user.id:
        return fail("Solo quien recibe un vale puede canjearlo.", 409)
    if not (k.extra or {}).get("redeemedAt"):
        k.extra = {**(k.extra or {}), "redeemedAt": datetime.utcnow().date().isoformat()}
        db.session.commit()
    return ok(K.keepsake_dict(k, user.id))


@bp.post("/keepsakes/<int:keepsake_id>/audio")
def upload_audio(keepsake_id):
    user = _me()
    couple = _book(user, write=True)
    k = _mine(keepsake_id, couple, user)
    if k.kind not in ("music", "photo", "dedicated", "capsule"):
        return fail("Esta reliquia no lleva sonido.")
    file = request.files.get("file")
    mime = (file.mimetype or "").split(";")[0].lower() if file else ""
    if mime not in K.AUDIO_MIMES:
        return fail("Sube un archivo de audio (mp3, m4a, ogg, webm o wav).")
    raw = file.read(K.MAX_AUDIO_BYTES + 1)
    if not raw or len(raw) > K.MAX_AUDIO_BYTES:
        return fail("El audio pesa demasiado (máximo 4 MB).", 413)
    used = db.session.query(db.func.coalesce(db.func.sum(CoupleKeepsake.audio_size), 0)).filter(
        CoupleKeepsake.couple_id == couple.id, CoupleKeepsake.id != k.id).scalar()
    if used + len(raw) > K.MAX_AUDIO_TOTAL:
        return fail("Ya no queda espacio para más audio en vuestro libro.", 409)
    k.audio, k.audio_mime, k.audio_size = raw, mime, len(raw)
    k.author_fields = sorted(set(k.author_fields or []) | {"audio"})
    db.session.commit()
    return ok(K.keepsake_dict(k, user.id))


@bp.get("/keepsakes/<int:keepsake_id>/audio")
def play_audio(keepsake_id):
    user = _me()
    couple = _book(user)
    k = _keepsake(keepsake_id, couple)
    if not k.audio_mime or K.sealed_for(k, user.id):
        abort(404, description="No hay audio.")
    return send_file(io.BytesIO(k.audio), mimetype=k.audio_mime, max_age=0)
