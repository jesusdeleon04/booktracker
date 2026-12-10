"""Planes lectores: recorridos curados que se agregan completos a la biblioteca."""
from flask import Blueprint, request

from models import Book, Shelf, ShelfItem, db
from services import reading_plans
from services.serializers import shelf_to_dict
from services.users import current_profile, current_user

from .common import fail, load_taste, ok
from .library import DuplicateBook, _record_changes, create_book, find_duplicate

bp = Blueprint("plans", __name__)


def _lang():
    lang = request.args.get("lang")
    if lang in ("es", "en", "any"):
        return lang
    return (current_profile().preferences or {}).get("language") or "es"


def _owned(user_id, work, resolved=None):
    """The library book that is this work, if any (by the catalog's data first, then by title and author)."""
    if resolved:
        found = find_duplicate(user_id, resolved)
        if found:
            return found
    return find_duplicate(user_id, {"title": work["title"], "authors": [work["author"]]})


def _progress(user_id, plan):
    """How many of the plan's works the reader already has, and how many they finished."""
    have = read = 0
    for work in reading_plans.works_of(plan):
        book = _owned(user_id, work)
        if book:
            have += 1
            read += book.status == "read"
    return {"inLibrary": have, "read": read}


@bp.get("/api/plans")
def list_plans():
    user = current_user()
    out = []
    for item in reading_plans.ranked(load_taste()):
        item.update(_progress(user.id, reading_plans.PLAN_BY_KEY[item["key"]]))
        out.append(item)
    return ok({"plans": out})


@bp.get("/api/plans/<key>")
def get_plan(key):
    plan = reading_plans.PLAN_BY_KEY.get(key)
    if not plan:
        return fail("No encontramos este plan.", 404)
    user = current_user()
    works = reading_plans.works_of(plan)
    resolved = reading_plans.resolve_many(works, _lang())
    shelf = Shelf.query.filter_by(user_id=user.id, name=plan["title"]).first()
    items = []
    for work, info in zip(works, resolved):
        book = _owned(user.id, work, info)
        items.append({
            **work,
            "coverUrl": (info or {}).get("coverUrl") or "",
            "pageCount": (info or {}).get("pageCount"),
            "bookId": book.id if book else None,
            "status": book.status if book else None,
        })
    out = reading_plans.summary(plan)
    out.update(items=items, shelfId=shelf.id if shelf else None,
               inLibrary=sum(1 for i in items if i["bookId"]), read=sum(1 for i in items if i["status"] == "read"))
    return ok(out)


@bp.post("/api/plans/<key>/add")
def add_plan(key):
    """One list with the plan's name, and every work in it. Books already in the library are kept as they are."""
    plan = reading_plans.PLAN_BY_KEY.get(key)
    if not plan:
        return fail("No encontramos este plan.", 404)
    user = current_user()
    works = reading_plans.works_of(plan)
    resolved = reading_plans.resolve_many(works, _lang())

    shelf = Shelf.query.filter_by(user_id=user.id, name=plan["title"]).first()
    created_shelf = shelf is None
    if created_shelf:
        shelf = Shelf(user_id=user.id, name=plan["title"], description=plan["blurb"][:400], color=plan["color"],
                      emoji=plan["emoji"])
        db.session.add(shelf)
        db.session.flush()
    on_shelf = {i.book_id for i in ShelfItem.query.filter_by(shelf_id=shelf.id).all()}

    added = kept = 0
    for work, info in zip(works, resolved):
        # The plan's title is the clean one ("La náusea", not "Colección Premio Nobel… La nausea").
        info = {**info, "title": work["title"]} if info else {"title": work["title"], "authors": [work["author"]], "year": work["year"] if work["year"] > 0 else None}
        try:
            book = create_book(user, {"book": info, "status": "want"})
            _record_changes(book, {})
            added += 1
        except DuplicateBook as dup:
            book = dup.existing
            kept += 1
        except ValueError:
            continue
        if book.id not in on_shelf:
            db.session.add(ShelfItem(shelf_id=shelf.id, book_id=book.id))
            on_shelf.add(book.id)
    db.session.commit()
    return ok({"shelf": shelf_to_dict(shelf), "added": added, "kept": kept, "newShelf": created_shelf}, 201)
