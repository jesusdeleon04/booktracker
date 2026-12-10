"""Atlas narrativo · logical queries over the coded book, ATLAS.ti-style (Bloque integral, 9 Dec 2026). Deterministic, local.

Where a card «is» in the text: every automatic mention (atlas_mentions, method regla) and every passage the author anchored
to it (atlas_evidence, author_written). An operand is a card (its id) or a group of cards («g:<key>», any member).

Units: «parrafo» (a line of the writing), «escena» (text.scenes: blank lines or scene marks), «capitulo» (the writing).

* CO-OCURRE (co): units where A and B both are. Strength: the c-coefficient of ATLAS.ti, n∩ / (nA + nB − n∩) — 0 = never
  together, 1 = always together, independent of how often each appears.
* PROXIMIDAD (prox): a place of A and a place of B in the same writing at most N words apart (default 30). Strength of a
  pair: 1 − d / (N + 1); of the query: pairs found / min(places of A, places of B).
* SECUENCIA (seq): in the units where both are, A's first place comes before B's first place. Strength: those units / n∩.
* AUSENCIA (aus): units where A is and B is not. Strength: those units / nA.
* EXPRESIÓN (expr): terms joined left to right with Y / O / NO over the units of the scope («A Y B NO C»). Strength: units
  that satisfy it / units where any of the terms is.

Every result carries the passages (the unit's text, cut to QUOTE chars, with writing and offsets to jump to), the
counts, the strength and the method. Nothing is stored.
"""
import bisect
import re

from atlas_models import AtlasEntity, AtlasEvidence, AtlasMention
from services import atlas_store as store
from services.atlas import source
from services.atlas import text as T

SCOPES = ("parrafo", "escena", "capitulo")
SAY = {"parrafo": "párrafo", "escena": "escena", "capitulo": "capítulo"}
OPS = ("co", "prox", "seq", "aus", "expr")
QUOTE = 240
MAX_PASSAGES = 60
_WORD = re.compile(r"\S+")


def _groups(user, book):
    from services import atlas_coding

    return {g["key"]: g for g in atlas_coding.get_config(user, book).get("groups", [])}


def _members(user, book, operand, groups):
    """An operand -> (label, set of entity ids). «f:<key>» is a semantic family (a negative pseudo id: its places come from
    the crossing of services/atlas_families.py, not from mentions)."""
    if isinstance(operand, str) and operand.startswith("f:"):
        from services import atlas_families

        fams = atlas_families.families_of(user.id, book.id)
        pid = atlas_families.pseudo_id(fams, operand[2:])
        if pid is None:
            raise store.AtlasError("Esa familia no existe.", 404)
        return f"familia «{fams[-pid - 1]['label']}»", {pid}
    if isinstance(operand, str) and operand.startswith("g:"):
        g = groups.get(operand[2:])
        if not g or g.get("type") != "fichas":
            raise store.AtlasError("Ese grupo de fichas no existe.", 404)
        return f"grupo «{g['label']}»", {int(x) for x in g.get("members", [])}
    e = store.entity_row(user, book, operand)
    return f"«{e.name}»", {e.id}


def _writing_filter(user, book, data, groups):
    key = store.pick(data, "writings")
    if not key:
        return None
    g = groups.get(str(key)[2:] if str(key).startswith("g:") else str(key))
    if not g or g.get("type") != "escritos":
        raise store.AtlasError("Ese grupo de escritos no existe.", 404)
    return {int(x) for x in g.get("members", [])}


def _places(book_id, ids, writings):
    """{writing_id: sorted [(start, end, entity_id)]} for these cards (mentions and anchored quotes)."""
    out = {}
    q = AtlasMention.query.filter(AtlasMention.book_id == book_id, AtlasMention.entity_id.in_(list(ids) or [0]))
    for m in q.all():
        if writings is None or m.writing_id in writings:
            out.setdefault(m.writing_id, []).append((m.start_pos, m.end_pos, m.entity_id))
    q = AtlasEvidence.query.filter(AtlasEvidence.book_id == book_id, AtlasEvidence.entity_id.in_(list(ids) or [0]),
                                   AtlasEvidence.writing_id.isnot(None))
    for ev in q.all():
        if writings is None or ev.writing_id in writings:
            lst = out.setdefault(ev.writing_id, [])
            if not any(s <= ev.start_pos < e for s, e, x in lst if x == ev.entity_id):  # the same place counts once
                lst.append((ev.start_pos, ev.end_pos, ev.entity_id))
    for lst in out.values():
        lst.sort()
    return out


