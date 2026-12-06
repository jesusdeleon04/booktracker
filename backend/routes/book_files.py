"""Uploaded ebooks and PDFs: upload, serve, reading position and highlights.

Every route looks the book up by (id, signed-in user), so somebody else's book or
file is simply "not found" (404), never "forbidden". The file is only ever sent
back with a MIME from a fixed list, `nosniff` and a safe Content-Disposition.
"""
import json
import os
import uuid

from flask import Blueprint, Response, request, send_file

import config
from models import Book, BookFile, BookHighlight, db
from services import book_files as svc
from services.serializers import iso
from services.users import bearer_token, current_user

from .common import fail, ok
from .library import _book_json, _record_changes, apply_bibliographic, apply_personal, find_duplicate
from services.serializers import book_to_dict

bp = Blueprint("book_files", __name__)


def _owner(user):
    """First folder of a storage key (Supabase policies compare it with auth.uid())."""
    if config.AUTH_REQUIRED and not user.supabase_uid:
        raise svc.StorageError(409, "Tu cuenta aún no está enlazada con Supabase. Cierra sesión, vuelve a entrar e inténtalo de nuevo.")
    return user.supabase_uid if config.AUTH_REQUIRED else str(user.id)


def _storage():
    return svc.storage_for(bearer_token())


def _get_book(book_id):
    return Book.query.filter_by(id=book_id, user_id=current_user().id).first()


def _get_file(book_id):
    return BookFile.query.filter_by(book_id=book_id, user_id=current_user().id).first()


def purge_book_files(book):
    """Remove the uploaded copy (bytes and rows) of a book that is being deleted."""
    f = BookFile.query.filter_by(book_id=book.id, user_id=book.user_id).first()
    BookHighlight.query.filter_by(book_id=book.id, user_id=book.user_id).delete()
    if f:
        _storage().delete(f.storage_key)
        db.session.delete(f)
    db.session.flush()  # rows first, so the book's own cascade has nothing left to double-delete


def _json_list(value):
    if not value:
        return []
    try:
        data = json.loads(value)
        if isinstance(data, list):
            return [str(a).strip() for a in data if str(a).strip()]
    except ValueError:
        pass
    return [a.strip() for a in str(value).split(",") if a.strip()]


def _store(user, book, path, sha, size, fmt, original_name, cover_bytes):
    """Save the bytes and (re)write the BookFile row for `book`."""
    storage = _storage()
    key = svc.storage_key(_owner(user), sha, fmt)
    storage.put(key, path, svc.FORMATS[fmt][0])  # raises StorageError with the real reason
    cover, cover_mime = svc.thumbnail(cover_bytes)
    row = BookFile.query.filter_by(book_id=book.id, user_id=user.id).first()
    if row and row.sha256 != sha:
        storage.delete(row.storage_key)
    if row is None:
        row = BookFile(user_id=user.id, book_id=book.id)
        db.session.add(row)
    row.sha256, row.format, row.size_bytes = sha, fmt, size
    row.original_name = svc.safe_name(original_name)
    row.storage_key = key
    row.cover_data, row.cover_mime = cover, cover_mime
    row.cover_token = uuid.uuid4().hex if cover else None
    return row


def _commit_or_cleanup(user, key):
    """If the database refuses the row, do not leave the bytes orphaned in the bucket."""
    try:
        db.session.commit()
    except Exception:
        db.session.rollback()
        _storage().delete(key)
        raise


def _read_upload():
    """Validate the multipart upload. Returns (path, sha, size, fmt) or raises InvalidFile."""
    request.max_content_length = svc.MAX_UPLOAD_BYTES + 4 * 1024 * 1024  # this route may exceed the app-wide 32 MB
    file = request.files.get("file")
    if not file:
        raise svc.InvalidFile("No se recibió ningún archivo.")
    path, sha, size = svc.spool_upload(file)
    try:
        fmt = svc.sniff_book(path)
    except svc.InvalidFile:
        os.unlink(path)
        raise
    return path, sha, size, fmt, file.filename


