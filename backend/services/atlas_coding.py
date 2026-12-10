"""Atlas narrativo · coding the manuscript from the writing machine, ATLAS.ti-style (Bloque A, 9 Dec 2026).

The manuscript is never touched: a coded passage is an anchor (writing, start, end, the quote as it was) in
`atlas_evidence`, author_written, logged in `atlas_changes` and undoable; if the text changes, the anchor's sync_state says
so (services/atlas_sync.py, as before).

* `move_evidence`: an anchored quote goes to another card (logged, undoable);
* `writing_quotes`: every anchored quote of one writing, with the card it belongs to (the drawer's «Citas de este escrito»);
* `cell_quotes`: the quotes of one card in one writing — its anchored quotes and the sentences where the text names it —
  for a cell of the cross table Fichas × Capítulos;
* `cross_table`: cards × chapters with mentions and anchored quotes per cell, totals per row and column;
* the book's own menus (`get_config` / `put_config`), kept as JSON in `studio_books.extra["atlas"]` (an existing column:
  no migration): the author's relation types, each mapped to a base type of vocab.json (its semantic family, so graph,
  chronology, footprint and findings keep working), and the author's work stages, each mapped to a base stage. A relation
  tagged with the author's type keeps its base type in `atlas_relations.type`; the tag lives in the same JSON
  (`relationTags`: relation id → key).
"""
import json
import re

from atlas_models import AtlasEntity, AtlasEvidence, AtlasMention, AtlasRelation
from models import StudioBook, db
from services import atlas_store as store
from services.atlas import source, vocab

MAX_TYPES = 40
KEY = re.compile(r"[^a-z0-9_]+")


# ── anchored quotes ─────────────────────────────────────────────────────────


def move_evidence(user, book, evidence_id, data):
    from services.atlas_sync import _evidence, evidence_dict

    ev = _evidence(user, book, evidence_id)
    if ev.entity_id is None:
        raise store.AtlasError("Solo se mueven las citas de una ficha.")
    target = store.entity_row(user, book, store.pick(data, "entityId", "entity_id", "targetId"))
    if target.id == ev.entity_id:
        return evidence_dict(ev)
    store._log(user, book, "evidence", ev.id, "move", {"entity_id": ev.entity_id}, {"entity_id": target.id})
    ev.entity_id = target.id
    db.session.commit()
    return evidence_dict(ev)


def writing_quotes(user, book, writing_id):
    from services.atlas_sync import evidence_dict

    rows = AtlasEvidence.query.filter_by(book_id=book.id, writing_id=writing_id).order_by(AtlasEvidence.start_pos).all()
    names = {e.id: e for e in AtlasEntity.query.filter(AtlasEntity.id.in_([r.entity_id for r in rows if r.entity_id] or [0])).all()}
    out = []
    for r in rows:
        d = evidence_dict(r)
        e = names.get(r.entity_id)
        d["entity"] = {"id": e.id, "name": e.name, "kind": e.kind} if e else None
        out.append(d)
    return out


def cell_quotes(user, book, entity_id, writing_id):
    from services.atlas_sync import evidence_dict

    e = store.entity_row(user, book, entity_id)
    anchored = [evidence_dict(r) for r in AtlasEvidence.query.filter_by(book_id=book.id, entity_id=e.id, writing_id=writing_id)
                .order_by(AtlasEvidence.start_pos).all()]
    seen, mentions = set(), []
    for m in AtlasMention.query.filter_by(book_id=book.id, entity_id=e.id, writing_id=writing_id).order_by(AtlasMention.start_pos).all():
        if m.quote and m.quote not in seen:
            seen.add(m.quote)
            mentions.append({"writingId": m.writing_id, "start": m.start_pos, "end": m.end_pos, "quote": m.quote, "method": m.method})
    return {"entity": {"id": e.id, "name": e.name, "kind": e.kind}, "writingId": writing_id, "anchored": anchored, "mentions": mentions[:20],
            "mentionCount": len(seen)}