def _with_families(user, book, places, ids, chapters, writings):
    """Add the places of the families among `ids` (negative pseudo ids) to `places`."""
    neg = [i for i in ids if i < 0]
    if neg:
        from services import atlas_families

        for wid, lst in atlas_families.places_for(user, book, chapters, neg).items():
            if writings is None or wid in writings:
                places.setdefault(wid, []).extend(lst)
                places[wid].sort()
    return places


def _units(text, scope):
    if scope == "capitulo":
        return [(0, len(text))]
    if scope == "escena":
        return T.scenes(text) or [(0, len(text))]
    spans, at = [], 0
    for line in text.split("\n"):
        if line.strip():
            spans.append((at, at + len(line)))
        at += len(line) + 1
    return spans


def _passage(ch, s, e, note=None):
    text = ch["text"]
    q = text[s:e].strip()
    return {"writingId": ch["writing_id"], "chapter": ch["index"] + 1, "title": ch["title"], "start": s, "end": e,
            "quote": q if len(q) <= QUOTE else q[:QUOTE - 1] + "…", **({"note": note} if note else {})}


def run(user, book, data):
    op = store.pick(data, "op", default="co")
    if op not in OPS:
        raise store.AtlasError("La consulta no es válida: co, prox, seq, aus o expr.")
    scope = store.pick(data, "scope", default="parrafo")
    if scope not in SCOPES:
        raise store.AtlasError("El ámbito no es válido: parrafo, escena o capitulo.")
    groups = _groups(user, book)
    writings = _writing_filter(user, book, data, groups)
    chapters = [c for c in source.read_book(user.id, book.id, with_text=True)["chapters"] if writings is None or c["writing_id"] in writings]
    if op == "expr":
        return _expr(user, book, data, scope, chapters, groups, writings)
    la, a = _members(user, book, store.pick(data, "a"), groups)
    lb, b = _members(user, book, store.pick(data, "b"), groups)
    places = _with_families(user, book, _places(book.id, a | b, writings), a | b, chapters, writings)
    if op == "prox":
        return _prox(data, chapters, places, a, b, la, lb)
    ua, ub, first_a, first_b, units = set(), set(), {}, {}, {}
    for ch in chapters:
        lst = places.get(ch["writing_id"], [])
        if not lst:
            continue
        spans = _units(ch["text"], scope)
        for s, e, eid in lst:
            u = T.unit_of(spans, s)
            if u < 0:
                continue
            key = (ch["writing_id"], u)
            units[key] = (ch, spans[u])
            if eid in a:
                ua.add(key)
                first_a[key] = min(first_a.get(key, s), s)
            if eid in b:
                ub.add(key)
                first_b[key] = min(first_b.get(key, s), s)
    both = ua & ub
    order = sorted(units, key=lambda k: (next(i for i, c in enumerate(chapters) if c["writing_id"] == k[0]), k[1]))
    if op == "co":
        hit = [k for k in order if k in both]
        denom = len(ua) + len(ub) - len(both)
        strength = len(both) / denom if denom else 0.0
        rule = f"{la} y {lb} en el mismo {SAY[scope]}: n∩ / (nA + nB − n∩) = {len(both)} / ({len(ua)} + {len(ub)} − {len(both)})"
    elif op == "seq":
        hit = [k for k in order if k in both and first_a[k] < first_b[k]]
        strength = len(hit) / len(both) if both else 0.0
        rule = f"{la} antes que {lb} dentro del mismo {SAY[scope]}: {len(hit)} de {len(both)} {SAY[scope]}s donde están los dos"
    else:  # aus
        hit = [k for k in order if k in ua and k not in ub]
        strength = len(hit) / len(ua) if ua else 0.0
        rule = f"{la} sin {lb} en el mismo {SAY[scope]}: {len(hit)} de {len(ua)} {SAY[scope]}s de {la}"
    return {"op": op, "scope": scope, "a": la, "b": lb, "method": "regla", "rule": rule, "strength": round(strength, 3),
            "counts": {"a": len(ua), "b": len(ub), "both": len(both), "hits": len(hit)},
            "passages": [_passage(units[k][0], *units[k][1]) for k in hit[:MAX_PASSAGES]]}


