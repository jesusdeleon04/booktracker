"""The Writer's Studio audio library: upload (or a recording), list, play and delete.

Every route looks the audio up by (token or id, signed-in user), so somebody else's audio is simply
"not found" (404). Playing needs the session (the browser fetches the file with its login header and
plays a blob): the hosted bucket can only be read with the owner's own JWT.
"""
import os
import uuid

from flask import Blueprint, Response, request, send_file

from models import StudioAudio, Writing, db
from services import book_files as files
from services import studio_audio as svc
from services.atlas_media import atlas_notes_using
from services.serializers import iso
from services.users import bearer_token, current_user

from .common import fail, ok

bp = Blueprint("studio_audio", __name__)


def _owner(user):
    """First folder of a storage key (the Supabase policy compares it with auth.uid())."""
    import config

    if config.AUTH_REQUIRED and not user.supabase_uid:
        raise files.StorageError(409, "Tu cuenta aún no está enlazada con Supabase. Cierra sesión, vuelve a entrar e inténtalo de nuevo.")
    return user.supabase_uid if config.AUTH_REQUIRED else str(user.id)


def _storage():
    return svc.audio_storage_for(bearer_token())


def used_by(user_id, token):
    """How many of the writer's writings place this audio (a marker line holds its token)."""
    # a trashed writing may come back: its audio is still in use
    writings = Writing.query.execution_options(include_trashed=True).filter(Writing.user_id == user_id, Writing.content.contains(f"[[audio:{token}")).count()
    return writings + atlas_notes_using(user_id, token)


def _dict(row, used=None):
    return {
        "id": row.id,
        "token": row.token,
        "url": f"/api/studio/audio/{row.token}",
        "format": row.ext,
        "mime": svc.FORMATS.get(row.ext, "application/octet-stream"),
        "size": row.size_bytes,
        "duration": row.duration_s,
        "title": row.title or "",
        "createdAt": iso(row.created_at),
        "usedBy": used if used is not None else used_by(row.user_id, row.token),
    }


@bp.get("/api/studio/audio")
def list_audio():
    user = current_user()
    rows = StudioAudio.query.filter_by(user_id=user.id).order_by(StudioAudio.created_at.desc()).all()
    return ok([_dict(r) for r in rows])


@bp.get("/api/studio/audio/limits")
def audio_limits():
    return ok({"maxBytes": svc.MAX_AUDIO_BYTES, "maxMb": svc.MAX_AUDIO_MB, "maxSeconds": svc.MAX_AUDIO_SECONDS, "formats": sorted(svc.FORMATS)})


@bp.post("/api/studio/audio")
def upload_audio():
    user = current_user()
    request.max_content_length = svc.MAX_AUDIO_BYTES + 2 * 1024 * 1024  # this route may exceed the app-wide 32 MB
    file = request.files.get("file")
    if not file:
        return fail("No se recibió ningún audio.")
    try:
        duration = svc.parse_duration(request.form.get("duration"))
    except svc.InvalidAudio as exc:
        return fail(str(exc), 422)
    try:
        path, sha, size = files.spool_upload(file, limit=svc.MAX_AUDIO_BYTES)
    except files.InvalidFile as exc:
        return fail(str(exc), 413 if "máximo" in str(exc) else 400)
    try:
        ext = svc.sniff_audio(files.read_head(path, 16))
        if not ext:
            return fail("Formato no compatible. Usa MP3, M4A, OGG o WebM.", 415)
        same = StudioAudio.query.filter_by(user_id=user.id, sha256=sha).first()
        if same:
            return ok({**_dict(same), "duplicate": True}, 200)
        key = svc.storage_key(_owner(user), sha, ext)
        try:
            _storage().put(key, path, svc.FORMATS[ext])
        except files.StorageError as exc:
            db.session.rollback()
            print(f"[studio_audio] storage refused the upload: {exc.status} {exc.message}")
            return fail(exc.message, exc.status)
        row = StudioAudio(user_id=user.id, token=uuid.uuid4().hex, sha256=sha, ext=ext, size_bytes=size,
                          duration_s=duration, title=(request.form.get("title") or "").strip()[:200], storage_key=key)
        db.session.add(row)
        try:
            db.session.commit()
        except Exception:
            db.session.rollback()
            _storage().delete(key)  # never leave the bytes orphaned in the bucket
            raise
        return ok(_dict(row, 0), 201)
    finally:
        if os.path.exists(path):
            os.unlink(path)


