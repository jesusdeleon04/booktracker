"""/api/pareja/sheets — the album of Eros: sheets and the pieces pasted on them. Both members, nobody else."""
from flask import abort, request

from models import db
from pareja_models import CoupleChapter
from pareja_sheets_models import FIX_STYLES, PAPERS, REF_KINDS, CouplePage, CouplePageItem
from services import pareja as P
from services import pareja_sheets as H

from .common import fail, ok
from .pareja import _chapter_id, _me, _now, bp
from .social import _int, _payload

MAX_PAGES = 120
MAX_ITEMS = 24  # per sheet
# what a person may set on a pasted piece: (column, minimum, maximum)
NUMBERS = {"x": ("x", 2, 98), "y": ("y", 2, 98), "rot": ("rot", -30, 30), "size": ("size", 16, 92)}


def _number(value, low, high):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        abort(400, description="Ese valor no es un número.")
    return round(min(high, max(low, float(value))), 2)


def _page(page_id, couple):
    page = db.session.get(CouplePage, page_id)
    if not page or page.couple_id != couple.id:
        abort(404, description="Esa hoja no existe.")
    return page


def _item(item_id, couple):
    item = db.session.get(CouplePageItem, item_id)
    if not item or item.couple_id != couple.id:
        abort(404, description="Esa pieza no está en el álbum.")
    return item


def _new_page(couple, user, paper="algodon", chapter_id=None):
    if CouplePage.query.filter_by(couple_id=couple.id).count() >= MAX_PAGES:
        abort(409, description="El álbum ya tiene todas sus hojas.")
    last = db.session.query(db.func.max(CouplePage.position)).filter_by(couple_id=couple.id).scalar()
    page = CouplePage(couple_id=couple.id, author_id=user.id, position=0 if last is None else last + 1,
                      paper=paper if paper in PAPERS else "algodon", chapter_id=chapter_id)
    db.session.add(page)
    db.session.flush()
    return page


@bp.get("/sheets")
def sheets():
    user = _me()
    couple = P.my_book(user)
    chapters = CoupleChapter.query.filter_by(couple_id=couple.id, withdrawn_at=None).order_by(CoupleChapter.position, CoupleChapter.id)
    out = {"available": H.ready(), "pages": [], "chapters": [{"id": c.id, "title": c.title} for c in chapters]}
    if out["available"]:
        out["pages"] = H.pages_of(couple, user.id)
    return ok(out)


@bp.post("/sheets")
def create_sheet():
    user = _me()
    couple = P.my_book(user, need_active=True)
    H.require_ready()
    data = _payload()
    page = _new_page(couple, user, data.get("paper"), _chapter_id(couple.id, data.get("chapterId")))
    db.session.commit()
    return ok({"id": page.id, "position": page.position, "paper": page.paper, "chapterId": page.chapter_id, "items": []}, 201)


@bp.patch("/sheets/<int:page_id>")
def edit_sheet(page_id):
    user = _me()
    couple = P.my_book(user, need_active=True)
    H.require_ready()
    page = _page(page_id, couple)
    data = _payload()
    if "paper" in data:
        if data["paper"] not in PAPERS:
            return fail("Ese papel no existe.")
        page.paper = data["paper"]
    if "chapterId" in data:
        page.chapter_id = _chapter_id(couple.id, data.get("chapterId"))
    db.session.commit()
    return ok({"id": page.id, "paper": page.paper, "chapterId": page.chapter_id})


@bp.delete("/sheets/<int:page_id>")
def delete_sheet(page_id):
    user = _me()
    couple = P.my_book(user, need_active=True)
    H.require_ready()
    page = _page(page_id, couple)
    if CouplePageItem.query.filter_by(page_id=page.id).count():
        return fail("La hoja tiene piezas pegadas: quítalas antes.", 409)
    db.session.delete(page)
    db.session.commit()
    return ok({"deleted": True})