def _prox(data, chapters, places, a, b, la, lb):
    n = store._int(store.pick(data, "distance", default=30), "la distancia", allow_none=False)
    if not 1 <= n <= 500:
        raise store.AtlasError("La distancia va de 1 a 500 palabras.")
    pairs, na, nb = [], 0, 0
    for ch in chapters:
        lst = places.get(ch["writing_id"], [])
        if not lst:
            continue
        starts = [m.start() for m in _WORD.finditer(ch["text"])]
        wi = lambda pos: bisect.bisect_right(starts, pos)  # noqa: E731 - word index of a position
        pa = [(s, e) for s, e, x in lst if x in a]
        pb = [(s, e) for s, e, x in lst if x in b]
        na, nb = na + len(pa), nb + len(pb)
        for s1, e1 in pa:
            best = None
            for s2, e2 in pb:
                if (s1, e1) == (s2, e2):
                    continue
                d = abs(wi(s2) - wi(s1)) - 1 if s2 != s1 else 0
                if d <= n and (best is None or d < best[0]):
                    best = (max(0, d), s2, e2)
            if best:
                d, s2, e2 = best
                lo, hi = min(s1, s2), max(e1, e2)
                p = _passage(ch, max(0, lo - 40), min(len(ch["text"]), hi + 40), note=f"a {d} palabra{'s' if d != 1 else ''}")
                p["strength"] = round(1 - d / (n + 1), 3)
                pairs.append(p)
    pairs.sort(key=lambda p: -p["strength"])
    base = min(na, nb)
    return {"op": "prox", "scope": f"{n} palabras", "a": la, "b": lb, "method": "regla",
            "rule": f"{la} a {n} palabras o menos de {lb}: pares hallados / min(lugares de A, lugares de B) = {len(pairs)} / {base}",
            "strength": round(len(pairs) / base, 3) if base else 0.0,
            "counts": {"a": na, "b": nb, "both": len(pairs), "hits": len(pairs)}, "passages": pairs[:MAX_PASSAGES]}


def _expr(user, book, data, scope, chapters, groups, writings):
    terms = store.pick(data, "terms") or []
    if not isinstance(terms, list) or not terms or len(terms) > 8:
        raise store.AtlasError("Una expresión lleva de 1 a 8 términos.")
    sets, labels = [], []
    for i, t in enumerate(terms):
        if not isinstance(t, dict):
            raise store.AtlasError("Un término no es válido.")
        join = "Y" if i == 0 else str(t.get("join", "Y")).upper()
        if join not in ("Y", "O", "NO"):
            raise store.AtlasError("Los términos se unen con Y, O o NO.")
        label, ids = _members(user, book, t.get("id"), groups)
        sets.append((join, ids))
        labels.append(label if i == 0 else f"{join} {label}")
    all_ids = set().union(*[ids for _j, ids in sets])
    places = _with_families(user, book, _places(book.id, all_ids, writings), all_ids, chapters, writings)
    units, present = {}, {}
    for ch in chapters:
        spans = _units(ch["text"], scope)
        for s, _e, eid in places.get(ch["writing_id"], []):
            u = T.unit_of(spans, s)
            if u >= 0:
                key = (ch["writing_id"], u)
                units[key] = (ch, spans[u])
                present.setdefault(key, set()).add(eid)
    result = None
    for join, ids in sets:
        here = {k for k, have in present.items() if have & ids}
        if result is None:
            result = here
        elif join == "Y":
            result &= here
        elif join == "O":
            result |= here
        else:
            result -= here
    order = sorted(result or [], key=lambda k: (next(i for i, c in enumerate(chapters) if c["writing_id"] == k[0]), k[1]))
    return {"op": "expr", "scope": scope, "expression": " ".join(labels), "method": "regla",
            "rule": f"{SAY[scope]}s donde se cumple «{' '.join(labels)}» (Y = las dos, O = alguna, NO = sin): {len(order)} de {len(present)} con algún término",
            "strength": round(len(order) / len(present), 3) if present else 0.0,
            "counts": {"units": len(present), "hits": len(order)},
            "passages": [_passage(units[k][0], *units[k][1]) for k in order[:MAX_PASSAGES]]}


