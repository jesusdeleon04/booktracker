"""Atlas narrativo · the reconciler: where what the engine finds meets what the author decided (Fase 3).

Everything automatic is born `generated_unconfirmed` and only changes through
`atlas_store.apply_engine_update`; the engine only deletes what `engine_may_delete` allows. A proposal the
author dismissed does not come back: `atlas_dismissals` is checked by fingerprint, and by text hash when
the dismissal has one (the same proposal over a changed passage is new).

Importing this module loads `models`: it is NOT imported from services/atlas/__init__.py.
"""
import hashlib

from atlas_models import AtlasAlias, AtlasDismissal, AtlasEntity, AtlasFinding
from models import db
from services import atlas_store

from .text import fold_key


def fingerprint(*parts):
    return hashlib.sha256("|".join(str(p) for p in parts).encode("utf-8")).hexdigest()


def evidence_hash(evidence):
    """The text hash of a finding: its quotes, in order."""
    return hashlib.sha256("|".join((e or {}).get("quote", "") for e in (evidence or [])).encode("utf-8")).hexdigest()


def dismissed(book_id, fp, text_hash=None):
    for d in AtlasDismissal.query.filter_by(book_id=book_id, fingerprint=fp).all():
        if d.text_hash is None or d.text_hash == text_hash:
            return True
    return False


def known_keys(book_id, skip_proposals=True):
    """Folded names and aliases the book's cards already answer to (the engine's own open proposals aside)."""
    keys = set()
    for e in AtlasEntity.query.filter_by(book_id=book_id).all():
        if skip_proposals and _is_name_proposal(e):
            continue
        keys.add(fold_key(e.name))
    for a in AtlasAlias.query.filter_by(book_id=book_id).all():
        keys.add(a.folded)
    return keys


ARTICLES = ("el ", "la ", "los ", "las ", "un ", "una ", "unos ", "unas ", "lo ")
AFFINE_RULE = ("el mismo nombre salvo el artículo, el plural (-s, -es) o, en un sustantivo común, el género (-o/-a): "
               "antes de proponer una ficha nueva, el Atlas propone vincularla a la que ya tienes")


def affine_key(display):
    """Bloque C8: the key two near forms of a name share («la Ciudad», «ciudades», «Ciudad»; «hermana»/«hermano» only in
    lower case: a capitalised name keeps its gender, «Mario» is not «María»)."""
    k = fold_key(display)
    for a in ARTICLES:
        if k.startswith(a) and len(k) > len(a) + 2:
            k = k[len(a):]
            break
    words = k.split()
    if not words:
        return k
    w = words[-1]
    if len(w) > 4 and w.endswith("es") and not w.endswith("ses"):
        w = w[:-2]
    elif len(w) > 3 and w.endswith("s"):
        w = w[:-1]
    if display.strip()[:1].islower() and len(w) > 3 and w[-1] in "ao":
        w = w[:-1]
    return " ".join(words[:-1] + [w])


def affine_index(book_id):
    """{affine key: (card id, name)} of the cards the author wrote or confirmed (and their other names)."""
    out = {}
    cards = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book_id).all() if e.origin != "generated_unconfirmed" or e.locked}
    for e in cards.values():
        out.setdefault(affine_key(e.name), (e.id, e.name))
        out.setdefault(affine_key(e.name.lower()), (e.id, e.name))
    for a in AtlasAlias.query.filter_by(book_id=book_id).all():
        if a.entity_id in cards:
            out.setdefault(affine_key(a.form), (a.entity_id, cards[a.entity_id].name))
    return out


def link_proposal(book_id, index, key, display, first, linked):
    """If `display` is a near form of one of the author's cards, note a «vincular» finding and say so (True)."""
    hit = index.get(affine_key(display)) or index.get(affine_key(display.lower()))
    if hit is None or fold_key(hit[1]) == key:
        return False
    if linked is not None:
        q = (first or {}).get("quote", "")
        linked.append({"code": "vincular_a_ficha", "severity": "sugerencia", "method": "regla", "area": "fichas",
                       "message": f"«{display}» se parece a tu ficha «{hit[1]}». En vez de crear una ficha nueva: ¿es otro nombre de «{hit[1]}»?",
                       "entity_ids": [hit[0]],
                       "evidence": ([{"kind": "texto", "quote": q, "writingId": first.get("writingId"), "start": first.get("start"),
                                      "end": first.get("end"), "forma": display}] if q else [{"forma": display}])
                                   + [{"kind": "regla", "rule": AFFINE_RULE, "method": "regla", "confidence": 0.8}],
                       "fingerprint": fingerprint("vincular_a_ficha", hit[0], key)})
    return True