@bp.post("/api/books/upload")
def upload_new():
    """Upload a file and give it a book: reuse the one already in the library when
    it is the same work, otherwise create it from the file's own metadata."""
    user = current_user()
    try:
        path, sha, size, fmt, name = _read_upload()
    except svc.InvalidFile as exc:
        return fail(str(exc), 415 if "Solo se admiten" in str(exc) else 413 if "máximo" in str(exc) else 400)
    try:
        same = BookFile.query.filter_by(user_id=user.id, sha256=sha).first()
        if same:
            book = Book.query.filter_by(id=same.book_id, user_id=user.id).first()
            return ok({"book": _book_json(book), "duplicate": True, "attached": False})

        meta = svc.epub_metadata(path) if fmt == "epub" else {}
        cover = meta.get("cover") if meta else None
        cover_upload = request.files.get("cover")
        if cover_upload:
            cover = cover_upload.read(svc.MAX_COVER_BYTES + 1)
        title = (request.form.get("title") or meta.get("title") or os.path.splitext(svc.safe_name(name))[0]).strip()
        authors = _json_list(request.form.get("authors")) or meta.get("authors") or []
        info = {
            "title": title,
            "authors": authors,
            "language": (request.form.get("language") or meta.get("language") or "")[:10],
            "publisher": (request.form.get("publisher") or meta.get("publisher") or "")[:255],
            "isbn13": meta.get("isbn13") or "",
            "description": meta.get("description") or "",
        }
        try:
            page_count = int(request.form.get("pageCount") or 0)
        except ValueError:
            page_count = 0
        if page_count > 0:
            info["pageCount"] = page_count

        book = find_duplicate(user.id, info)
        attached = book is not None
        if book is None:
            book = Book(user_id=user.id, status="want", authors=[], categories=[], genres=[], source="manual")
            apply_bibliographic(book, info)
            apply_personal(book, {"status": "want"}, creating=True)
            db.session.add(book)
            db.session.flush()
            _record_changes(book, {})
        elif BookFile.query.filter_by(book_id=book.id, user_id=user.id).first():
            # That book already has another file: keep it, offer a new entry instead of replacing silently.
            have = BookFile.query.filter_by(book_id=book.id, user_id=user.id).first()
            return fail(f"«{book.title}» ya está en tu biblioteca con su archivo ({have.format.upper()}). "
                        "Quita ese archivo desde la ficha si prefieres usar este.", 409, bookId=book.id)
        try:
            row = _store(user, book, path, sha, size, fmt, name, cover)
        except svc.StorageError as exc:
            db.session.rollback()
            print(f"[book_files] storage refused the upload: {exc.status} {exc.message}")
            return fail(exc.message, exc.status)
        _commit_or_cleanup(user, row.storage_key)
        return ok({"book": _book_json(book), "duplicate": False, "attached": attached}, 201)
    finally:
        if os.path.exists(path):
            os.unlink(path)


@bp.post("/api/books/<int:book_id>/file")
def attach_file(book_id):
    user = current_user()
    book = _get_book(book_id)
    if not book:
        return fail("Libro no encontrado.", 404)
    try:
        path, sha, size, fmt, name = _read_upload()
    except svc.InvalidFile as exc:
        return fail(str(exc), 415 if "Solo se admiten" in str(exc) else 413 if "máximo" in str(exc) else 400)
    try:
        other = BookFile.query.filter_by(user_id=user.id, sha256=sha).first()
        if other and other.book_id != book.id:
            return fail("Ya subiste este archivo para otro libro.", 409, bookId=other.book_id)
        cover = None
        meta = svc.epub_metadata(path) if fmt == "epub" else {}
        cover = meta.get("cover") if meta else None
        cover_upload = request.files.get("cover")
        if cover_upload:
            cover = cover_upload.read(svc.MAX_COVER_BYTES + 1)
        try:
            row = _store(user, book, path, sha, size, fmt, name, cover)
        except svc.StorageError as exc:
            db.session.rollback()
            print(f"[book_files] storage refused the upload: {exc.status} {exc.message}")
            return fail(exc.message, exc.status)
        _commit_or_cleanup(user, row.storage_key)
        return ok({"book": _book_json(book)}, 201)
    finally:
        if os.path.exists(path):
            os.unlink(path)


def _safe_headers(resp, row):
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Content-Disposition"] = svc.content_disposition(row.original_name, svc.FORMATS[row.format][1])
    resp.headers["Cache-Control"] = "private, no-store"
    resp.headers["Content-Security-Policy"] = "sandbox; default-src 'none'"  # if opened directly it can run nothing
    return resp


@bp.get("/api/books/<int:book_id>/file")
def download_file(book_id):
    row = _get_file(book_id)
    if not row:
        return fail("Este libro no tiene archivo.", 404)
    mime = svc.FORMATS[row.format][0]
    storage = _storage()
    if storage.name == "local":
        if not storage.exists(row.storage_key):
            return fail("Este libro no tiene archivo.", 404)
        resp = send_file(storage.local_path(row.storage_key), mimetype=mime, conditional=True, as_attachment=False, max_age=0)
        return _safe_headers(resp, row)
    upstream = storage.open_stream(row.storage_key, request.headers.get("Range"))
    if upstream.status_code not in (200, 206):
        return fail("Este libro no tiene archivo.", 404)
    resp = Response(upstream.iter_content(256 * 1024), status=upstream.status_code, mimetype=mime)
    for h in ("Content-Length", "Content-Range", "Accept-Ranges"):
        if upstream.headers.get(h):
            resp.headers[h] = upstream.headers[h]
    return _safe_headers(resp, row)