def _safe(resp):
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Cache-Control"] = "private, no-store"
    resp.headers["Content-Security-Policy"] = "sandbox; default-src 'none'"
    return resp


@bp.get("/api/studio/audio/<token>")
def play_audio(token):
    row = StudioAudio.query.filter_by(user_id=current_user().id, token=token).first() if len(token) == 32 else None
    if not row:
        return fail("Audio no encontrado.", 404)
    mime = svc.FORMATS.get(row.ext, "application/octet-stream")
    storage = _storage()
    if storage.name == "local":
        if not storage.exists(row.storage_key):
            return fail("Audio no encontrado.", 404)
        return _safe(send_file(storage.local_path(row.storage_key), mimetype=mime, conditional=True, max_age=0))
    upstream = storage.open_stream(row.storage_key, request.headers.get("Range"))
    if upstream.status_code not in (200, 206):
        return fail("Audio no encontrado.", 404)
    resp = Response(upstream.iter_content(256 * 1024), status=upstream.status_code, mimetype=mime)
    for h in ("Content-Length", "Content-Range", "Accept-Ranges"):
        if upstream.headers.get(h):
            resp.headers[h] = upstream.headers[h]
    return _safe(resp)


@bp.delete("/api/studio/audio/<int:audio_id>")
def delete_audio(audio_id):
    user = current_user()
    row = StudioAudio.query.filter_by(id=audio_id, user_id=user.id).first()
    if not row:
        return fail("Audio no encontrado.", 404)
    used = used_by(user.id, row.token)
    if used and not request.args.get("force"):
        return fail(f"Este audio está en {used} escrito(s).", 409, usedBy=used)
    key = row.storage_key
    db.session.delete(row)
    db.session.commit()
    _storage().delete(key)
    return ok({"id": audio_id})


def export_audio(user, with_bytes=False):
    """Backup entries: metadata always, the bytes (base64) only when asked for."""
    import base64

    out = []
    storage = _storage() if with_bytes else None
    for row in StudioAudio.query.filter_by(user_id=user.id).order_by(StudioAudio.id).all():
        entry = {"id": row.id, "token": row.token, "format": row.ext, "duration": row.duration_s, "title": row.title or "", "size": row.size_bytes}
        if with_bytes:
            blob = _read_bytes(storage, row)
            if blob:
                entry["data"] = base64.b64encode(blob).decode("ascii")
        out.append(entry)
    return out


def _read_bytes(storage, row):
    try:
        if storage.name == "local":
            with open(storage.local_path(row.storage_key), "rb") as fh:
                return fh.read()
        upstream = storage.open_stream(row.storage_key)
        return upstream.content if upstream.status_code == 200 else None
    except (OSError, files.StorageError):
        return None


def import_audio(user, entries):
    """Recreate the audio library of a backup. Returns {old token: new token} for the writings."""
    import base64
    import hashlib
    import tempfile

    mapping = {}
    for entry in entries or []:
        try:
            blob = base64.b64decode(entry.get("data") or "", validate=True)
        except ValueError:
            continue
        if not blob or len(blob) > svc.MAX_AUDIO_BYTES:
            continue
        ext = svc.sniff_audio(blob[:16])
        if not ext:
            continue
        sha = hashlib.sha256(blob).hexdigest()
        row = StudioAudio.query.filter_by(user_id=user.id, sha256=sha).first()
        if row is None:
            key = svc.storage_key(_owner(user), sha, ext)
            fd, path = tempfile.mkstemp(prefix="bt-audio-")
            try:
                with os.fdopen(fd, "wb") as out:
                    out.write(blob)
                _storage().put(key, path, svc.FORMATS[ext])
            except files.StorageError:
                continue
            finally:
                os.unlink(path)
            try:
                duration = svc.parse_duration(entry.get("duration"))
            except svc.InvalidAudio:
                duration = None
            row = StudioAudio(user_id=user.id, token=uuid.uuid4().hex, sha256=sha, ext=ext, size_bytes=len(blob),
                              duration_s=duration, title=str(entry.get("title") or "")[:200], storage_key=key)
            db.session.add(row)
            db.session.flush()
        if entry.get("token"):
            mapping[entry["token"]] = row.token
    return mapping
