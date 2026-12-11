"""Planes lectores: recorridos curados que se agregan completos a la biblioteca."""
import threading
import time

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


def _signals(taste):
    return bool(taste.signal_count or taste.onboarding_genres or taste.favorite_authors)


_mine = {}  # user id -> (time, signature, {key: plan}); a snapshot keeps a plan stable while it is open
_mine_lock = threading.Lock()
_MINE_TTL = 3 * 3600


def _personal(user, taste, fresh=False):
    """The reader's own plans. Kept for a while so that adding one adds what was shown."""
    sig = (taste.signal_count, tuple(taste.top_genres(3)), tuple(taste.top_themes(2)))
    now = time.time()
    with _mine_lock:
        hit = _mine.get(user.id)
        if hit and not fresh and now - hit[0] < _MINE_TTL and hit[1] == sig:
            return hit[2]
    plans = {p["key"]: p for p in reading_plans.generate(taste)} if _signals(taste) else {}
    if plans:  # an empty answer (sources down) is not kept
        with _mine_lock:
            _mine[user.id] = (now, sig, plans)
    return plans


@bp.get("/api/plans/personal")
def personal_plans():
    user = current_user()
    plans = _personal(user, load_taste(), fresh=request.args.get("fresh") == "1")
    return ok({"plans": [reading_plans.public_summary(p) | _progress_of(user.id, p) for p in plans.values()]})


def _progress_of(user_id, plan):
    owned = [_owned(user_id, w, w) for w in plan["works"]]
    return {"inLibrary": sum(1 for b in owned if b), "read": sum(1 for b in owned if b and b.status == "read")}


@bp.get("/api/plans")
def list_plans():
    user = current_user()
    taste = load_taste()
    items = reading_plans.ranked(taste)
    for item in items:
        item.update(_progress(user.id, reading_plans.PLAN_BY_KEY[item["key"]]))
    owned = {i["key"]: (i["inLibrary"], i["read"]) for i in items}
    items = reading_plans.personalize(items, taste, owned)
    if not _signals(taste):  # nobody to personalise for yet
        for i in items:
            i["matched"], i["reason"] = False, None
    return ok({"plans": items, "personal": _signals(taste)})


def _plan_works(key, user, taste):
    """(plan, works, catalog data per work) for a curated plan or one of the reader's own."""
    if key.startswith("para-ti."):
        plan = _personal(user, taste).get(key)
        if not plan:
            return None, [], []
        return plan, plan["works"], [dict(w) for w in plan["works"]]
    plan = reading_plans.PLAN_BY_KEY.get(key)
    if not plan:
        return None, [], []
    works = reading_plans.works_of(plan)
    return plan, works, reading_plans.resolve_many(works, _lang())


@bp.get("/api/plans/<key>")
def get_plan(key):
    user = current_user()
    taste = load_taste()
    plan, works, resolved = _plan_works(key, user, taste)
    if not plan:
        return fail("No encontramos este plan.", 404)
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
            "_info": info,
        })
    if plan.get("personal"):  # made for this reader: every book already carries its own reason
        first = next((i for i, it in enumerate(items) if not it["bookId"]), None)
        for idx, it in enumerate(items):
            it["reason"], it["startHere"] = None, idx == first
            it.pop("_info", None)
        out = reading_plans.public_summary(plan)
        out["reason"] = "Hecho a partir de tu perfil de lectura."
    else:
        personal = _signals(taste)
        start = reading_plans.start_here(items, taste) if personal else None
        liked = reading_plans._liked_author_names(plan, taste) if personal else []
        for idx, it in enumerate(items):
            it["reason"] = reading_plans.work_reason(it, taste, liked) if personal and not it["bookId"] else None
            it["startHere"] = idx == start
        for it in items:
            for k in ("_info", "_score", "_comps"):
                it.pop(k, None)
        score, reasons = reading_plans.fit(plan, taste) if personal else (0, [])
        out = reading_plans.summary(plan)
        out["reason"] = reasons[0] if reasons else None
        if plan.get("days"):  # a plan with a deadline: pages per day and which days each book takes
            out["schedule"] = reading_plans.schedule(items, plan["days"])
    out.update(items=items, shelfId=shelf.id if shelf else None,
               inLibrary=sum(1 for i in items if i["bookId"]), read=sum(1 for i in items if i["status"] == "read"))
    return ok(out)


@bp.post("/api/plans/<key>/add")
def add_plan(key):
    """One list with the plan's name, and every work in it. Books already in the library are kept as they are."""
    user = current_user()
    plan, works, resolved = _plan_works(key, user, load_taste())
    if not plan:
        return fail("No encontramos este plan.", 404)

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