def cross_table(user, book):
    """Cards × chapters (the Code-Document Table): mentions and anchored quotes per cell, in two grouped queries."""
    chapters = source.read_book(user.id, book.id, with_text=False)["chapters"]
    col = {c["writing_id"]: i for i, c in enumerate(chapters)}
    n = len(chapters)
    rows = {}
    for eid, wid, k in (db.session.query(AtlasMention.entity_id, AtlasMention.writing_id, db.func.count())
                        .filter(AtlasMention.book_id == book.id).group_by(AtlasMention.entity_id, AtlasMention.writing_id).all()):
        if wid in col:
            rows.setdefault(eid, {"m": [0] * n, "q": [0] * n})["m"][col[wid]] = k
    for eid, wid, k in (db.session.query(AtlasEvidence.entity_id, AtlasEvidence.writing_id, db.func.count())
                        .filter(AtlasEvidence.book_id == book.id, AtlasEvidence.entity_id.isnot(None))
                        .group_by(AtlasEvidence.entity_id, AtlasEvidence.writing_id).all()):
        if wid in col:
            rows.setdefault(eid, {"m": [0] * n, "q": [0] * n})["q"][col[wid]] = k
    ents = {e.id: e for e in AtlasEntity.query.filter(AtlasEntity.book_id == book.id, AtlasEntity.id.in_(list(rows) or [0])).all()}
    from services import atlas_query

    places = atlas_query.places_by_writing(book.id, list(rows))
    out = []
    for eid, r in rows.items():
        e = ents.get(eid)
        if e is None:
            continue
        cells = [0] * n  # the same count as the card, Huella and the weight map: a place counts once
        for wid, k in places.get(eid, {}).items():
            if wid in col:
                cells[col[wid]] = k
        out.append({"id": e.id, "name": e.name, "kind": e.kind, "origin": e.origin, "mentions": r["m"], "anchored": r["q"],
                    "cells": cells, "total": sum(cells)})
    out.sort(key=lambda x: (-x["total"], x["name"]))
    totals = [sum(x["cells"][i] for x in out) for i in range(n)]
    return {"chapters": [{"writingId": c["writing_id"], "title": c["title"], "index": c["index"], "number": i + 1}
                         for i, c in enumerate(chapters)],
            "rows": out, "columnTotals": totals, "total": sum(totals),
            "rule": "Cada celda cuenta los lugares de la ficha en ese capítulo: las veces que el texto la nombra (regla: nombre y "
                    "otros nombres) y los pasajes que anclaste tú (uno anclado sobre una mención cuenta una vez); el peso es la "
                    "parte de la fila que cae en esa celda. Es la misma cuenta de la ficha, la Huella y el Mapa de peso."}


# ── the book's own menus ────────────────────────────────────────────────────


def _sheet(user, book, create=False):
    sheet = StudioBook.query.filter_by(user_id=user.id, category_id=book.id).first()
    if sheet is None and create:
        sheet = StudioBook(user_id=user.id, category_id=book.id, title=getattr(book, "name", "") or "")
        db.session.add(sheet)
        db.session.flush()
    return sheet


def _extra(sheet):
    try:
        data = json.loads(sheet.extra or "{}") if sheet is not None else {}
    except ValueError:
        data = {}
    return data if isinstance(data, dict) else {}


def read_atlas(user_id, book_id):
    """The book's Atlas menus by ids (for the engine): {} when there is no sheet yet."""
    sheet = StudioBook.query.filter_by(user_id=user_id, category_id=book_id).first()
    return dict(_extra(sheet).get("atlas") or {})


