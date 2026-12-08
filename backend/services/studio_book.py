"""A book of the Writer's Studio (a `StudioCategory`, same id): the sheet (defaults + what the author saved),
its structure and the assembled content. Pure data in, plain dicts out; the routes decide who may ask.

Where the chapters come from
  * Legacy books keep a flat JSON list on the sheet (`studio_books.chapters`) and the writings whose
    `category_id` is the book's id. Nothing is migrated at startup.
  * The first time a structure (`items`) is saved, the book moves to `book_items`: a tree of at most three
    levels (part → chapter → scene) whose leaves are writings (own or guests, by reference), plus sections
    and editorial pieces. The flat JSON is kept in step so an older reader or a rollback still works.
  * Own writings without a row of their own follow at the end, included, as they always did.

Readers ignore what they do not know: unknown item kinds, unknown keys in `extra`.
"""
import json
from datetime import datetime

from sqlalchemy import func
from sqlalchemy.orm import load_only

from models import BookItem, StudioBook, StudioCategory, StudioImage, Writing, db
from services import book_design, book_look, book_meta, epub_css
from services.rich_blocks import formatted_blocks
from services.studio_blocks import strip_media

MAX_TITLE = 200
MAX_FRONT = 4000  # dedication, epigraph; the preface may be longer
MAX_PREFACE = 20000
MAX_DEPTH = 3  # part → chapter → scene. Limited here, never in the database.
MAX_ITEMS = 2000
MAX_BODY = 40000
MAX_EXTRA = 20000
ITEM_KINDS = ("writing", "section", "matter")
MATTER_KINDS = ("dedication", "epigraph", "preface", "acknowledgements", "about", "afterword", "custom", "credits", "other")
ZONES = ("front", "body", "back")
STATES = ("idea", "escribiendo", "revisando", "terminado")
NOT_FOUND = "not-found"  # a structure that names a writing this person does not have → 404
EXCERPT_READ = 600  # characters read from the database per writing for its card: never the whole text
EXCERPT_LEN = 140
_LIGHT = (Writing.id, Writing.user_id, Writing.category_id, Writing.title, Writing.word_count, Writing.status, Writing.position, Writing.tags)


# ── reading the structure ─────────────────────────────────────────────────


def _chapters_saved(row):
    try:
        data = json.loads(row.chapters or "[]") if row else []
    except ValueError:
        data = []
    return [c for c in data if isinstance(c, dict) and isinstance(c.get("writingId"), int)]


def _json_dict(text):
    try:
        value = json.loads(text) if text else {}
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def item_rows(user_id, book_id):
    return BookItem.query.filter_by(user_id=user_id, book_id=book_id).order_by(BookItem.position, BookItem.id).all()


def has_structure(user_id, book_id):
    return db.session.query(BookItem.id).filter_by(user_id=user_id, book_id=book_id).first() is not None


def _children_map(rows):
    kids = {}
    for r in rows:
        kids.setdefault(r.parent_id, []).append(r)
    return kids


def _walk(kids, parent=None, depth=1, seen=None):
    """Depth-first (row, depth) in reading order. Cycles and absurd depths are cut, never followed."""
    seen = seen if seen is not None else set()
    for r in kids.get(parent, []):
        if r.id in seen or depth > MAX_DEPTH:
            continue
        seen.add(r.id)
        yield r, depth
        yield from _walk(kids, r.id, depth + 1, seen)


def entries(user_id, category_id, row=None, light=False, rows=None):
    """[{writing, included, guest, item}] in reading order: the leaves of the book's chapters.
    `light` leaves the text in the database (the sheet needs titles and counts, not 100 chapters of prose)."""
    q = Writing.query.options(load_only(*_LIGHT)) if light else Writing.query
    own = q.filter_by(user_id=user_id, category_id=category_id).order_by(Writing.position, Writing.id).all()
    out, seen = [], set()
    rows = item_rows(user_id, category_id) if rows is None else rows
    if rows:
        kids = _children_map(rows)
        by_id = {w.id: w for w in q.filter(
            Writing.user_id == user_id, Writing.id.in_([r.writing_id for r in rows if r.writing_id])).all()}
        hidden = set()  # a section left out takes its whole subtree with it
        for r, _depth in _walk(kids):
            if r.parent_id in hidden or not r.included:
                hidden.add(r.id)
            if r.kind != "writing":
                continue
            w = by_id.get(r.writing_id)
            if w is None or w.id in seen:
                continue
            seen.add(w.id)
            out.append({"writing": w, "included": r.id not in hidden, "guest": w.category_id != category_id, "item": r})
        for w in own:
            if w.id not in seen:
                out.append({"writing": w, "included": True, "guest": False, "item": None})
        return out
    by_id = {w.id: w for w in own}
    for c in _chapters_saved(row):
        w = by_id.get(c["writingId"])
        if w and w.id not in seen:
            out.append({"writing": w, "included": bool(c.get("included", True)), "guest": False, "item": None})
            seen.add(w.id)
    for w in own:
        if w.id not in seen:
            out.append({"writing": w, "included": True, "guest": False, "item": None})
    return out


