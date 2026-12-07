"""A Writer's Studio book (a category, same id) read as a book: the sheet, the assembled book and its EPUB.

Everything is looked up by (book, signed-in user): somebody else's book is "not found" (404).
The EPUB is built on demand and kept in a cache folder until the book changes; the PDF is made by the
browser. Permission to download a friend's book (Etapa 3) will be decided in `file_epub`.
"""
import os

from flask import Blueprint, request, send_file

from models import StudioAudio, StudioCategory, StudioImage, db
from services import book_design, book_look, book_meta, epub_builder, social, studio_access, studio_book
from services.users import current_user

from .common import fail, ok

bp = Blueprint("studio_books", __name__)


def _category(user, category_id):
    return studio_access.book_for(user, category_id)


def _author(user):
    try:
        return social.display_name(user)
    except Exception:  # an account without a profile yet
        return ""


@bp.get("/api/studio/books/<int:category_id>")
def get_sheet(category_id):
    user = current_user()
    cat = _category(user, category_id)
    if not cat:
        return fail("Libro no encontrado.", 404)
    return ok(studio_book.sheet(user, cat, _author(user)))


@bp.put("/api/studio/books/<int:category_id>")
def put_sheet(category_id):
    user = current_user()
    cat = _category(user, category_id)
    if not cat:
        return fail("Libro no encontrado.", 404)
    data = request.get_json(silent=True) or {}
    try:
        row, error = studio_book.save(user, cat, data)
    except (TypeError, ValueError):
        return fail("La ficha del libro no es válida.")
    if error == "conflict":
        return fail("Este libro cambió en otra pestaña. Recarga para ver la última versión.", 409, sheet=studio_book.sheet(user, cat, _author(user)))
    if error == studio_book.NOT_FOUND:
        return fail("Escrito no encontrado.", 404)
    if error == "stale-structure":
        return fail("Este libro ya tiene estructura propia. Recarga la página para verla antes de guardar.", 409,
                    sheet=studio_book.sheet(user, cat, _author(user)))
    if error:
        return fail(error)
    epub_builder.purge_cache(user.id, category_id)  # the next download is built from the new sheet
    return ok(studio_book.sheet(user, cat, _author(user)))


@bp.put("/api/studio/books/<int:category_id>/structure")
@bp.put("/api/studio/categories/<int:category_id>/structure")
def put_structure(category_id):
    """Only the order and nesting of the book (the workshop's index). The rest of the sheet is untouched,
    so a tab with an older title cannot undo a newer one. On 409 the current sheet comes back, structure
    included, for the page to reconcile."""
    user = current_user()
    cat = _category(user, category_id)
    if not cat:
        return fail("Libro no encontrado.", 404)
    data = request.get_json(silent=True) or {}
    try:
        row, error = studio_book.save_structure(user, cat, data)
    except (TypeError, ValueError):
        db.session.rollback()
        return fail("La estructura del libro no es válida.")
    if error == "conflict":
        return fail("Este libro cambió en otro sitio.", 409, sheet=studio_book.sheet(user, cat, _author(user)))
    if error == studio_book.NOT_FOUND:
        return fail("Escrito no encontrado.", 404)
    if error:
        return fail(error, 422 if "niveles" in error else 400)
    epub_builder.purge_cache(user.id, category_id)
    return ok(studio_book.sheet(user, cat, _author(user)))


@bp.patch("/api/studio/books/<int:category_id>/design")
@bp.patch("/api/studio/categories/<int:category_id>/design")
def patch_design(category_id):
    """Page size, margins, fonts, back cover… Partial: only the keys sent change."""
    user = current_user()
    cat = _category(user, category_id)
    if not cat:
        return fail("Libro no encontrado.", 404)
    try:
        design = book_design.apply(user, cat, request.get_json(silent=True) or {})
    except book_design.DesignError as err:
        db.session.rollback()
        return fail(str(err))
    epub_builder.purge_cache(user.id, category_id)
    return ok({"design": design})


@bp.patch("/api/studio/books/<int:category_id>/meta")
@bp.patch("/api/studio/categories/<int:category_id>/meta")
def patch_meta(category_id):
    """Description, tags and collaborators. Partial: only the keys sent change."""
    user = current_user()
    cat = _category(user, category_id)
    if not cat:
        return fail("Libro no encontrado.", 404)
    try:
        meta = book_meta.apply(user, cat, request.get_json(silent=True) or {})
    except book_meta.MetaError as err:
        db.session.rollback()
        return fail(str(err))
    epub_builder.purge_cache(user.id, category_id)
    return ok({"meta": meta})