def write_engine_tags(user_id, book_id, tags):
    """Bloque C: the subtype of the engine's own proposals (kinship, causes) in relationTags. Never the author's: a tag
    already there for a relation the author touched stays. Tags of relations that no longer exist go away."""
    sheet = StudioBook.query.filter_by(user_id=user_id, category_id=book_id).first()
    if sheet is None:
        from models import StudioCategory

        cat = db.session.get(StudioCategory, book_id)
        sheet = StudioBook(user_id=user_id, category_id=book_id, title=getattr(cat, "name", "") or "")
        db.session.add(sheet)
        db.session.flush()
    extra = _extra(sheet)
    a = dict(extra.get("atlas") or {})
    cur = dict(a.get("relationTags") or {})
    alive = {str(r.id): r for r in AtlasRelation.query.filter_by(book_id=book_id).all()}
    out = {k: v for k, v in cur.items() if k in alive}
    for rid, key in tags.items():
        r = alive.get(str(rid))
        if r is None:
            continue
        if str(rid) in out and (r.origin != "generated_unconfirmed" or r.locked or (r.author_fields or [])):
            continue
        out[str(rid)] = key
    if out != cur:
        a["relationTags"] = out
        extra["atlas"] = a
        sheet.extra = json.dumps(extra, ensure_ascii=False)
    return out


def get_config(user, book):
    a = _extra(_sheet(user, book)).get("atlas") or {}
    from services import atlas_kin

    return {"relationTypes": a.get("relationTypes", []), "stages": a.get("stages", []), "relationTags": a.get("relationTags", {}),
            "builtinTypes": atlas_kin.BUILTIN_TYPES, "causalLoops": a.get("causalLoops", {}),
            "groups": a.get("groups", []), "rules": a.get("rules", []), "families": a.get("families", []),
            "base": {"relation_type": list(vocab.values("relation_type")), "stage": list(vocab.values("stage"))},
            "note": "Tus tipos y etapas se apoyan en uno de la lista base, que es el que usan el grafo, la cronología y la huella."}


def _key(value, label):
    k = KEY.sub("_", store.fold(str(value or label or "")).strip()).strip("_")[:30]
    if not k:
        raise store.AtlasError("Cada tipo necesita un nombre.")
    return k


def _clean_types(items, base_field, keep):
    if not isinstance(items, list):
        raise store.AtlasError("La lista de tipos no es válida.")
    if len(items) > MAX_TYPES:
        raise store.AtlasError(f"Caben hasta {MAX_TYPES} tipos propios.")
    out, seen = [], set()
    base = set(vocab.values(base_field))
    for it in items:
        if not isinstance(it, dict):
            raise store.AtlasError("La lista de tipos no es válida.")
        label = store._text(it.get("label"), "el nombre del tipo", 40, required=True)
        b = it.get("base")
        if b not in base:
            raise store.AtlasError(f"«{label}» necesita un tipo base de la lista: {', '.join(sorted(base))}.")
        k = _key(it.get("key"), label)
        if k in seen:
            raise store.AtlasError(f"Hay dos tipos con el mismo nombre: «{label}».")
        seen.add(k)
        row = {"key": k, "label": label, "base": b, "hidden": bool(it.get("hidden"))}
        for extra in keep:
            if extra not in it:
                continue
            if extra in ("directed", "symmetric"):
                row[extra] = bool(it[extra])
            elif extra == "role":  # Bloque C: what a kinship / cause type means for the rules
                from services import atlas_kin

                if it[extra] not in atlas_kin.ROLES:
                    raise store.AtlasError(f"«{label}»: el sentido debe ser uno de {', '.join(atlas_kin.ROLES)}.")
                row[extra] = it[extra]
            else:
                row[extra] = store._text(it[extra], "la inversa", 40) or ""
        out.append(row)
    return out


