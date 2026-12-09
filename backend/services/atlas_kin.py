"""Atlas narrativo · kinship and lineage of a book (Bloque C1, 9 Dec 2026): the database side of services/atlas/kinship.py.

* A kinship relation is an `atlas_relations` row of base type `parentesco`; its subtype (progenitor/a, hijo/a, hermano/a,
  pareja with its state, tutor/a, or the author's own) lives in the book's menus, `relationTags` (Bloque A's mechanism,
  studio_books.extra["atlas"]: no migration). The inverse is computed for the screen, never stored.
* «Leer libro» proposes kinship the text states (services/atlas/kinship.kin_links), unconfirmed, with the sentence as an
  `atlas_evidence` quote; a pair the author already related is left alone; a dismissed proposal does not come back; a
  proposal the text no longer states goes away (only if the engine may delete it).
* The rules (kinship.check) become findings with the three kinds of basis of C10 in `evidence`: the quotes of the text
  (kind texto), the relations they rest on (kind premisa, with their origin: the author's decision or a proposal) and the
  rule (kind regla, with its confidence). No quote, no finding.
* Derived kinship (abuelo/a, tío/a, primo/a, cuñado/a…) is computed when asked, with its chain: never stored.
"""
from collections import defaultdict

from atlas_models import AtlasEntity, AtlasEvidence, AtlasMention, AtlasRelation
from models import db
from services import atlas_store as store
from services.atlas import kinship, reconcile, source
from services.atlas import text as T
from services.atlas.kinship import BUILTIN_KEYS, BUILTIN_TYPES, ROLES  # noqa: F401  (re-exported for the menus)

KIN_CODES = ["ciclo_genealogico", "parentesco_incompatible", "demasiados_progenitores", "parejas_solapadas", "hermanos_implicitos",
             "progenitor_implicito", "edad_progenitor"]
CONFIDENCE = {"regla": 0.9, "heuristica": 0.6}
MAX_KIN_PROPOSALS = 200


def _cfg(user_id, book_id):
    from services import atlas_coding

    return atlas_coding.read_atlas(user_id, book_id)


def types(user_id, book_id, cfg=None):
    """Built-in subtypes plus the author's types over `parentesco` or `causa` (the author's own label wins)."""
    cfg = cfg if cfg is not None else _cfg(user_id, book_id)
    out = {t["key"]: dict(t) for t in BUILTIN_TYPES}
    for t in cfg.get("relationTypes", []):
        if t.get("base") in ("parentesco", "causa"):
            role = t.get("role") or ("causa" if t["base"] == "causa" else "otro")
            out[t["key"]] = {**t, "role": role, "directed": bool(t.get("directed", role in ("progenitor", "hijo", "tutor", "causa"))),
                             "symmetric": bool(t.get("symmetric", role in ("hermano", "pareja"))),
                             "inverseLabel": t.get("inverseLabel") or t["label"], "builtin": t["key"] in BUILTIN_KEYS}
    return out


def quotes_of(book_id, relation_ids):
    out = defaultdict(list)
    if relation_ids:
        for ev in (AtlasEvidence.query.filter(AtlasEvidence.book_id == book_id, AtlasEvidence.relation_id.in_(list(relation_ids)))
                   .order_by(AtlasEvidence.id).all()):
            out[ev.relation_id].append({"kind": "texto", "quote": ev.quote, "writingId": ev.writing_id, "start": ev.start_pos,
                                        "end": ev.end_pos, "origin": ev.origin})
    return out


def edges(user_id, book_id, cfg=None):
    cfg = cfg if cfg is not None else _cfg(user_id, book_id)
    tags = cfg.get("relationTags") or {}
    t = types(user_id, book_id, cfg)
    rows = AtlasRelation.query.filter_by(book_id=book_id, type="parentesco").order_by(AtlasRelation.id).all()
    q = quotes_of(book_id, [r.id for r in rows])
    out = []
    for r in rows:
        key = tags.get(str(r.id))
        info = t.get(key) or {}
        out.append({"id": r.id, "key": key, "label": info.get("label") or r.label or "parentesco", "inverseLabel": info.get("inverseLabel") or "",
                    "role": info.get("role"), "state": info.get("state"), "a": r.source_id, "b": r.target_id, "origin": r.origin,
                    "originLabel": store.vocab.label("origin", r.origin), "method": r.method, "since": r.since, "until": r.until,
                    "locked": bool(r.locked), "note": r.label or "", "quotes": q.get(r.id, [])})
    return out