def places_by_writing(book_id, ids=None):
    """{entity_id: {writing_id: places}}: the one count every view uses (Ficha, Huella, Tabla, Mapa de peso). A place is
    a mention (rule) or a passage the author anchored; an anchored passage that holds a mention of the same card counts once."""
    from models import db

    mq = db.session.query(AtlasMention.entity_id, AtlasMention.writing_id, AtlasMention.start_pos).filter(AtlasMention.book_id == book_id)
    eq = (db.session.query(AtlasEvidence.entity_id, AtlasEvidence.writing_id, AtlasEvidence.start_pos, AtlasEvidence.end_pos)
          .filter(AtlasEvidence.book_id == book_id, AtlasEvidence.entity_id.isnot(None), AtlasEvidence.writing_id.isnot(None)))
    if ids is not None:
        mq = mq.filter(AtlasMention.entity_id.in_(list(ids) or [0]))
        eq = eq.filter(AtlasEvidence.entity_id.in_(list(ids) or [0]))
    starts = {}
    for eid, wid, s in mq.all():
        starts.setdefault((eid, wid), []).append(s)
    out = {}
    for (eid, wid), lst in starts.items():
        out.setdefault(eid, {})[wid] = len(lst)
    for eid, wid, s, e in eq.all():
        if not any(s <= p < e for p in starts.get((eid, wid), ())):
            out.setdefault(eid, {})[wid] = out.get(eid, {}).get(wid, 0) + 1
    return out


def metrics(book_id, ids, of):
    """Enraizamiento and densidad per card (two + two grouped queries).
    enraizamiento = mentions (rule) + anchored quotes (author) that are not on a mention's place (a place counts once);
    writings = writings with either; densidad = distinct cards joined by a relation the author wrote or confirmed;
    densidadTotal = the same counting the Atlas's unconfirmed proposals too."""
    from atlas_models import AtlasRelation
    from models import db

    out = {}
    if not ids:
        return out
    places = {}
    for eid, wid, s in (db.session.query(AtlasMention.entity_id, AtlasMention.writing_id, AtlasMention.start_pos)
                        .filter(AtlasMention.book_id == book_id, AtlasMention.entity_id.in_(ids)).all()):
        places.setdefault(eid, set()).add((wid, s))
    mentions = {eid: len(p) for eid, p in places.items()}
    anchored = {}
    for eid, wid, s, e in (db.session.query(AtlasEvidence.entity_id, AtlasEvidence.writing_id, AtlasEvidence.start_pos, AtlasEvidence.end_pos)
                           .filter(AtlasEvidence.book_id == book_id, AtlasEvidence.entity_id.in_(ids), AtlasEvidence.writing_id.isnot(None)).all()):
        anchored[eid] = anchored.get(eid, 0) + 1
        if not any(w == wid and s <= p < e for w, p in places.get(eid, ())):
            places.setdefault(eid, set()).add((wid, s))
    links, links_all = {}, {}
    for src, dst, origin in db.session.query(AtlasRelation.source_id, AtlasRelation.target_id, AtlasRelation.origin).filter(
            AtlasRelation.book_id == book_id, (AtlasRelation.source_id.in_(ids)) | (AtlasRelation.target_id.in_(ids))).all():
        for x, y in ((src, dst), (dst, src)):
            links_all.setdefault(x, set()).add(y)
            if origin != "generated_unconfirmed":
                links.setdefault(x, set()).add(y)
    for eid in ids:
        p = places.get(eid, set())
        out[eid] = {"mentions": mentions.get(eid, 0), "anchored": anchored.get(eid, 0), "grounded": len(p),
                    "writings": len({w for w, _s in p}), "of": of, "density": len(links.get(eid, ())),
                    "densityAll": len(links_all.get(eid, ()))}
    return out
