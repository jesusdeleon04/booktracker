"""Atlas narrativo · the API of one book's Atlas (Fase 2): cards, aliases, relations, timeline order, history.

Everything lives under /api/atlas/books/<book_id> and is looked up by (book, signed-in user): somebody
else's book or row, or one of another book, is "not found" (404). The logic is in services/atlas_store.py;
these routes only read the request and translate errors.
"""
from functools import wraps

from flask import Blueprint, request

from models import db
from services import atlas_store as store
from services import studio_access
from services.users import current_user

from .common import fail, ok

bp = Blueprint("atlas", __name__)
BASE = "/api/atlas/books/<int:book_id>"


def _book_route(fn):
    """Resolves the book (404 if it is not this person's) and turns AtlasError into a JSON error."""

    @wraps(fn)
    def wrapper(book_id, *args, **kwargs):
        user = current_user()
        book = studio_access.book_for(user, book_id)
        if not book:
            return fail("Libro no encontrado.", 404)
        try:
            return fn(user, book, *args, **kwargs)
        except store.AtlasError as exc:
            db.session.rollback()
            return fail(exc.message, exc.status, **exc.extra)
        except (TypeError, ValueError, AttributeError):
            db.session.rollback()
            return fail("La petición no es válida.")

    return wrapper


def _body():
    data = request.get_json(silent=True)
    if data is None:
        return {}
    if not isinstance(data, dict):
        raise store.AtlasError("La petición no es válida.")
    return data


@bp.get("/api/atlas/vocab")
def get_vocab():
    return ok(store.vocabulary())


@bp.get(BASE)
@_book_route
def get_summary(user, book):
    return ok(store.summary(user, book))


# ── entities ────────────────────────────────────────────────────────────────


@bp.get(BASE + "/entities")
@_book_route
def list_entities(user, book):
    return ok({"entities": store.list_entities(user, book, request.args)})


@bp.post(BASE + "/entities")
@_book_route
def create_entity(user, book):
    return ok(store.create_entity(user, book, _body()), 201)


@bp.post(BASE + "/inbox")
@_book_route
def post_inbox(user, book):
    return ok(store.inbox(user, book, _body()), 201)


@bp.get(BASE + "/entities/<int:entity_id>")
@_book_route
def get_entity(user, book, entity_id):
    return ok(store.get_entity(user, book, entity_id))


@bp.patch(BASE + "/entities/<int:entity_id>")
@_book_route
def patch_entity(user, book, entity_id):
    return ok(store.update_entity(user, book, entity_id, _body()))


@bp.delete(BASE + "/entities/<int:entity_id>")
@_book_route
def delete_entity(user, book, entity_id):
    return ok(store.remove(user, book, "entity", entity_id))


@bp.post(BASE + "/entities/<int:entity_id>/move")
@_book_route
def move_entity(user, book, entity_id):
    return ok(store.move_entity(user, book, entity_id, _body()))


@bp.post(BASE + "/entities/<int:entity_id>/aliases")
@_book_route
def add_alias(user, book, entity_id):
    return ok(store.add_alias(user, book, entity_id, _body()), 201)


@bp.delete(BASE + "/aliases/<int:alias_id>")
@_book_route
def delete_alias(user, book, alias_id):
    return ok(store.remove_alias(user, book, alias_id))


@bp.post(BASE + "/aliases/<int:alias_id>/split")
@_book_route
def split_alias(user, book, alias_id):
    return ok(store.split(user, book, alias_id), 201)


@bp.post(BASE + "/entities/merge")
@_book_route
def merge_entities(user, book):
    return ok(store.merge(user, book, _body()))


# ── relations ───────────────────────────────────────────────────────────────


@bp.get(BASE + "/relations")
@_book_route
def list_relations(user, book):
    return ok({"relations": store.list_relations(user, book, request.args)})


@bp.post(BASE + "/relations")
@_book_route
def create_relation(user, book):
    return ok(store.create_relation(user, book, _body()), 201)


@bp.patch(BASE + "/relations/<int:relation_id>")
@_book_route
def patch_relation(user, book, relation_id):
    return ok(store.update_relation(user, book, relation_id, _body()))


@bp.delete(BASE + "/relations/<int:relation_id>")
@_book_route
def delete_relation(user, book, relation_id):
    return ok(store.remove(user, book, "relation", relation_id))


# ── order ───────────────────────────────────────────────────────────────────


@bp.get(BASE + "/order")
@_book_route
def list_order(user, book):
    return ok({"order": store.list_order(user, book, request.args)})


@bp.post(BASE + "/order")
@_book_route
def create_order(user, book):
    return ok(store.create_order(user, book, _body()), 201)


@bp.patch(BASE + "/order/<int:order_id>")
@_book_route
def patch_order(user, book, order_id):
    return ok(store.update_order(user, book, order_id, _body()))


@bp.delete(BASE + "/order/<int:order_id>")
@_book_route
def delete_order(user, book, order_id):
    return ok(store.remove(user, book, "order", order_id))


# ── accept / dismiss / lock / unlock, the same for the three kinds of row ───

PATHS = {"entities": "entity", "relations": "relation", "order": "order"}


def _flag_route(collection, action):
    what = PATHS[collection]

    def handler(user, book, row_id):
        if action == "accept":
            return ok(store.accept(user, book, what, row_id))
        if action == "dismiss":
            return ok(store.remove(user, book, what, row_id, dismiss=True))
        return ok(store.lock(user, book, what, row_id, on=(action == "lock")))

    handler.__name__ = f"{action}_{what}"
    bp.post(f"{BASE}/{collection}/<int:row_id>/{action}")(_book_route(handler))


for _collection in PATHS:
    for _action in ("accept", "dismiss", "lock", "unlock"):
        _flag_route(_collection, _action)


# ── history ─────────────────────────────────────────────────────────────────


@bp.get(BASE + "/changes")
@_book_route
def list_changes(user, book):
    return ok({"changes": store.list_changes(user, book, request.args)})


@bp.post(BASE + "/changes/<int:change_id>/undo")
@_book_route
def undo(user, book, change_id):
    return ok(store.undo_change(user, book, change_id))