def put_config(user, book, data):
    sheet = _sheet(user, book, create=True)
    extra = _extra(sheet)
    before = extra.get("atlas") or {}
    a = dict(before)
    if "relationTypes" in data:
        a["relationTypes"] = _clean_types(data["relationTypes"], "relation_type", ("directed", "symmetric", "inverseLabel", "role"))
    if "stages" in data:
        a["stages"] = _clean_types(data["stages"], "stage", ())
    if "groups" in data:
        a["groups"] = _clean_groups(user, book, data["groups"])
    if "families" in data:  # semantic families (services/atlas_families.py): the author's, after the groups they may name
        from services import atlas_families

        a["families"] = atlas_families.clean_families(user, book, data["families"], a.get("groups", []))
    if "rules" in data:  # Parte 2.1: the author's continuity rules (services/atlas_continuity.py)
        from services import atlas_continuity

        a["rules"] = atlas_continuity.clean_rules(user, book, data["rules"])
    if "causalLoops" in data:  # Bloque C2: causal links the author marks as one intentional loop
        loops = data["causalLoops"] or {}
        if not isinstance(loops, dict):
            raise store.AtlasError("Los bucles no son válidos.")
        a["causalLoops"] = {str(k): store._text(v, "el nombre del bucle", 40) for k, v in loops.items() if str(k).isdigit() and v}
    if "relationTags" in data:
        tags = data["relationTags"] or {}
        if not isinstance(tags, dict):
            raise store.AtlasError("Las etiquetas de relación no son válidas.")
        from services import atlas_kin

        mine = {t["key"] for t in a.get("relationTypes", [])} | set(atlas_kin.BUILTIN_KEYS)
        ids = {str(r.id) for r in AtlasRelation.query.filter(AtlasRelation.book_id == book.id,
                                                              AtlasRelation.id.in_([int(k) for k in tags if str(k).isdigit()] or [0])).all()}
        a["relationTags"] = {str(k): v for k, v in tags.items() if str(k) in ids and v in mine}
    extra["atlas"] = a
    sheet.extra = json.dumps(extra, ensure_ascii=False)
    store._log(user, book, "config", sheet.id, "update", {"atlas": before}, {"atlas": a})
    db.session.commit()
    if before.get("families") != a.get("families"):  # an edited family withdraws what it proposed and proposes again over the text
        from services import atlas_families

        atlas_families.sync(user, book)
    if "rules" in data or (before.get("rules") != a.get("rules")):
        from services import atlas_continuity

        atlas_continuity.sync(user, book)  # a rule edited or deleted withdraws the findings it generated
    return get_config(user, book)


def _clean_groups(user, book, items):
    """Groups / families of cards or of writings made by the author: a label, a type («fichas» or «escritos») and members of
    this book. They filter queries, the network, the footprint, the table and the weight map; the base kinds stay."""
    from models import Writing

    if not isinstance(items, list) or len(items) > MAX_TYPES:
        raise store.AtlasError(f"Caben hasta {MAX_TYPES} grupos.")
    cards = {e.id for e in AtlasEntity.query.filter_by(book_id=book.id).all()}
    writings = {w.id for w in Writing.query.filter_by(user_id=user.id, category_id=book.id).all()}
    out, seen = [], set()
    for it in items:
        if not isinstance(it, dict):
            raise store.AtlasError("Un grupo no es válido.")
        label = store._text(it.get("label"), "el nombre del grupo", 40, required=True)
        kind = it.get("type")
        if kind not in ("fichas", "escritos"):
            raise store.AtlasError(f"«{label}» tiene que ser un grupo de fichas o de escritos.")
        k = _key(it.get("key"), label)
        if k in seen:
            raise store.AtlasError(f"Hay dos grupos con el mismo nombre: «{label}».")
        seen.add(k)
        pool = cards if kind == "fichas" else writings
        members = [int(x) for x in (it.get("members") or []) if str(x).isdigit() and int(x) in pool]
        out.append({"key": k, "label": label, "type": kind, "members": members, "hidden": bool(it.get("hidden"))})
    return out


def tag_relation(user, book, relation_id, key):
    """Put (or take off, key None) the author's own type on a relation."""
    cfg = get_config(user, book)
    tags = dict(cfg["relationTags"])
    if key:
        tags[str(relation_id)] = key
    else:
        tags.pop(str(relation_id), None)
    return put_config(user, book, {"relationTags": tags})