def chapter_list(user_id, category_id, row=None):
    """[(Writing, included)] in the author's order (guests included)."""
    return [(e["writing"], e["included"]) for e in entries(user_id, category_id, row)]


def _tags(w):
    try:
        value = json.loads(w.tags) if w is not None and w.tags else []
    except ValueError:
        return []
    return [t for t in value if isinstance(t, str)] if isinstance(value, list) else []


def excerpts(user_id, ids):
    """{writing id: the first words of its text} reading only the first characters of each writing."""
    ids = [i for i in ids if i]
    if not ids:
        return {}
    rows = db.session.query(Writing.id, func.substr(Writing.content, 1, EXCERPT_READ)).filter(
        Writing.user_id == user_id, Writing.id.in_(ids)).all()
    out = {}
    for wid, head in rows:
        text = " ".join(strip_media(head or "").split())
        out[wid] = text if len(text) <= EXCERPT_LEN else text[:EXCERPT_LEN].rsplit(" ", 1)[0] + "…"
    return out


def _tree(user_id, category_id, row, rows=None, heads=None):
    """The structure as nested dicts for the editor. `None` while the book is still on its legacy flat list.
    Every node carries its `extra` as it is stored, so a page that saves it back keeps keys it does not know."""
    rows = item_rows(user_id, category_id) if rows is None else rows
    if not rows:
        return None
    kids = _children_map(rows)
    ids = {r.writing_id for r in rows if r.writing_id}
    writings = {w.id: w for w in Writing.query.options(load_only(*_LIGHT)).filter(
        Writing.user_id == user_id, Writing.id.in_(ids or [0])).all()}
    heads = heads if heads is not None else {}
    homes = {c.id: c.name for c in StudioCategory.query.filter(
        StudioCategory.user_id == user_id, StudioCategory.id.in_({w.category_id for w in writings.values() if w.category_id} or {0})).all()}
    seen = set()

    def node(r, depth):
        seen.add(r.id)
        d = {"id": r.id, "kind": r.kind, "included": bool(r.included), "title": r.title or "", "children": []}
        extra = _json_dict(r.extra)
        if extra:
            d["extra"] = extra
        if r.kind == "writing":
            w = writings.get(r.writing_id)
            d.update({"writingId": r.writing_id, "title": (w.title if w else "") or "", "words": (w.word_count if w else 0) or 0, "chars": (w.char_count if w else 0) or 0,
                      "guest": bool(w and w.category_id != category_id), "status": (w.status if w else None) or "draft",
                      "tags": _tags(w),
                      "excerpt": heads.get(r.writing_id, "")})
            if d["guest"]:
                d["home"] = homes.get(w.category_id, "") if w else ""  # the book it lives in ("" = loose)
        elif r.kind == "matter":
            d.update({"matterKind": r.matter_kind or "custom", "zone": r.zone or "front", "body": r.body or ""})
        if depth < MAX_DEPTH:
            d["children"] = [node(c, depth + 1) for c in kids.get(r.id, []) if c.id not in seen and not (c.kind == "writing" and c.writing_id not in writings)]
        return d

    gone = lambda r: r.kind == "writing" and r.writing_id not in writings  # in the trash
    return [node(r, 1) for r in kids.get(None, []) if not gone(r)]