def _is_name_proposal(e):
    """An open proposal of the name rule: in the inbox, unconfirmed, heuristic. Its kind may be a suggestion (Bloque 2)."""
    return (e.origin == "generated_unconfirmed" and e.stage == "buzon" and e.method == "heuristica" and not e.locked
            and "rol" not in (e.attrs or {}))  # a figure without a name (services/atlas_roles.py) has its own reconciler


def name_dismissed(book_id, key):
    """A dismissed name stays away whatever kind it had when the author dismissed it."""
    from services.atlas import vocab

    return any(dismissed(book_id, fingerprint("entity", k, key)) for k in vocab.values("entity_kind"))


def propose_entities(user_id, book_id, candidates, run_id=None, linked=None):
    """candidates: {key: {'display', 'count', 'writing_id', 'start', 'end', 'quote'}} → cards in the inbox.

    New names become `sin_asignar` cards in the inbox, unconfirmed. A name already proposed only gets its count
    refreshed (through apply_engine_update: nothing the author touched changes). A proposal whose name is no
    longer found goes away if the engine may delete it. Returns {'created', 'updated', 'removed', 'dismissed'}.
    """
    stats = {"created": 0, "updated": 0, "removed": 0, "dismissed": 0}
    known = known_keys(book_id)
    index = affine_index(book_id)
    open_props = {fold_key(e.name): e for e in AtlasEntity.query.filter_by(book_id=book_id).all() if _is_name_proposal(e)}
    for key, c in candidates.items():
        if key in known:
            continue
        if link_proposal(book_id, index, key, c["display"], {"writingId": c["writing_id"], "start": c["start"], "end": c["end"],
                                                             "quote": c["quote"]}, linked):
            stats["vincular"] = stats.get("vincular", 0) + 1
            continue
        if name_dismissed(book_id, key):
            stats["dismissed"] += 1
            continue
        tipo = c.get("tipo") or {}
        kind = tipo.get("kind") or "sin_asignar"
        attrs = {"apariciones": c["count"], "regla": "nombre con mayúscula que no abre frase, 3 o más veces",
                 "primera": {"writingId": c["writing_id"], "start": c["start"], "end": c["end"], "quote": c["quote"]}}
        if "writings" in c:
            attrs["escritos"], attrs["deEscritos"] = c["writings"], c["of"]
        if tipo:
            attrs["tipo"] = tipo
        row = open_props.pop(key, None)
        if row is None:
            db.session.add(AtlasEntity(user_id=user_id, book_id=book_id, kind=kind, name=c["display"][:200],
                                       stage="buzon", attrs=attrs, origin="generated_unconfirmed", method="heuristica",
                                       locked=False, author_fields=[], sync_state="ok", version=1, run_id=run_id))
            stats["created"] += 1
            stats["typed"] = stats.get("typed", 0) + (kind != "sin_asignar")
        else:
            changes = {"attrs": attrs, "run_id": run_id}
            if not AtlasAlias.query.filter_by(entity_id=row.id).first():  # a kind change moves aliases: only on bare proposals
                changes["kind"] = kind
            applied, _ = atlas_store.apply_engine_update(row, changes)
            stats["updated"] += bool(applied)
    for row in open_props.values():
        if atlas_store.engine_may_delete(row) and not (row.author_fields or []):
            db.session.delete(row)
            stats["removed"] += 1
    db.session.flush()
    return stats


def sync_findings(user_id, book_id, codes, proposals, run_id=None):
    """Make the open findings of these `codes` match `proposals` ([{code, severity, method, area, message,
    entity_ids, evidence, fingerprint}]). Dismissed ones stay away; a postponed one keeps its status."""
    wanted = {}
    for p in proposals:
        th = evidence_hash(p.get("evidence"))
        if dismissed(book_id, p["fingerprint"], th):
            continue
        wanted[p["fingerprint"]] = p
    existing = {f.fingerprint: f for f in AtlasFinding.query.filter(AtlasFinding.book_id == book_id, AtlasFinding.code.in_(codes)).all()}
    for fp, p in wanted.items():
        row = existing.pop(fp, None)
        if row is None:
            other = AtlasFinding.query.filter_by(book_id=book_id, fingerprint=fp).first()
            if other is not None:  # the same fingerprint under another code: leave it
                continue
            db.session.add(AtlasFinding(user_id=user_id, book_id=book_id, code=p["code"], severity=p["severity"],
                                        method=p["method"], area=p.get("area"), message=p["message"],
                                        entity_ids=p.get("entity_ids") or [], evidence=p.get("evidence") or [],
                                        fingerprint=fp, status="nuevo", run_id=run_id))
        else:
            row.message, row.evidence, row.entity_ids, row.run_id = p["message"], p.get("evidence") or [], p.get("entity_ids") or [], run_id
    for row in existing.values():
        db.session.delete(row)
    db.session.flush()