def _premise(ed, names):
    return {"kind": "premisa", "relationId": ed["id"], "origin": ed["origin"], "method": ed.get("method"),
            "desc": f"«{names.get(ed['a'], '?')}» {ed['label']} «{names.get(ed['b'], '?')}»"}


def together_quote(book_id, chapters, ids):
    """The first sentence where all these cards are named (a passage of the text for a finding resting on the author's data)."""
    ids = list(dict.fromkeys(ids))[:3]
    by = defaultdict(lambda: defaultdict(list))
    for m in AtlasMention.query.filter(AtlasMention.book_id == book_id, AtlasMention.entity_id.in_(ids or [0])).all():
        by[m.writing_id][m.entity_id].append(m.start_pos)
    for ch in chapters:
        hits = by.get(ch["writing_id"])
        if not hits or len(hits) < len(ids):
            continue
        for s, e in T.sentences(ch["text"]):
            if all(any(s <= p < e for p in hits[i]) for i in ids):
                return {"kind": "texto", "quote": ch["text"][s:e].strip()[:T.QUOTE_MAX], "writingId": ch["writing_id"], "start": s, "end": e,
                        "note": "donde aparecen juntos"}
    return None


def own_quote(book_id, chapters, entity_id):
    """A passage of one card: an anchored quote of it, else the sentence the reading found it in (attrs.primera), else
    the sentence of its first mention."""
    ev = (AtlasEvidence.query.filter(AtlasEvidence.book_id == book_id, AtlasEvidence.entity_id == entity_id, AtlasEvidence.quote != "")
          .order_by(AtlasEvidence.id).first())
    if ev is not None:
        return {"kind": "texto", "quote": ev.quote, "writingId": ev.writing_id, "start": ev.start_pos, "end": ev.end_pos}
    e = db.session.get(AtlasEntity, entity_id)
    p = ((e.attrs or {}).get("primera") or {}) if e is not None else {}
    if isinstance(p, dict) and p.get("quote"):
        return {"kind": "texto", "quote": p["quote"], "writingId": p.get("writingId"), "start": p.get("start"), "end": p.get("end")}
    q = together_quote(book_id, chapters, [entity_id])
    return q


def basis_quotes(book_id, chapters, ids):
    """Quotes for a finding that rests on the author's data: where the cards appear together, else each card's own."""
    q = together_quote(book_id, chapters, ids[:2]) if len(ids) > 1 else None
    if q:
        return [q]
    return [x for x in (own_quote(book_id, chapters, i) for i in ids[:2]) if x]