def sheet(user, category, author_default=""):
    """The book's sheet for the workshop: what the author saved, the structure (`items`, or `None` on the
    legacy list), the flat `chapters` and `unplaced`: own writings with no place in the structure yet
    (they are read at the end of the book until they get one). Writings come with a short `excerpt`."""
    row = StudioBook.query.filter_by(user_id=user.id, category_id=category.id).first()
    cover = db.session.get(StudioImage, row.cover_image_id) if row and row.cover_image_id else None
    rows = item_rows(user.id, category.id)
    ents = entries(user.id, category.id, row, light=True, rows=rows)
    heads = excerpts(user.id, [e["writing"].id for e in ents])
    return {
        "categoryId": category.id,
        "bookId": category.id,
        "title": (row.title if row and row.title else category.name),
        "subtitle": row.subtitle if row else "",
        "author": (row.author if row and row.author else author_default),
        "dedication": row.dedication if row else "",
        "epigraph": row.epigraph if row else "",
        "preface": row.preface if row else "",
        "cover": {"id": cover.id, "token": cover.token, "url": f"/api/studio/media/{cover.token}"} if cover else None,
        "edition": epub_css.get_edition(row.edition if row else None)["id"],
        "kind": (row.kind if row else None) or "",
        "state": (row.state if row else None) or "",
        "extra": _json_dict(row.extra) if row else {},
        "workId": row.work_id if row else None,
        "version": row.version if row else 0,
        "saved": row is not None,
        "structure": "items" if rows else "legacy",
        "items": _tree(user.id, category.id, row, rows=rows, heads=heads),
        "chapters": [
            {"writingId": e["writing"].id, "title": e["writing"].title or "", "words": e["writing"].word_count or 0, "chars": e["writing"].char_count or 0,
             "included": e["included"], "guest": e["guest"], "status": e["writing"].status or "draft", "tags": _tags(e["writing"]),
             "excerpt": heads.get(e["writing"].id, "")}
            for e in ents
        ],
        "unplaced": [
            {"writingId": e["writing"].id, "title": e["writing"].title or "", "words": e["writing"].word_count or 0, "chars": e["writing"].char_count or 0,
             "status": e["writing"].status or "draft", "excerpt": heads.get(e["writing"].id, "")}
            for e in ents if rows and e["item"] is None and not e["guest"]
        ],
    }