def _is_motif_proposal(e):
    return e.origin == "generated_unconfirmed" and e.kind == "simbolo" and e.method == "estadistica" and not e.locked


def motif_keys(book_id):
    """Folded names of the engine's own open motif proposals (they may be refreshed or withdrawn)."""
    return {fold_key(e.name) for e in AtlasEntity.query.filter_by(book_id=book_id).all() if _is_motif_proposal(e)}


def propose_motifs(user_id, book_id, motifs, run_id=None, linked=None):
    """Recurring images of a book of poems → symbol cards, unconfirmed, method estadistica, with the verse where
    each first appears. Dismissed ones stay away; what the author touched is never rewritten; a motif no longer
    found goes away only if the engine may delete it."""
    stats = {"created": 0, "updated": 0, "removed": 0, "dismissed": 0}
    open_props = {fold_key(e.name): e for e in AtlasEntity.query.filter_by(book_id=book_id).all() if _is_motif_proposal(e)}
    index = affine_index(book_id)
    for key, m in motifs.items():
        if link_proposal(book_id, index, key, m["display"], {"writingId": m["writing_id"], "start": m["start"], "end": m["end"],
                                                             "quote": m["quote"]}, linked):
            stats["vincular"] = stats.get("vincular", 0) + 1
            continue
        if dismissed(book_id, fingerprint("entity", "simbolo", key)):
            stats["dismissed"] += 1
            continue
        attrs = {"apariciones": m["count"], "poemas": m["poems"], "regla": m.get("rule") or "en 2 o más poemas y 3 o más veces",
                 "primera": {"writingId": m["writing_id"], "start": m["start"], "end": m["end"], "quote": m["quote"]}}
        row = open_props.pop(key, None)
        if row is None:
            db.session.add(AtlasEntity(user_id=user_id, book_id=book_id, kind="simbolo", name=m["display"][:200], stage="activa",
                                       attrs=attrs, origin="generated_unconfirmed", method="estadistica", locked=False,
                                       author_fields=[], sync_state="ok", version=1, run_id=run_id))
            stats["created"] += 1
        else:
            applied, _ = atlas_store.apply_engine_update(row, {"attrs": attrs, "run_id": run_id})
            stats["updated"] += bool(applied)
    for row in open_props.values():
        if atlas_store.engine_may_delete(row) and not (row.author_fields or []):
            db.session.delete(row)
            stats["removed"] += 1
    db.session.flush()
    return stats


def _is_theme_proposal(e):
    return e.origin == "generated_unconfirmed" and e.kind == "tema" and e.method == "estadistica" and not e.locked


def propose_themes(user_id, book_id, themes, run_id=None, linked=None):
    """Lexicon themes of a book in prose (services/atlas/prose.lexicon_themes) → `tema` cards, unconfirmed, method
    estadistica, with the first word of the list found and its sentence. Same law as the motifs."""
    stats = {"created": 0, "updated": 0, "removed": 0, "dismissed": 0}
    rows = AtlasEntity.query.filter_by(book_id=book_id).all()
    open_props = {fold_key(e.name): e for e in rows if _is_theme_proposal(e)}
    others = {fold_key(e.name) for e in rows if not _is_theme_proposal(e)}
    index = affine_index(book_id)
    for t in themes:
        key = fold_key(t["label"])
        if key in others:
            continue
        if link_proposal(book_id, index, key, t["label"], {"writingId": t["writing_id"], "start": t["start"], "end": t["end"],
                                                           "quote": t["quote"]}, linked):
            stats["vincular"] = stats.get("vincular", 0) + 1
            continue
        if name_dismissed(book_id, key):
            stats["dismissed"] += 1
            continue
        attrs = {"palabras": t["total"], "escritos": t["writings"], "porEscrito": t["byWriting"], "palabra": t["word"],
                 "lista": t.get("words", []),
                 "regla": "palabras de la lista del tema en 2 o más escritos, 5 o más en total y 2 o más distintas; un recuento, no una lectura del tema",
                 "primera": {"writingId": t["writing_id"], "start": t["start"], "end": t["end"], "quote": t["quote"]}}
        row = open_props.pop(key, None)
        if row is None:
            db.session.add(AtlasEntity(user_id=user_id, book_id=book_id, kind="tema", name=t["label"][:200], stage="activa", attrs=attrs,
                                       origin="generated_unconfirmed", method="estadistica", locked=False, author_fields=[],
                                       sync_state="ok", version=1, run_id=run_id))
            stats["created"] += 1
        else:
            applied, _ = atlas_store.apply_engine_update(row, {"attrs": attrs, "run_id": run_id})
            stats["updated"] += bool(applied)
    for row in open_props.values():
        if atlas_store.engine_may_delete(row) and not (row.author_fields or []):
            db.session.delete(row)
            stats["removed"] += 1
    db.session.flush()
    return stats