@bp.get("/api/studio/books/<int:category_id>/library")
@bp.get("/api/studio/categories/<int:category_id>/library")
def get_library(category_id):
    """Your writings that could come into this book as guests (by reference, never copied)."""
    user = current_user()
    cat = _category(user, category_id)
    if not cat:
        return fail("Libro no encontrado.", 404)
    source = request.args.get("from")
    if source not in (None, "", "loose") and not studio_access.book_for(user, source):
        return fail("Libro no encontrado.", 404)
    return ok({"writings": studio_book.library(user, cat, request.args.get("q", ""), source)})


@bp.get("/api/studio/books/<int:category_id>/read")
def read_book(category_id):
    user = current_user()
    cat = _category(user, category_id)
    if not cat:
        return fail("Libro no encontrado.", 404)
    return ok(studio_book.assemble(user, cat, _author(user)))


def _media_ids(user, book):
    ids = []
    cover = book["front"].get("cover")
    tokens = {"image": set(), "audio": set()}
    if cover and cover.get("token"):
        tokens["image"].add(cover["token"])
    for ch in book["chapters"]:
        for b in ch["blocks"]:
            if b["type"] in tokens:
                tokens[b["type"]].add(b["token"])
    for img in StudioImage.query.filter(StudioImage.user_id == user.id, StudioImage.token.in_(tokens["image"] or [""])).all():
        ids.append(f"i:{img.token}:{img.size_bytes}")
    for au in StudioAudio.query.filter(StudioAudio.user_id == user.id, StudioAudio.token.in_(tokens["audio"] or [""])).all():
        ids.append(f"a:{au.token}:{au.sha256}")
    return ids


def _loader(user):
    from .studio import _image_bytes
    from .studio_audio import _read_bytes, _storage

    storage = {}

    def load(kind, token):
        if kind == "image":
            img = StudioImage.query.filter_by(user_id=user.id, token=token).first()
            blob = _image_bytes(img) if img else None
            return (blob, img.mime) if blob else None
        row = StudioAudio.query.filter_by(user_id=user.id, token=token).first()
        if not row:
            return None
        storage.setdefault("s", _storage())
        blob = _read_bytes(storage["s"], row)
        return (blob, row.ext) if blob else None

    return load


@bp.get("/api/studio/books/<int:category_id>/file.epub")
def file_epub(category_id):
    user = current_user()
    cat = _category(user, category_id)
    if not cat:
        return fail("Libro no encontrado.", 404)
    book = studio_book.assemble(user, cat, _author(user))
    if not book["chapters"]:
        return fail("Este libro todavía no tiene capítulos: incluye al menos un escrito.", 422)
    key = epub_builder.cache_key(book, _media_ids(user, book))
    path = epub_builder.cache_path(user.id, category_id, key)
    if not os.path.exists(path):
        try:
            epub_builder.build_epub(book, _loader(user), path)
        except epub_builder.BookTooBig as err:
            return fail(str(err), 413)
        except Exception:  # a storage hiccup while reading media: no half-made file stays
            return fail("No se pudo preparar el EPUB. Inténtalo de nuevo en un momento.", 502)
        epub_builder.purge_cache(user.id, category_id, keep=key)
    name = "".join(ch for ch in (book["title"] or "libro") if ch not in '/:*?"<>|' + chr(92)).strip()[:80] or "libro"
    resp = send_file(path, mimetype="application/epub+zip", as_attachment=True, download_name=f"{name}.epub", max_age=0)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Cache-Control"] = "private, no-store"
    return resp


@bp.get("/api/studio/books/<int:category_id>/look")
@bp.get("/api/studio/categories/<int:category_id>/look")
def get_look(category_id):
    user = current_user()
    cat = _category(user, category_id)
    if not cat:
        return fail("Libro no encontrado.", 404)
    return ok(book_look.get(user, cat))


@bp.patch("/api/studio/books/<int:category_id>/look")
@bp.patch("/api/studio/categories/<int:category_id>/look")
def patch_look(category_id):
    """Colour, cover image and settings of the spine. Partial: only the keys sent change; the sheet's
    text, chapters and every other key of `extra` are left as they are."""
    user = current_user()
    cat = _category(user, category_id)
    if not cat:
        return fail("Libro no encontrado.", 404)
    try:
        result, cover_changed = book_look.apply(user, cat, request.get_json(silent=True) or {})
    except book_look.LookError as err:
        db.session.rollback()
        return fail(str(err))
    if cover_changed:
        epub_builder.purge_cache(user.id, category_id)  # the next download carries the new cover
    return ok(result)