@bp.get("/api/books/file-cover/<token>")
def file_cover(token):
    row = BookFile.query.filter_by(cover_token=token).first() if len(token) == 32 else None
    if not row or not row.cover_data or row.cover_mime not in svc.IMAGE_MIMES:
        return fail("Portada no encontrada.", 404)
    resp = Response(bytes(row.cover_data), mimetype=row.cover_mime)
    resp.headers["Cache-Control"] = "private, max-age=31536000, immutable"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@bp.delete("/api/books/<int:book_id>/file")
def delete_file(book_id):
    book = _get_book(book_id)
    row = _get_file(book_id) if book else None
    if not row:
        return fail("Este libro no tiene archivo.", 404)
    _storage().delete(row.storage_key)
    BookHighlight.query.filter_by(book_id=book_id, user_id=book.user_id).delete()
    db.session.delete(row)
    db.session.commit()
    return ok(_book_json(book))


# ─── reading position ────────────────────────────────────────────────────────


@bp.put("/api/books/<int:book_id>/position")
def save_position(book_id):
    book = _get_book(book_id)
    row = _get_file(book_id) if book else None
    if not row:
        return fail("Este libro no tiene archivo.", 404)
    data = request.get_json(silent=True) or {}
    locator = data.get("locator")
    if locator is None or len(json.dumps(locator)) > 2000:
        return fail("Posición no válida.")
    try:
        fraction = min(1.0, max(0.0, float(data.get("fraction", 0))))
    except (TypeError, ValueError):
        return fail("Posición no válida.")
    before = book_to_dict(book)
    row.position, row.fraction = locator, fraction
    if book.status == "want":
        apply_personal(book, {"status": "reading"})
    if book.status == "reading":
        page = data.get("page")
        if isinstance(page, int) and page > 0:
            book.current_page = min(page, book.page_count) if book.page_count else page
        elif book.page_count and fraction:
            book.current_page = max(1, round(fraction * book.page_count))
    _record_changes(book, before)
    db.session.commit()
    return ok({"book": _book_json(book), "offerFinished": fraction >= 0.98 and book.status != "read"})


# ─── highlights ──────────────────────────────────────────────────────────────

COLORS = {"amber", "rose", "sage", "blue"}


def _hl(h):
    return {"id": h.id, "bookId": h.book_id, "locator": h.locator, "quote": h.quote, "note": h.note or "", "color": h.color or "amber",
            "chapter": h.chapter or "", "page": h.page, "createdAt": iso(h.created_at), "updatedAt": iso(h.updated_at)}


@bp.get("/api/books/<int:book_id>/highlights")
def list_highlights(book_id):
    if not _get_book(book_id):
        return fail("Libro no encontrado.", 404)
    rows = BookHighlight.query.filter_by(book_id=book_id, user_id=current_user().id).order_by(BookHighlight.created_at).all()
    return ok([_hl(h) for h in rows])


@bp.post("/api/books/<int:book_id>/highlights")
def add_highlight(book_id):
    user = current_user()
    if not _get_book(book_id):
        return fail("Libro no encontrado.", 404)
    data = request.get_json(silent=True) or {}
    quote = (data.get("quote") or "").strip()[:4000]
    if not quote or data.get("locator") is None or len(json.dumps(data["locator"])) > 2000:
        return fail("Falta el pasaje o su posición.")
    page = data.get("page")
    h = BookHighlight(user_id=user.id, book_id=book_id, locator=data["locator"], quote=quote,
                      note=(data.get("note") or "").strip()[:5000] or None,
                      color=data.get("color") if data.get("color") in COLORS else "amber",
                      chapter=(data.get("chapter") or "")[:300] or None,
                      page=page if isinstance(page, int) and page > 0 else None)
    db.session.add(h)
    db.session.commit()
    return ok(_hl(h), 201)


@bp.patch("/api/books/<int:book_id>/highlights/<int:hid>")
def edit_highlight(book_id, hid):
    h = BookHighlight.query.filter_by(id=hid, book_id=book_id, user_id=current_user().id).first()
    if not h:
        return fail("Subrayado no encontrado.", 404)
    data = request.get_json(silent=True) or {}
    if "note" in data:
        h.note = (data.get("note") or "").strip()[:5000] or None
    if data.get("color") in COLORS:
        h.color = data["color"]
    db.session.commit()
    return ok(_hl(h))


@bp.delete("/api/books/<int:book_id>/highlights/<int:hid>")
def delete_highlight(book_id, hid):
    h = BookHighlight.query.filter_by(id=hid, book_id=book_id, user_id=current_user().id).first()
    if not h:
        return fail("Subrayado no encontrado.", 404)
    db.session.delete(h)
    db.session.commit()
    return ok({"id": hid})
