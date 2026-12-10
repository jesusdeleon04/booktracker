"""Atlas narrativo · the API of one book's Atlas (Fase 2): cards, aliases, relations, timeline order, history.

Everything lives under /api/atlas/books/<book_id> and is looked up by (book, signed-in user): somebody
else's book or row, or one of another book, is "not found" (404). The logic is in services/atlas_store.py;
these routes only read the request and translate errors.
"""
from functools import wraps

from flask import Blueprint, request

import config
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


def _disabled_reply():
    return fail(config.ANALYSIS_DISABLED_MESSAGE, 503, code="analysis_disabled")


def _needs(flag):
    """Gate for the heavy engine / Gemini routes: with the flag off (the published Render service) it answers at once
    with a controlled 503 {code: 'analysis_disabled'}, before touching the database or importing the engine."""

    def deco(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if not flag():
                return _disabled_reply()
            return fn(*args, **kwargs)

        return wrapper

    return deco


heavy_only = _needs(config.atlas_heavy_enabled)
gemini_only = _needs(config.atlas_gemini_enabled)


@bp.get("/api/atlas/capabilities")
def capabilities():
    """Which automatic features this server runs (the UI hides or explains the buttons of the ones that are off)."""
    return ok(config.atlas_capabilities())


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
    return ok(_with_scan(user, book, store.create_entity(user, book, _body())), 201)


@bp.post(BASE + "/inbox")
@_book_route
def post_inbox(user, book):
    return ok(_with_scan(user, book, store.inbox(user, book, _body())), 201)


def _with_scan(user, book, entity):
    """Bloques 3 y 4: a card just added or renamed is looked for at once in what is already written (services/atlas_scan.py)."""
    entity["scan"] = _scan(user, book, [entity["id"]]).get(entity["id"])
    return entity


def _scan(user, book, ids):
    from services import atlas_scan

    return atlas_scan.after_change(user.id, book.id, ids)


@bp.get(BASE + "/entities/<int:entity_id>/quotes")
@_book_route
def entity_quotes(user, book, entity_id):
    """The sentences where the text names a card (its automatic mentions), one per sentence, in reading order."""
    from atlas_models import AtlasMention
    from services.atlas import source

    store.entity_row(user, book, entity_id)
    order = {c["writing_id"]: (c["index"], c["title"]) for c in source.read_book(user.id, book.id, with_text=False)["chapters"]}
    rows = AtlasMention.query.filter_by(book_id=book.id, entity_id=entity_id).all()
    rows.sort(key=lambda m: (order.get(m.writing_id, (10 ** 9, ""))[0], m.start_pos))
    out, seen = [], set()
    for m in rows:
        if m.quote and m.quote not in seen and m.writing_id in order:
            seen.add(m.quote)
            out.append({"writingId": m.writing_id, "chapter": order[m.writing_id][0] + 1, "title": order[m.writing_id][1],
                        "start": m.start_pos, "end": m.end_pos, "quote": m.quote, "method": m.method})
        if len(out) >= 12:
            break
    return ok({"quotes": out, "total": len(rows)})


@bp.post(BASE + "/entities/<int:entity_id>/gemini")
@gemini_only
@_book_route
def entity_gemini(user, book, entity_id):
    """On demand and optional: Gemini's structured reading of a Símbolo or Personaje card, as an unconfirmed draft. Saves nothing."""
    from services import atlas_gemini

    body = _body()
    force = bool(body.get("force"))  # «Reanalizar»: ignore the local cache and read again
    chapters = body.get("chapters")
    if chapters is not None and not (isinstance(chapters, list) and all(isinstance(x, int) for x in chapters)):
        return fail("Los capítulos deben ser una lista de identificadores.")
    scope = body.get("scope", "citas")
    if scope not in ("citas", "capitulo"):
        return fail("El alcance debe ser «citas» o «capitulo».")
    kind = store.entity_row(user, book, entity_id).kind
    if kind == "personaje":
        return ok(atlas_gemini.analizar_personaje(user, book, entity_id, force=force, chapters=chapters, scope=scope))
    return ok(atlas_gemini.analizar_simbolo(user, book, entity_id, force=force, chapters=chapters))


@bp.post(BASE + "/entities/<int:entity_id>/scan")
@_book_route
def scan_entity(user, book, entity_id):
    from services import atlas_scan

    store.entity_row(user, book, entity_id)
    return ok(atlas_scan.scan_entity(user.id, book.id, entity_id))


@bp.get(BASE + "/entities/<int:entity_id>")
@_book_route
def get_entity(user, book, entity_id):
    return ok(store.get_entity(user, book, entity_id))


@bp.patch(BASE + "/entities/<int:entity_id>")
@_book_route
def patch_entity(user, book, entity_id):
    before = store.entity_row(user, book, entity_id).name
    out = store.update_entity(user, book, entity_id, _body())
    return ok(_with_scan(user, book, out) if out["name"] != before else out)  # a new name is looked for at once


@bp.delete(BASE + "/entities/<int:entity_id>")
@_book_route
def delete_entity(user, book, entity_id):
    from services import atlas_scan

    out = store.remove(user, book, "entity", entity_id)
    atlas_scan.withdraw(book.id, entity_id)  # its unacted link proposals go with it
    db.session.commit()
    return ok(out)


@bp.post(BASE + "/entities/<int:entity_id>/move")
@_book_route
def move_entity(user, book, entity_id):
    return ok(store.move_entity(user, book, entity_id, _body()))


@bp.post(BASE + "/entities/<int:entity_id>/aliases")
@_book_route
def add_alias(user, book, entity_id):
    out = store.add_alias(user, book, entity_id, _body())
    return ok({**out, "scan": _scan(user, book, [entity_id]).get(entity_id)}, 201)


@bp.delete(BASE + "/aliases/<int:alias_id>")
@_book_route
def delete_alias(user, book, alias_id):
    from atlas_models import AtlasAlias

    a = AtlasAlias.query.filter_by(book_id=book.id, id=alias_id).first()
    out = store.remove_alias(user, book, alias_id)
    if a is not None:
        _scan(user, book, [a.entity_id])
    return ok(out)


@bp.post(BASE + "/aliases/<int:alias_id>/split")
@_book_route
def split_alias(user, book, alias_id):
    from atlas_models import AtlasAlias

    a = AtlasAlias.query.filter_by(book_id=book.id, id=alias_id).first()
    owner = a.entity_id if a is not None else None
    out = store.split(user, book, alias_id)
    _scan(user, book, [x for x in (owner, (out.get("created") or {}).get("id")) if x])
    return ok(out, 201)


@bp.post(BASE + "/entities/merge")
@_book_route
def merge_entities(user, book):
    from services import atlas_scan

    body = _body()
    out = store.merge(user, book, body)
    for gone in store.pick(body, "merge_ids", "mergeIds") or []:
        atlas_scan.withdraw(book.id, gone)
    _scan(user, book, [out["id"]])
    return ok(out)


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


@bp.post(BASE + "/entities/<int:entity_id>/place")
@_book_route
def place_milestone(user, book, entity_id):
    from services import atlas_timeline

    return ok(atlas_timeline.place(user, book, entity_id, _body()))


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


# ── analysis (Fase 3) ───────────────────────────────────────────────────────


@bp.record_once
def _start_background(state):
    if not config.atlas_heavy_enabled():  # published service: no background thread, the engine is never imported
        return
    from services import atlas_runner

    atlas_runner.start_background(state.app)


@bp.post(BASE + "/analyze")
@heavy_only
@_book_route
def analyze(user, book):
    from services import atlas_runner

    run = atlas_runner.enqueue(user.id, book.id, "manual")
    run = atlas_runner.step(run)
    return ok(atlas_runner.run_dict(run), 202 if run.status in atlas_runner.ACTIVE else 200)


@bp.get("/api/atlas/runs/<int:run_id>")
@heavy_only
def get_run(run_id):
    """Polling the progress also moves the work on."""
    from atlas_models import AtlasRun
    from services import atlas_runner

    user = current_user()
    run = AtlasRun.query.filter_by(id=run_id, user_id=user.id).first()
    if not run:
        return fail("Análisis no encontrado.", 404)
    run = atlas_runner.step(run)
    return ok(atlas_runner.run_dict(run))


@bp.get(BASE + "/footprint")
@_book_route
def footprint(user, book):
    from services import atlas_runner

    return ok(atlas_runner.footprint(user.id, book.id))


@bp.get("/api/atlas/writings/<int:writing_id>/drawer")
def drawer(writing_id):
    """The cards one chapter names, for the writing machine's drawer. ?book= picks the book (default: its own)."""
    from services import atlas_runner

    user = current_user()
    w = studio_access.writing_for(user, writing_id)
    if not w:
        return fail("Escrito no encontrado.", 404)
    book_id = request.args.get("book") or w.category_id
    book = studio_access.book_for(user, book_id) if book_id else None
    if not book:
        return ok({"bookId": None, "writingId": w.id, "entities": [], "seeds": []})
    return ok(atlas_runner.drawer(user.id, book.id, w.id))


@bp.get(BASE + "/findings")
@_book_route
def list_findings(user, book):
    return ok({"findings": store.list_findings(user, book, request.args)})


def _finding_route(action):
    def handler(user, book, finding_id):
        return ok(store.finding_action(user, book, finding_id, action, _body()))

    handler.__name__ = f"finding_{action}"
    bp.post(f"{BASE}/findings/<int:finding_id>/{action}")(_book_route(handler))


for _action in ("accept", "postpone", "dismiss"):
    _finding_route(_action)


# ── graph and resonances (Fase 4) ───────────────────────────────────────────


@bp.get(BASE + "/graph")
@_book_route
def graph(user, book):
    from services import atlas_graph

    return ok(atlas_graph.graph_payload(user.id, book.id))


@bp.get(BASE + "/resonances")
@_book_route
def resonances(user, book):
    from services import atlas_graph

    kinds = [k for k in (request.args.get("kinds") or "").split(",") if k]
    return ok(atlas_graph.resonances_payload(user.id, book.id, request.args.get("color") or "categoria", kinds or None,
                                             request.args.get("origin") or None))


@bp.get(BASE + "/resonances/arc")
@_book_route
def resonance_arc(user, book):
    from services import atlas_graph

    try:
        entity, a, b = (int(request.args.get(k, "")) for k in ("entity", "from", "to"))
    except ValueError:
        return fail("Faltan la ficha y los dos capítulos del arco.")
    return ok(atlas_graph.arc_detail(user.id, book.id, entity, a, b))


@bp.post(BASE + "/resonances/arc/gemini")
@gemini_only
@_book_route
def resonance_arc_gemini(user, book):
    """On demand and optional: Gemini's structured reading of one arc, as an unconfirmed draft. Saves nothing."""
    from services import atlas_gemini

    body = _body()
    try:
        entity, a, b = (int(body.get(k)) for k in ("entity", "from", "to"))
    except (TypeError, ValueError):
        return fail("Faltan la ficha y los dos capítulos del arco.")
    return ok(atlas_gemini.analizar_resonancia(user, book, entity, a, b, force=bool(body.get("force"))))


# ── dual chronology (Fase 5) ────────────────────────────────────────────────


@bp.get(BASE + "/timeline")
@_book_route
def timeline(user, book):
    from services import atlas_timeline

    return ok(atlas_timeline.timeline_payload(user.id, book.id))


# ── quotes and the orphans tray (Fase 6) ────────────────────────────────────


def _evidence_routes(collection):
    what = PATHS[collection]

    def get_handler(user, book, row_id):
        from services import atlas_sync

        return ok({"evidence": atlas_sync.list_evidence(user, book, what, row_id)})

    def post_handler(user, book, row_id):
        from services import atlas_sync

        return ok(atlas_sync.add_evidence(user, book, what, row_id, _body()), 201)

    get_handler.__name__, post_handler.__name__ = f"list_evidence_{what}", f"add_evidence_{what}"
    bp.get(f"{BASE}/{collection}/<int:row_id>/evidence")(_book_route(get_handler))
    bp.post(f"{BASE}/{collection}/<int:row_id>/evidence")(_book_route(post_handler))


for _collection in PATHS:
    _evidence_routes(_collection)


@bp.get(BASE + "/orphans")
@_book_route
def list_orphans(user, book):
    from services import atlas_sync

    return ok({"orphans": atlas_sync.orphans(user, book)})


def _orphan_route(action):
    def handler(user, book, evidence_id):
        from services import atlas_sync

        return ok(atlas_sync.orphan_action(user, book, evidence_id, action, _body()))

    handler.__name__ = f"orphan_{action}"
    bp.post(f"{BASE}/orphans/<int:evidence_id>/{action}")(_book_route(handler))


for _action in ("keep", "reassign", "unlink"):
    _orphan_route(_action)


@bp.get(BASE + "/poetry")
@_book_route
def poetry(user, book):
    """The book's poems measured by rule (Bloque 1): verses, stanzas, dominant measure, form."""
    from services import atlas_graph

    return ok(atlas_graph.poetry_payload(user.id, book.id))


# ── Bloque A: coding from the writing machine, the cross table and the book's own menus ──


@bp.post(BASE + "/evidence/<int:evidence_id>/move")
@_book_route
def move_evidence(user, book, evidence_id):
    from services import atlas_coding

    return ok(atlas_coding.move_evidence(user, book, evidence_id, _body()))


@bp.get(BASE + "/writings/<int:writing_id>/quotes")
@_book_route
def writing_quotes(user, book, writing_id):
    from services import atlas_coding

    return ok({"quotes": atlas_coding.writing_quotes(user, book, writing_id)})


@bp.get(BASE + "/table")
@_book_route
def cross_table(user, book):
    from services import atlas_coding

    return ok(atlas_coding.cross_table(user, book))


@bp.get(BASE + "/table/cell")
@_book_route
def table_cell(user, book):
    from services import atlas_coding

    return ok(atlas_coding.cell_quotes(user, book, request.args.get("entity"), store._int(request.args.get("writing"), "el escrito", allow_none=False)))


@bp.get(BASE + "/config")
@_book_route
def get_config(user, book):
    from services import atlas_coding

    return ok(atlas_coding.get_config(user, book))


@bp.put(BASE + "/config")
@_book_route
def put_config(user, book):
    from services import atlas_coding

    return ok(atlas_coding.put_config(user, book, _body()))


@bp.post(BASE + "/relations/<int:relation_id>/tag")
@_book_route
def tag_relation(user, book, relation_id):
    from services import atlas_coding

    store._get(store.MODELS["relation"], user, book, relation_id, "relation")
    return ok(atlas_coding.tag_relation(user, book, relation_id, _body().get("key")))


# ── Bloque integral: logical queries over the coded book ──


@bp.post(BASE + "/query")
@_book_route
def query(user, book):
    from services import atlas_query

    return ok(atlas_query.run(user, book, _body()))


@bp.get(BASE + "/continuity")
@_book_route
def continuity(user, book):
    """Parte 2.1: each active rule contrasted with the text (coincidences, tensions, prolonged absences)."""
    from services import atlas_continuity

    return ok({"results": atlas_continuity.check(user, book)})


# ── semantic families (local engine, no Gemini) ──


@bp.get(BASE + "/families")
@heavy_only
@_book_route
def families(user, book):
    """The author's families crossed with the text: words found with their type and quote, per chapter, thresholds. Editing
    them goes through PUT /config {families}."""
    from services import atlas_families

    return ok(atlas_families.payload(user, book))


@bp.post(BASE + "/families/suggest")
@heavy_only
@_book_route
def families_suggest(user, book):
    """A draft family from one card, by statistics on the book's text. Unconfirmed; nothing is saved."""
    from services import atlas_families

    return ok(atlas_families.suggest(user, book, store.pick(_body(), "entityId", "entity_id")))


# ── Bloque C: lineage, «¿Por qué?» ──────────────────────────────────────────


@bp.get(BASE + "/kin")
@_book_route
def kin_tree(user, book):
    from services import atlas_kin

    return ok(atlas_kin.tree_payload(user, book, request.args.get("group")))


@bp.post(BASE + "/kin")
@_book_route
def kin_create(user, book):
    from services import atlas_kin

    return ok(atlas_kin.create_kin(user, book, _body()), 201)


@bp.patch(BASE + "/kin/<int:relation_id>")
@_book_route
def kin_type(user, book, relation_id):
    from services import atlas_kin

    return ok(atlas_kin.set_kin_type(user, book, relation_id, _body()))


@bp.get(BASE + "/kin/derived/<int:entity_id>")
@_book_route
def kin_derived(user, book, entity_id):
    from services import atlas_kin

    return ok(atlas_kin.derived_payload(user, book, entity_id))


@bp.get(BASE + "/why/<int:entity_id>")
@_book_route
def why(user, book, entity_id):
    from services import atlas_causal

    return ok(atlas_causal.why_payload(user, book, entity_id))


@bp.post(BASE + "/why/loop")
@_book_route
def why_loop(user, book):
    from services import atlas_causal

    return ok(atlas_causal.set_loop(user, book, _body()))


@bp.get("/api/atlas/corpus")
def corpus_measures():
    """Bloque C: precision and recall of the rules on the labelled test corpus (services/atlas/corpus_c.json)."""
    import json
    import os

    from services.atlas import corpus

    path = os.path.join(os.path.dirname(corpus.__file__), "corpus_c.json")
    with open(path, encoding="utf-8") as f:
        return ok(json.load(f))
