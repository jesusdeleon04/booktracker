"""Importing a document as the chapters of a book: first a preview (nothing is written), then the import.
Both receive the file; nothing of it is stored on the server besides the writings themselves."""
import json
from datetime import datetime

from flask import Blueprint, request

from models import StudioCategory, Writing, db
from services import epub_builder, studio_access, studio_book, studio_import
from services.studio_blocks import MAX_RICH, count_words, strip_media
from services.users import current_user

from .common import fail, ok
from .studio import _categories, _clean_name

bp = Blueprint("studio_import", __name__)


def _parsed():
    upload = request.files.get("file")
    if upload is None:
        raise studio_import.ImportProblem("Elige un documento .docx, .pdf o .epub.")
    data = upload.stream.read(studio_import.MAX_BYTES + 1)
    return studio_import.parse(upload.filename, data, request.form.get("mode"), request.form.get("lineMode"))


def _free_name(wanted, categories):
    taken = {c.name.lower() for c in categories}
    name, n = wanted, 1
    while name.lower() in taken:
        n += 1
        name = f"{wanted[:74]} ({n})"
    return name


@bp.post("/api/studio/import/preview")
def preview():
    user = current_user()
    try:
        doc = _parsed()
    except studio_import.ImportProblem as err:
        return fail(str(err), 422)
    chapters = []
    for i, ch in enumerate(doc["chapters"]):
        words = count_words(ch["content"])
        head = strip_media(ch["content"]).strip("\n")
        chapters.append({
            "index": i, "title": ch["title"], "words": words, "part": ch["part"],
            "excerpt": "\n".join(head.split("\n")[:6])[:400],
            "suggested": words > 0 and (ch["listed"] or words >= 60),  # covers and title pages start unticked
        })
    name = _free_name(_clean_name(doc["title"]) or "Libro importado", _categories(user))
    return ok({**{k: doc[k] for k in ("format", "mode", "modes", "lineMode", "notes")}, "name": name, "chapters": chapters})


@bp.post("/api/studio/import")
def run_import():
    user = current_user()
    book_id = request.form.get("bookId")
    category = None
    if book_id:
        category = studio_access.book_for(user, book_id)
        if not category:
            return fail("Libro no encontrado.", 404)
    try:
        doc = _parsed()
        include = request.form.get("include")
        include = {int(i) for i in json.loads(include)} if include else None
    except studio_import.ImportProblem as err:
        return fail(str(err), 422)
    except (TypeError, ValueError):
        return fail("La selección de capítulos no es válida.")
    chosen = [ch for i, ch in enumerate(doc["chapters"]) if include is None or i in include]
    if not chosen:
        return fail("Elige al menos un capítulo.")

    new_book = category is None
    if new_book:
        cats = _categories(user)
        name = _clean_name(request.form.get("name") or doc["title"])
        if not name:
            return fail("El libro necesita un nombre.")
        if any(c.name.lower() == name.lower() for c in cats):
            return fail("Ya existe un libro con ese nombre.", 409)
        category = StudioCategory(user_id=user.id, name=name, color="#C4B19A", position=max([c.position or 0 for c in cats] + [0]) + 1)
        db.session.add(category)
        db.session.flush()

    # in a book, chapters are read by position: the imported ones follow what is already there
    top = db.session.query(db.func.max(Writing.position)).filter(Writing.user_id == user.id, Writing.category_id == category.id).scalar()
    start = 0 if top is None else top + 1
    now = datetime.utcnow()
    writings = []
    for k, ch in enumerate(chosen):
        rich = ch["contentRich"]
        w = Writing(user_id=user.id, title=ch["title"], content=ch["content"], description="", category_id=category.id,
                    content_rich=rich if rich and len(rich) <= MAX_RICH else None, status="draft", position=start + k,
                    version=1, caret=0, created_at=now, updated_at=now, last_written_at=now,
                    word_count=count_words(ch["content"]), char_count=len(strip_media(ch["content"])))
        db.session.add(w)
        writings.append((w, ch["part"]))
    db.session.flush()

    if new_book and any(part for _, part in writings):
        tree, open_sections = [], []  # [(title, node)]
        for w, part in writings:
            level = 0
            while level < len(part) and level < len(open_sections) and open_sections[level][0] == part[level]:
                level += 1
            del open_sections[level:]
            for title in part[level:]:
                node = {"kind": "section", "title": title, "included": True, "children": []}
                (open_sections[-1][1]["children"] if open_sections else tree).append(node)
                open_sections.append((title, node))
            (open_sections[-1][1]["children"] if open_sections else tree).append({"kind": "writing", "writingId": w.id, "included": True})
        _, error = studio_book.save_structure(user, category, {"baseVersion": 0, "items": tree})
        if error:  # the chapters are still imported, in order, without their parts
            db.session.commit()
    db.session.commit()
    epub_builder.purge_cache(user.id, category.id)
    return ok({"bookId": category.id, "name": category.name, "created": len(writings),
               "words": sum(w.word_count for w, _ in writings)}, 201)