def analyze(user_id, book_id, run_id=None, book=None):
    """A run stage: kinship the text states → proposals; then the rules → findings."""
    from services.atlas_graph import _engine_relation

    book = book or source.read_book(user_id, book_id, with_text=True)
    chapters = book["chapters"]
    people = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book_id, kind="personaje").all()}
    stats = {"propuestos": 0, "descartados": 0, "ya_tuyos": 0}
    rels = AtlasRelation.query.filter_by(book_id=book_id, type="parentesco").all()
    theirs = {frozenset((r.source_id, r.target_id)) for r in rels if not _engine_kin(r)}
    existing = {(r.source_id, r.target_id, "parentesco"): r for r in rels if _engine_kin(r)}
    found = {}
    by_writing = defaultdict(list)
    for m in AtlasMention.query.filter(AtlasMention.book_id == book_id, AtlasMention.entity_id.in_(list(people) or [0])).all():
        by_writing[m.writing_id].append((m.start_pos, m.end_pos, m.entity_id))
    for ch in chapters:
        if ch.get("poem"):
            continue
        hits = sorted(by_writing.get(ch["writing_id"], []))
        if len(hits) < 2:
            continue
        for link in kinship.kin_links(ch["text"], T.sentences(ch["text"]), hits):
            k = (link["src"], link["dst"])
            if k not in found and frozenset(k) not in {frozenset(x) for x in found}:
                found[k] = {**link, "ch": ch}
    tags = {}
    for (src, dst), link in list(found.items())[:MAX_KIN_PROPOSALS]:
        if frozenset((src, dst)) in theirs:
            stats["ya_tuyos"] += 1
            continue
        key = link["key"]
        info = kinship.BUILTIN[key]
        row = _engine_relation(user_id, book_id, src, dst, "parentesco", link["method"], 1.0, info["label"], run_id, existing)
        if row is None:
            stats["descartados"] += 1
            continue
        if row.id is None:
            row.directed = info["directed"]
        db.session.flush()
        ch, s, e = link["ch"], link["start"], link["end"]
        quote = ch["text"][s:e].strip()[:T.QUOTE_MAX]
        old = AtlasEvidence.query.filter_by(book_id=book_id, relation_id=row.id).all()
        if not any(o.origin != "generated_unconfirmed" for o in old) and not any(o.quote == quote for o in old):
            for o in old:
                db.session.delete(o)
            db.session.add(AtlasEvidence(user_id=user_id, book_id=book_id, relation_id=row.id, writing_id=ch["writing_id"],
                                         item_id=ch.get("item_id"), writing_version=ch["version"], start_pos=s, end_pos=e, quote=quote,
                                         origin="generated_unconfirmed", sync_state="ok"))
        tags[row.id] = key
        stats["propuestos"] += 1
    for row in existing.values():
        if store.engine_may_delete(row) and not (row.author_fields or []):
            db.session.delete(row)
    db.session.flush()
    from services import atlas_coding

    atlas_coding.write_engine_tags(user_id, book_id, tags)
    db.session.flush()
    stats.update(findings(user_id, book_id, chapters, run_id))
    return stats


def _engine_kin(r):
    return r.type == "parentesco" and r.origin == "generated_unconfirmed" and r.method in ("regla", "heuristica") and not r.locked


def findings(user_id, book_id, chapters, run_id=None):
    cfg = _cfg(user_id, book_id)
    eds = edges(user_id, book_id, cfg)
    ents = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book_id).all()}
    names = {i: e.name for i, e in ents.items()}
    births = {i: (e.attrs or {}).get("nacimiento") for i, e in ents.items() if (e.attrs or {}).get("nacimiento")}
    by_id = {e["id"]: e for e in eds}
    proposals, mute = [], 0
    for f in kinship.check(eds, names, types(user_id, book_id, cfg), births):
        prem = [by_id[i] for i in f["premises"] if i in by_id]
        texts = [q for p in prem for q in p["quotes"]][:3]
        if not texts:
            texts = basis_quotes(book_id, chapters, f["entity_ids"])
        if not texts:
            mute += 1  # no passage of the text to show: the Atlas keeps quiet
            continue
        unconfirmed = any(p["origin"] == "generated_unconfirmed" for p in prem)
        severity = "sugerencia" if unconfirmed and f["severity"] in ("error", "aviso") else f["severity"]
        evidence = texts + [_premise(p, names) for p in prem] + [{"kind": "regla", "rule": f["rule"], "method": "regla",
                                                                  "confidence": 0.95 if not unconfirmed else 0.6}]
        proposals.append({"code": f["code"], "severity": severity, "method": "regla", "area": "relaciones",
                          "message": f["message"] + (" Descansa en propuestas sin confirmar." if unconfirmed else ""),
                          "entity_ids": f["entity_ids"], "evidence": evidence,
                          "fingerprint": reconcile.fingerprint("kin", f["code"], *sorted(f["entity_ids"]))})
    reconcile.sync_findings(user_id, book_id, KIN_CODES, proposals, run_id)
    return {"hallazgos_parentesco": len(proposals), "sin_cita": mute}


# ── what the API serves ─────────────────────────────────────────────────────


def _group_members(cfg, group):
    if not group:
        return None
    key = group[2:] if str(group).startswith("g:") else group
    g = next((g for g in cfg.get("groups", []) if g.get("key") == key and g.get("type") == "fichas"), None)
    return set(g["members"]) if g else set()