@bp.post("/items")
def paste_item():
    """«Pegar al libro»: on the sheet asked for, or on a new one. The original is referenced, not copied."""
    user = _me()
    couple = P.my_book(user, need_active=True)
    H.require_ready()
    data = _payload()
    kind = data.get("refKind")
    if kind not in REF_KINDS:
        return fail("Eso no se puede pegar.")
    ref_id = None if kind == "note" else _int(data.get("refId"))
    note = (data.get("note") if isinstance(data.get("note"), str) else "").strip()[:4000]
    if kind == "note" and not note:
        return fail("El papelito está en blanco: escribe algo.")
    probe = CouplePageItem(ref_kind=kind, ref_id=ref_id)
    if kind != "note" and (ref_id is None or H.original(probe, couple.id, user.id) is None):
        abort(404, description="Lo que quieres pegar no existe o no es vuestro.")
    if data.get("pageId"):
        page = _page(_int(data.get("pageId")), couple)
    else:
        page = _new_page(couple, user, data.get("paper"), _chapter_id(couple.id, data.get("chapterId")))
    there = CouplePageItem.query.filter_by(page_id=page.id).all()
    if len(there) >= MAX_ITEMS:
        return fail("Esta hoja ya está llena: pégalo en otra.", 409)
    if kind != "note" and any(i.ref_kind == kind and i.ref_id == ref_id for i in there):
        return fail("Eso ya está pegado en esta hoja.", 409)
    # pieces land in a loose cascade so the new one never hides the others completely
    n = len(there)
    item = CouplePageItem(
        couple_id=couple.id, page_id=page.id, author_id=user.id, ref_kind=kind, ref_id=ref_id, note=note,
        caption=P.short(data.get("caption"), 200), x=(34, 66, 40, 62)[n % 4], y=(24, 40, 62, 76)[n % 4], rot=(-4, 3, -2, 5)[n % 4],
        z=max([i.z for i in there], default=0) + 1, fix_style=data.get("fixStyle") if data.get("fixStyle") in FIX_STYLES else "washi",
        origin="author" if kind == "note" else "synced",
        author_fields=[f for f, v in (("fixStyle", data.get("fixStyle")), ("caption", data.get("caption")), ("note", note)) if v],
    )
    db.session.add(item)
    db.session.commit()
    return ok(H.item_dict(item, couple.id, user.id), 201)


@bp.patch("/items/<int:item_id>")
def edit_item(item_id):
    """Only what the request names changes, and each of those is remembered as written by a person."""
    user = _me()
    couple = P.my_book(user, need_active=True)
    H.require_ready()
    item = _item(item_id, couple)
    data = _payload()
    if "locked" in data:
        item.locked = bool(data["locked"])
    touched = [k for k in data if k in NUMBERS or k in ("fixStyle", "caption", "note", "front", "pageId")]
    if touched and item.locked:
        return fail("Esta pieza está fijada: suéltala antes de cambiarla.", 409)
    for key, (column, low, high) in NUMBERS.items():
        if key in data:
            setattr(item, column, _number(data[key], low, high))
    if "fixStyle" in data:
        if data["fixStyle"] not in FIX_STYLES:
            return fail("Esa forma de fijar no existe.")
        item.fix_style = data["fixStyle"]
    if "caption" in data:
        item.caption = P.short(data.get("caption"), 200)
    if "note" in data:
        item.note = (data.get("note") if isinstance(data.get("note"), str) else "").strip()[:4000]
    if "pageId" in data:
        item.page_id = _page(_int(data.get("pageId")), couple).id
    if data.get("front"):
        top = db.session.query(db.func.max(CouplePageItem.z)).filter_by(page_id=item.page_id).scalar() or 0
        item.z = top + 1
    written = {("z" if k == "front" else k) for k in touched}
    item.author_fields = sorted(set(item.author_fields or []) | written)
    item.updated_at = _now()
    db.session.commit()
    return ok(H.item_dict(item, couple.id, user.id))


@bp.delete("/items/<int:item_id>")
def remove_item(item_id):
    """Peels a piece off the sheet; the original stays where it was. With the book closed, only your own."""
    user = _me()
    couple = P.my_book(user)
    H.require_ready()
    item = _item(item_id, couple)
    if couple.status != "active" and item.author_id != user.id:
        return fail("Con el libro cerrado solo puedes despegar lo que pegaste tú.", 409)
    if couple.status == "active":
        P.my_book(user, need_active=True)  # also refuses when one blocked the other
    if item.locked:
        return fail("Esta pieza está fijada: suéltala antes de quitarla.", 409)
    db.session.delete(item)
    db.session.commit()
    return ok({"deleted": True})