def _roman(n):
    out = ""
    for value, sym in ((1000, "M"), (900, "CM"), (500, "D"), (400, "CD"), (100, "C"), (90, "XC"), (50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")):
        while n >= value:
            out += sym
            n -= value
    return out


def parts_before(user_id, category_id, rows=None):
    """{item id of a writing: (depth, [sections that open right before it])}. A section is announced once,
    before the first chapter of it that is read; level-1 sections are the numbered «Parte»."""
    rows = item_rows(user_id, category_id) if rows is None else rows
    if not rows:
        return {}
    kids = _children_map(rows)
    out, announced, hidden, path = {}, set(), set(), {}
    parts = 0
    for r, depth in _walk(kids):
        if r.parent_id in hidden or not r.included:
            hidden.add(r.id)
        path[r.id] = path.get(r.parent_id, []) + ([r] if r.kind == "section" else [])
        if r.kind != "writing" or r.id in hidden:
            continue
        opening = []
        for d, sec in enumerate(path[r.id], start=1):
            if sec.id in announced:
                continue
            announced.add(sec.id)
            number = ""
            if d == 1:
                parts += 1
                number = _roman(parts)
            opening.append({"id": f"s{sec.id}", "title": sec.title or "", "number": number, "depth": d})
        out[r.id] = (depth, opening)
    return out


MONTHS = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")


def long_date(value):
    return f"{value.day} de {MONTHS[value.month - 1]} de {value.year}"


def assemble(user, category, author_default=""):
    """The book as the reader draws it: front matter + chapters with their blocks."""
    row = StudioBook.query.filter_by(user_id=user.id, category_id=category.id).first()
    s = sheet(user, category, author_default)
    chapters = []
    openings = parts_before(user.id, category.id)
    kind = ((row.kind if row else None) or "").strip().lower()
    for e in entries(user.id, category.id, row):
        if not e["included"]:
            continue
        w = e["writing"]
        blocks = []
        for b in formatted_blocks(w.content or "", w.content_rich):
            if b["type"] == "image":
                blocks.append({"type": "image", "token": b["token"], "src": f"/api/studio/media/{b['token']}", "caption": b["caption"], "alt": b["caption"]})
            elif b["type"] == "audio":
                blocks.append({"type": "audio", "token": b["token"], "src": f"/api/studio/audio/{b['token']}", "title": b["title"]})
            else:
                blocks.append(b)
        chapter = {"id": f"w{w.id}", "kind": "chapter", "writingId": w.id, "title": w.title or "Sin título", "blocks": blocks}
        depth, parts = openings.get(e["item"].id, (1, [])) if e["item"] is not None else (1, [])
        if parts:
            chapter["parts"] = parts
        if depth > 1:
            chapter["depth"] = depth
        if kind == "diario" and w.created_at:
            chapter["date"] = long_date(w.created_at)
        chapters.append(chapter)
    front_items, back_items = [], []
    for r in item_rows(user.id, category.id):
        if r.kind == "matter" and r.included and (r.body or "").strip():
            piece = {"id": f"m{r.id}", "kind": r.matter_kind or "custom", "title": r.title or "", "text": r.body}
            (back_items if r.zone == "back" else front_items).append(piece)
    meta = book_meta.read(row)
    if meta.get("printSources") and meta.get("sources"):
        back_items.append({"id": "fuentes", "kind": "custom", "title": "Fuentes", "text": "\n\n".join(meta["sources"])})
    return {
        "title": s["title"],
        "subtitle": s["subtitle"],
        "author": s["author"],
        "edition": s["edition"],
        "design": book_design.read(row),
        "meta": meta,
        "front": {"cover": s["cover"], "dedication": s["dedication"], "epigraph": s["epigraph"], "preface": s["preface"], "items": front_items},
        "back": {"items": back_items},
        "chapters": chapters,
    }


# ── saving ────────────────────────────────────────────────────────────────


def _clip(value, limit):
    return str(value or "").replace("\r\n", "\n").strip()[:limit]


def _int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def normalise_tree(nodes, valid_writing_ids):
    """Check a nested structure. Returns (clean nodes, error). Depth and sizes are limited here."""
    count = 0
    seen_writings = set()

    def walk(items, depth):
        nonlocal count
        out = []
        if not isinstance(items, list):
            return None, "La estructura del libro no es válida."
        for n in items:
            if not isinstance(n, dict):
                return None, "La estructura del libro no es válida."
            count += 1
            if count > MAX_ITEMS:
                return None, "El libro tiene demasiados elementos."
            kind = n.get("kind")
            if kind not in ITEM_KINDS:
                return None, "Hay un elemento de un tipo desconocido."
            clean = {"id": _int(n.get("id")), "kind": kind, "included": n.get("included") is not False,
                     "title": _clip(n.get("title"), 300), "children": []}
            kids = n.get("children") or []
            if kind == "writing":
                wid = _int(n.get("writingId"))
                if wid is None or wid not in valid_writing_ids:
                    return None, NOT_FOUND  # somebody else's or none at all: the same answer
                if kids:
                    return None, "Un escrito no puede contener otros elementos."
                if wid in seen_writings:
                    continue  # a writing shows once per book; the first place wins
                seen_writings.add(wid)
                clean["writingId"] = wid
                clean["title"] = ""
            elif kind == "section":
                if depth >= MAX_DEPTH:
                    return None, f"Un libro admite como máximo {MAX_DEPTH} niveles (parte, capítulo, escena)."
                children, err = walk(kids, depth + 1)
                if err:
                    return None, err
                clean["children"] = children
            else:  # matter
                if depth != 1:
                    return None, "Los elementos editoriales van en el primer nivel."
                if kids:
                    return None, "Un elemento editorial no puede contener otros elementos."
                clean["matterKind"] = n.get("matterKind") if n.get("matterKind") in MATTER_KINDS else "custom"
                clean["zone"] = n.get("zone") if n.get("zone") in ("front", "back") else "front"
                clean["body"] = _clip(n.get("body"), MAX_BODY)
            extra = n.get("extra")
            clean["extra"] = json.dumps(extra, ensure_ascii=False)[:MAX_EXTRA] if isinstance(extra, dict) and extra else None
            out.append(clean)
        return out, None

    return walk(nodes, 1)


def write_tree(user_id, book_id, nodes):
    """Replace the book's items with `nodes` (already normalised), keeping the id of every item that
    comes back with one: the atlas anchors to those ids."""
    existing = {r.id: r for r in item_rows(user_id, book_id)}
    used = set()
    now = datetime.utcnow()
    placed = []  # (row, parent node row or None)

    def place(items, parent):
        for pos, n in enumerate(items):
            row = existing.get(n["id"]) if n["id"] in existing and n["id"] not in used else None
            if row is None:
                row = BookItem(user_id=user_id, book_id=book_id, created_at=now)
                db.session.add(row)
            else:
                used.add(row.id)
            row.kind = n["kind"]
            row.included = n["included"]
            row.title = n["title"]
            row.writing_id = n.get("writingId")
            row.matter_kind = n.get("matterKind")
            row.zone = n.get("zone") or ("body" if n["kind"] != "matter" else "front")
            row.body = n.get("body") or ""
            row.position = pos
            row.extra = n.get("extra")
            row.updated_at = now
            placed.append((row, parent))
            place(n["children"], row)

    place(nodes, None)
    db.session.flush()
    for row, parent in placed:
        row.parent_id = parent.id if parent is not None else None
    db.session.flush()
    for rid, row in existing.items():
        if rid not in used and row.kind in ITEM_KINDS:  # rows of a kind this code does not know stay as they are
            db.session.delete(row)
    db.session.flush()


def _flat_chapters(nodes):
    """The legacy `[{writingId, included}]` view of a structure, in reading order."""
    out = []

    def walk(items, ok):
        for n in items:
            inc = ok and n["included"]
            if n["kind"] == "writing":
                out.append({"writingId": n["writingId"], "included": inc})
            elif n["kind"] == "section":
                walk(n["children"], inc)

    walk(nodes, True)
    return out


def save(user, category, data):
    """Validate and store the sheet (and the structure, when `items` comes). Returns (row, error or None)."""
    from routes.studio import _valid_image  # same ownership rule as the writings' covers

    row = StudioBook.query.filter_by(user_id=user.id, category_id=category.id).first()
    current = row.version if row else 0
    if data.get("baseVersion") is not None and int(data["baseVersion"]) != current:
        return None, "conflict"
    if data.get("edition") and data["edition"] not in epub_css.EDITIONS:
        return None, "La edición elegida no existe."
    cover_id = None
    if data.get("coverImageId"):
        img = _valid_image(user, data["coverImageId"])
        if not img:
            return None, "La portada elegida no es una de tus imágenes."
        cover_id = img.id
    if "state" in data and data["state"] not in (None, "") and data["state"] not in STATES:
        return None, "El estado del libro no es válido."
    nodes, chapters = None, []
    if "items" in data and data["items"] is not None:
        from services.studio_access import own_writing_ids

        nodes, error = normalise_tree(data["items"], own_writing_ids(user))
        if error:
            return None, error
        chapters = _flat_chapters(nodes)
    else:
        if has_structure(user.id, category.id):
            return None, "stale-structure"  # an older page would flatten sections and editorial pieces
        valid = {w.id for w in Writing.query.filter_by(user_id=user.id, category_id=category.id).all()}
        seen = set()
        for c in data.get("chapters") or []:
            wid = c.get("writingId") if isinstance(c, dict) else None
            if not isinstance(wid, int) or wid not in valid:
                return None, "Algún capítulo no pertenece a este libro."
            if wid not in seen:
                seen.add(wid)
                chapters.append({"writingId": wid, "included": bool(c.get("included", True))})
    if row is None:
        row = StudioBook(user_id=user.id, category_id=category.id, version=0)
        db.session.add(row)
    row.title = _clip(data.get("title"), MAX_TITLE)
    row.subtitle = _clip(data.get("subtitle"), MAX_TITLE)
    row.author = _clip(data.get("author"), 120)
    row.dedication = _clip(data.get("dedication"), MAX_FRONT)
    row.epigraph = _clip(data.get("epigraph"), MAX_FRONT)
    row.preface = _clip(data.get("preface"), MAX_PREFACE)
    row.cover_image_id = cover_id
    row.edition = data.get("edition") or "clasica"
    row.chapters = json.dumps(chapters)
    if "kind" in data:
        row.kind = _clip(data.get("kind"), 24) or None
    if "state" in data:
        row.state = data.get("state") or None
    if "extra" in data:
        extra = data.get("extra")
        row.extra = json.dumps(extra, ensure_ascii=False)[:MAX_EXTRA] if isinstance(extra, dict) and extra else None
    if "workId" in data:
        row.work_id = _int(data.get("workId"))
    row.version = current + 1
    row.updated_at = datetime.utcnow()
    if nodes is not None:
        write_tree(user.id, category.id, nodes)
    db.session.commit()
    return row, None


def save_structure(user, category, data):
    """Only the structure: order, nesting, inclusion, section titles and each item's `extra`. The rest of
    the sheet (title, front matter, cover…) is not read, so a page with an older sheet cannot undo it.
    Returns (row, error or None); "conflict" when `baseVersion` is not the stored version."""
    row = StudioBook.query.filter_by(user_id=user.id, category_id=category.id).first()
    current = row.version if row else 0
    if data.get("baseVersion") is None or int(data["baseVersion"]) != current:
        return None, "conflict"
    if not isinstance(data.get("items"), list):
        return None, "La estructura del libro no es válida."
    from services.studio_access import own_writing_ids

    nodes, error = normalise_tree(data["items"], own_writing_ids(user))
    if error:
        return None, error
    if row is None:
        row = StudioBook(user_id=user.id, category_id=category.id, version=0, title="", subtitle="", author="",
                         dedication="", epigraph="", preface="", edition="clasica")
        db.session.add(row)
    row.chapters = json.dumps(_flat_chapters(nodes))
    row.version = current + 1
    row.updated_at = datetime.utcnow()
    write_tree(user.id, category.id, nodes)
    db.session.commit()
    return row, None


def place_after(user, category, writing, after_item_id):
    """A chapter written from inside the book goes right after the one the person was on. Only when the book
    already has a structure and `after_item_id` is one of its items; otherwise the writing stays «sin
    colocar» (read at the end), never lost. Bumps the sheet's version like any structure change."""
    try:
        after_item_id = int(after_item_id)
    except (TypeError, ValueError):
        return False
    after = BookItem.query.filter_by(id=after_item_id, user_id=user.id, book_id=category.id).first()
    if after is None or BookItem.query.filter_by(user_id=user.id, book_id=category.id, writing_id=writing.id).first():
        return False
    siblings = BookItem.query.filter_by(user_id=user.id, book_id=category.id, parent_id=after.parent_id).filter(
        BookItem.position > after.position).all()
    for r in siblings:
        r.position += 1
    now = datetime.utcnow()
    db.session.add(BookItem(user_id=user.id, book_id=category.id, parent_id=after.parent_id, kind="writing", writing_id=writing.id,
                            zone="body", title="", body="", position=after.position + 1, included=True, created_at=now, updated_at=now))
    row = StudioBook.query.filter_by(user_id=user.id, category_id=category.id).first()
    if row is not None:
        row.version = (row.version or 0) + 1
        row.updated_at = now
    return True


def library(user, category, q="", source=None, limit=200):
    """Every writing of this person that could come into this book, lightest first: titles and counts,
    never the text. `source` narrows it to one book (id) or to the loose writings ("loose")."""
    rows = item_rows(user.id, category.id)
    here = {r.writing_id for r in rows if r.writing_id}
    if not rows:  # a legacy book holds its own writings
        here |= {w for (w,) in db.session.query(Writing.id).filter_by(user_id=user.id, category_id=category.id).all()}
    query = Writing.query.options(load_only(*_LIGHT, Writing.updated_at)).filter(Writing.user_id == user.id)
    if source == "loose":
        query = query.filter(Writing.category_id.is_(None))
    elif source not in (None, ""):
        try:
            query = query.filter(Writing.category_id == int(source))
        except (TypeError, ValueError):
            pass
    q = (q or "").strip()
    if q:
        query = query.filter(Writing.title.ilike(f"%{q[:80]}%"))
    writings = query.order_by(Writing.updated_at.desc(), Writing.id.desc()).limit(max(1, min(int(limit), 500))).all()
    names = {c.id: c.name for c in StudioCategory.query.filter_by(user_id=user.id).all()}
    return [{
        "writingId": w.id, "title": w.title or "", "words": w.word_count or 0, "status": w.status or "draft",
        "bookId": w.category_id, "bookName": names.get(w.category_id, ""), "inThisBook": w.id in here,
        "own": w.category_id == category.id,
    } for w in writings]


# ── the shelf, the impact of deleting, backups ────────────────────────────


def shelf(user, categories):
    """One light card per book for the Studio shelf: sheet basics and how far along it is."""
    rows = {b.category_id: b for b in StudioBook.query.filter_by(user_id=user.id).all()}
    writings = Writing.query.with_entities(Writing.category_id, Writing.word_count, Writing.status).filter_by(user_id=user.id).all()
    stats = {}
    for cid, words, status in writings:
        s = stats.setdefault(cid, {"count": 0, "words": 0, "draft": 0, "revised": 0, "final": 0})
        s["count"] += 1
        s["words"] += words or 0
        s[status if status in ("draft", "revised", "final") else "draft"] += 1
    images = {i.id: i for i in StudioImage.query.filter(
        StudioImage.id.in_([b.cover_image_id for b in rows.values() if b.cover_image_id] or [0])).all()}
    out = []
    for c in categories:
        b = rows.get(c.id)
        cover = images.get(b.cover_image_id) if b and b.cover_image_id else None
        out.append({
            "id": c.id, "name": c.name, "color": c.color or "#8C7964", "position": c.position,
            "title": (b.title if b and b.title else c.name), "subtitle": b.subtitle if b else "",
            "kind": (b.kind if b else None) or "", "state": (b.state if b else None) or "",
            "edition": epub_css.get_edition(b.edition if b else None)["id"],
            "cover": {"id": cover.id, "url": f"/api/studio/media/{cover.token}"} if cover else None,
            "look": book_look.read(b),
            **stats.get(c.id, {"count": 0, "words": 0, "draft": 0, "revised": 0, "final": 0}),
        })
    return out


def export_books(user):
    out = []
    for b in StudioBook.query.filter_by(user_id=user.id).order_by(StudioBook.id).all():
        out.append({
            "categoryId": b.category_id, "title": b.title, "subtitle": b.subtitle, "author": b.author,
            "dedication": b.dedication, "epigraph": b.epigraph, "preface": b.preface,
            "coverImageId": b.cover_image_id, "edition": b.edition, "chapters": _chapters_saved(b),
            "kind": b.kind, "state": b.state, "extra": _json_dict(b.extra), "workId": b.work_id,
            "items": _tree(user.id, b.category_id, b),
        })
    # a structure can exist for a book that has no sheet row of its own yet: keep it too
    return out


def _export_node(n):
    keep = ("kind", "included", "title", "writingId", "matterKind", "zone", "body")
    d = {k: n[k] for k in keep if k in n}
    d["children"] = [_export_node(c) for c in n.get("children", [])]
    return d


def import_books(user, entries_, cat_map, img_map, writing_map):
    for e in entries_ or []:
        cat_id = cat_map.get(e.get("categoryId"))
        if not cat_id or StudioBook.query.filter_by(user_id=user.id, category_id=cat_id).first():
            continue
        chapters = [
            {"writingId": writing_map[c["writingId"]], "included": bool(c.get("included", True))}
            for c in e.get("chapters") or [] if isinstance(c, dict) and c.get("writingId") in writing_map
        ]
        edition = e.get("edition") if e.get("edition") in epub_css.EDITIONS else "clasica"
        extra = e.get("extra") if isinstance(e.get("extra"), dict) and e.get("extra") else None
        db.session.add(StudioBook(
            user_id=user.id, category_id=cat_id, title=_clip(e.get("title"), MAX_TITLE), subtitle=_clip(e.get("subtitle"), MAX_TITLE),
            author=_clip(e.get("author"), 120), dedication=_clip(e.get("dedication"), MAX_FRONT), epigraph=_clip(e.get("epigraph"), MAX_FRONT),
            preface=_clip(e.get("preface"), MAX_PREFACE), cover_image_id=img_map.get(e.get("coverImageId")), edition=edition,
            kind=_clip(e.get("kind"), 24) or None, state=e.get("state") if e.get("state") in STATES else None,
            extra=json.dumps(extra, ensure_ascii=False)[:MAX_EXTRA] if extra else None, work_id=None,
            chapters=json.dumps(chapters), version=1,
        ))
        if isinstance(e.get("items"), list):
            def remap(items):
                out = []
                for n in items:
                    if not isinstance(n, dict):
                        continue
                    n = dict(n)
                    n.pop("id", None)
                    if n.get("kind") == "writing":
                        if n.get("writingId") not in writing_map:
                            continue
                        n["writingId"] = writing_map[n["writingId"]]
                    n["children"] = remap(n.get("children") or [])
                    out.append(n)
                return out

            nodes, error = normalise_tree(remap(e["items"]), set(writing_map.values()))
            if not error and nodes:
                db.session.flush()
                write_tree(user.id, cat_id, nodes)