def tree_payload(user, book, group=None):
    cfg = _cfg(user.id, book.id)
    eds = edges(user.id, book.id, cfg)
    keep = _group_members(cfg, group)
    people = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book.id).all()}
    if keep is not None:
        eds = [e for e in eds if e["a"] in keep and e["b"] in keep]
    ids = sorted({e["a"] for e in eds} | {e["b"] for e in eds} | ({i for i in keep if i in people} if keep else set()))
    t = types(user.id, book.id, cfg)
    gen = kinship.generations(ids, eds, t)
    rows = defaultdict(list)
    for i in ids:
        rows[gen.get(i, 0)].append(i)
    return {"people": [{"id": i, "name": people[i].name, "kind": people[i].kind, "origin": people[i].origin, "generation": gen.get(i, 0),
                        "birth": (people[i].attrs or {}).get("nacimiento")} for i in ids if i in people],
            "generations": [sorted(rows[g], key=lambda i: people[i].name if i in people else "") for g in sorted(rows)],
            "edges": eds, "types": sorted(t.values(), key=lambda x: (x["base"], not x.get("builtin"), x["label"])),
            "rules": kinship.RULES, "minParentGap": kinship.MIN_PARENT_GAP,
            "note": "Las generaciones salen del camino más largo progenitor → hijo/a; las parejas van en la misma fila. "
                    "Los parentescos derivados (abuelo/a, tío/a, primo/a, cuñado/a…) se calculan al pedirlos y no se guardan."}


def derived_payload(user, book, entity_id):
    e = store.entity_row(user, book, entity_id)
    cfg = _cfg(user.id, book.id)
    eds = edges(user.id, book.id, cfg)
    names = {x.id: x.name for x in AtlasEntity.query.filter_by(book_id=book.id).all()}
    by_id = {x["id"]: x for x in eds}
    out = []
    for d in kinship.derive(eds, e.id, types(user.id, book.id, cfg)):
        chain = [_premise(by_id[i], names) for i in d["chain"]]
        out.append({"relation": d["relation"], "of": d["of"], "ofName": names.get(d["of"], "?"), "chain": chain,
                    "basis": "decision" if all(c["origin"] != "generated_unconfirmed" for c in chain) else "propuesta",
                    "rule": "derivado por la cadena de parentescos: " + " + ".join(c["desc"] for c in chain)})
    return {"entity": {"id": e.id, "name": e.name}, "derived": out, "stored": False,
            "note": "Calculado ahora sobre tus parentescos; no se guarda. Si cambias una premisa, cambia."}


def create_kin(user, book, data):
    from services import atlas_coding

    key = data.get("key")
    t = types(user.id, book.id)
    if key not in t:
        raise store.AtlasError("Ese tipo de parentesco no existe en los menús de este libro.")
    info = t[key]
    r = store.create_relation(user, book, {"sourceId": store.pick(data, "sourceId", "source_id"), "targetId": store.pick(data, "targetId", "target_id"),
                                           "type": info["base"], "directed": info["directed"], "label": (data.get("note") or "")[:200],
                                           "since": data.get("since"), "until": data.get("until")})
    tags = dict(atlas_coding.read_atlas(user.id, book.id).get("relationTags") or {})
    tags[str(r["id"])] = key
    atlas_coding.put_config(user, book, {"relationTags": tags})
    return r


def set_kin_type(user, book, relation_id, data):
    from services import atlas_coding

    r = store._get(AtlasRelation, user, book, relation_id, "relation")
    key = data.get("key")
    t = types(user.id, book.id)
    if key not in t or t[key]["base"] != r.type:
        raise store.AtlasError("Ese tipo no es de la misma familia que la relación.")
    if bool(r.directed) != bool(t[key]["directed"]):
        store.update_relation(user, book, r.id, {"directed": t[key]["directed"]})
    tags = dict(atlas_coding.read_atlas(user.id, book.id).get("relationTags") or {})
    tags[str(r.id)] = key
    atlas_coding.put_config(user, book, {"relationTags": tags})
    return {"id": r.id, "key": key}
