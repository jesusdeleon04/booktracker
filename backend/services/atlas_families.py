"""Atlas narrativo · semantic families in the local engine (10 Dec 2026). No Gemini, no network, no API key.

A family is the author's own datum, kept in the book's menus (`studio_books.extra["atlas"]["families"]`: no migration, logged and
undoable like the groups and the rules): a canonical term, its variants, the terms of its semantic field, words to leave out, and
the cards (any kind: themes, symbols, characters…) and groups of cards it belongs to. The engine never writes it, and it never
writes a card: associating a family leaves `locked`, `author_fields`, notes and attrs of the card as they are.

What the engine does with them (rules and a light stemmer, services/atlas/semantic.py):

* the crossing: every place of the text where a word of the family appears — `termino_texto` (what the passage says),
  `familia` / `termino_canonico`, `tipo_coincidencia` (`exacta` | `variante_morfologica` | `campo_semantico`) and the exact quote
  (`cita`, with offsets that cut it out of the writing);
* the threshold: terms that are too short, empty words and connectors are ignored; a field term counts only in a paragraph with
  at least MIN_FIELD_TERMS different terms of the family, and a field term that fills a third of a long book is a connector;
* the views: Huella (a row per family, per chapter), Resonancias (arcs of a family that comes back after chapters without it),
  Relaciones (an unconfirmed `coaparece` relation + a finding `familia_relacion` between cards that share a family, or a card named
  in at least MIN_TOGETHER paragraphs where another card's family speaks) and Consultas (`f:<key>` as an operand);
* everything inferred is born `generated_unconfirmed`, method regla; «Aceptar» goes through the same store functions as any
  finding (a confirmed relation, logged). A family finding never removes what the author wrote.
"""
import json
from collections import OrderedDict, defaultdict

from atlas_models import AtlasAlias, AtlasEntity, AtlasMention, AtlasRelation
from models import db
from services import atlas_store as store
from services.atlas import reconcile, source
from services.atlas import semantic as S
from services.atlas import text as T
from services.atlas.themes import STOP

CODE_RELATION, CODE_FOOTPRINT = "familia_relacion", "familia_huella"
CODES = [CODE_RELATION, CODE_FOOTPRINT]
MAX_FAMILIES = 60
MAX_TERMS = 40
MIN_PLACES = 2          # surviving places for a family to propose anything
MIN_TOGETHER = 2        # paragraphs where a card is named and another card's family speaks
MAX_FAMILY_RELATIONS = 60
MAX_FINDINGS = 25
QUOTES = 3
SAMPLE = 3              # quotes per term in the payload
MAX_HITS = 400
LABEL_PREFIX = "familia «"
ORIGIN, METHOD = "generated_unconfirmed", "regla"
RULE = (f"tus familias (término canónico, variantes y campo) contra el texto por reglas y raíz léxica: exacta = el término canónico; "
        f"variante morfológica = una variante tuya o una palabra de su misma raíz (mínimo {S.MIN_STEM} letras); campo semántico = un "
        f"término de tu campo, que solo cuenta en un párrafo con {S.MIN_FIELD_TERMS} o más términos distintos de la familia y si no "
        f"llena más del {int(S.DF_MAX * 100)} % de los párrafos. Palabras vacías, conectores y términos de menos de {S.MIN_TERM} letras "
        f"se ignoran. Nada sale de tu equipo: sin modelo ni API.")
_CACHE = OrderedDict()


# ── the author's families ───────────────────────────────────────────────────


def _cfg(user_id, book_id):
    from services import atlas_coding

    return list(atlas_coding.read_atlas(user_id, book_id).get("families") or [])


def clean_families(user, book, items, groups=()):
    """The author's list, checked: a canonical term each, lists of terms, cards and groups of this book. Always author_written.
    `groups` are the book's groups as they will be saved (so a family can name a group created in the same request)."""
    from services import atlas_coding

    if not isinstance(items, list) or len(items) > MAX_FAMILIES:
        raise store.AtlasError(f"Caben hasta {MAX_FAMILIES} familias.")
    cards = {e.id for e in AtlasEntity.query.filter_by(book_id=book.id).all()}
    group_keys = {g.get("key") for g in groups if g.get("type") == "fichas"}
    out, seen = [], set()
    for it in items:
        if not isinstance(it, dict):
            raise store.AtlasError("Una familia no es válida.")
        canonical = store._text(it.get("canonical") or it.get("label"), "el término canónico", 60, required=True)
        label = store._text(it.get("label"), "el nombre de la familia", 60) or canonical
        k = atlas_coding._key(it.get("key"), label)
        if k in seen:
            raise store.AtlasError(f"Hay dos familias con el mismo nombre: «{label}».")
        seen.add(k)
        ids = [int(x) for x in (it.get("entities") or []) if str(x).isdigit() and int(x) in cards]
        out.append({"key": k, "label": label, "canonical": canonical,
                    "variants": S.normalize_terms(it.get("variants"), MAX_TERMS),
                    "field": S.normalize_terms(it.get("field"), MAX_TERMS),
                    "exclude": S.normalize_terms(it.get("exclude"), MAX_TERMS),
                    "entities": list(dict.fromkeys(ids)),
                    "groups": [g for g in dict.fromkeys(it.get("groups") or []) if g in group_keys],
                    "note": store._text(it.get("note"), "la nota", 500) or "",
                    "hidden": bool(it.get("hidden")), "origin": "author_written"})
    return out


def families_of(user_id, book_id):
    return [f for f in _cfg(user_id, book_id) if not f.get("hidden")]


def card_ids(fam, groups):
    """The cards a family belongs to: the ones she picked plus the members of the groups of cards she picked."""
    ids = {int(x) for x in fam.get("entities") or []}
    for g in groups:
        if g.get("key") in (fam.get("groups") or []) and g.get("type") == "fichas":
            ids |= {int(x) for x in g.get("members") or []}
    return sorted(ids)


def pseudo_id(families, key):
    """Consultas: a family is an operand with a negative id (so it never meets a card's)."""
    for i, f in enumerate(families):
        if f["key"] == key:
            return -(i + 1)
    return None


# ── the crossing ────────────────────────────────────────────────────────────


def _analysis_key(families, chapters):
    cfg = json.dumps([{k: v for k, v in f.items() if k not in ("note", "entities", "groups", "origin")} for f in families], sort_keys=True)
    return (T.content_hash(cfg), tuple((c["writing_id"], c["hash"]) for c in chapters))


def analyze_book(user_id, book_id, book=None, families=None):
    """{family key: result}: every surviving place of each family in the text, counted per chapter, with its words and quotes.
    Computed on demand (cached by the families and the text), never stored: the findings and relations are what is stored."""
    families = families_of(user_id, book_id) if families is None else [f for f in families if not f.get("hidden")]
    if not families:
        return {}
    book = book or source.read_book(user_id, book_id, with_text=True)
    chapters = book["chapters"]
    ckey = (book_id,) + _analysis_key(families, chapters)
    if ckey in _CACHE:
        _CACHE.move_to_end(ckey)
        return _CACHE[ckey]
    out = _analyze(families, chapters)
    _CACHE[ckey] = out
    while len(_CACHE) > 8:
        _CACHE.popitem(last=False)
    return out


def _analyze(families, chapters):
    matcher = S.FamilyMatcher(families)
    fam_by_key = {f["key"]: f for f in families}
    per = {}  # (family, wid, unit) -> [hit]
    spans_of, units_total = {}, 0
    for ch in chapters:
        text = ch["text"]
        if not text.strip():
            continue
        seg = T.segment(text, poem=ch["poem"])
        paras, sents = seg["paragraphs"] or [(0, len(text))], seg["sentences"]
        spans_of[ch["writing_id"]] = (paras, sents)
        units_total += len(paras)
        folded = T.fold(text)
        for h in matcher.find(text, folded):
            u = T.unit_of(paras, h["start"])
            if u < 0:
                continue
            h["surface"] = folded[h["start"]:h["end"]]
            h["wid"], h["unit"], h["ch"] = ch["writing_id"], u, ch
            per.setdefault((h["family"], ch["writing_id"], u), []).append(h)
    # connectors: a field term that fills a large share of a long book is not a field
    trivial = defaultdict(dict)
    if units_total >= S.DF_MIN_UNITS:
        seen = defaultdict(set)
        for (fam, wid, u), hits in per.items():
            for h in hits:
                if h["type"] == "campo_semantico":
                    seen[(fam, h["key"])].add((wid, u))
        for (fam, key), units in seen.items():
            share = len(units) / units_total
            if share > S.DF_MAX:
                trivial[fam][key] = round(share * 100)
    results = {}
    index = {c["writing_id"]: i for i, c in enumerate(chapters)}
    for f in families:
        results[f["key"]] = {"key": f["key"], "label": f["label"], "canonical": f["canonical"], "hits": [], "lone": 0,
                             "counts": [0] * len(chapters), "paragraphs": set(), "ignored": [], "discarded": []}
        _, ignored = S.family_terms(f)
        results[f["key"]]["ignored"] = [{"term": t, "reason": r} for t, r in ignored]
    for (fam, wid, u), hits in sorted(per.items(), key=lambda kv: (index[kv[0][1]], kv[0][2], kv[0][0])):
        res = results[fam]
        hits = [h for h in hits if not (h["type"] == "campo_semantico" and h["key"] in trivial[fam])]
        distinct = {h["key"] for h in hits}
        keep = []
        for h in hits:
            if h["type"] == "campo_semantico" and len(distinct) < S.MIN_FIELD_TERMS:
                res["lone"] += 1  # a lone field term: the connector the threshold is there to leave out
                continue
            keep.append(h)
        for h in keep:
            ch = h["ch"]
            paras, sents = spans_of[wid]
            qs, qe = S.cut_quote(ch["text"], h["start"], h["end"], sents)
            fobj = fam_by_key[fam]
            res["hits"].append({"familia": fobj["label"], "familiaKey": fam, "termino_canonico": fobj["canonical"],
                                "termino_texto": ch["text"][h["start"]:h["end"]], "tipo_coincidencia": h["type"], "declarada": h["declared"],
                                "writingId": wid, "chapter": ch["index"] + 1, "title": ch["title"], "start": h["start"], "end": h["end"],
                                "cita": ch["text"][qs:qe], "citaStart": qs, "citaEnd": qe, "unit": u, "key": h["key"],
                                "origin": ORIGIN, "method": METHOD})
            res["counts"][index[wid]] += 1
            res["paragraphs"].add((wid, u))
    for fam, res in results.items():
        res["discarded"] = [{"term": k, "reason": f"conector: aparece en el {pct} % de los párrafos"} for k, pct in sorted(trivial[fam].items())]
        res["places"] = len(res["hits"])
        res["paragraphCount"] = len(res["paragraphs"])
        res["writings"] = sum(1 for n in res["counts"] if n)
        res["proposes"] = res["places"] >= MIN_PLACES and res["paragraphCount"] >= MIN_PLACES
        res["terms"] = _terms(res["hits"])
    return results


def _terms(hits):
    """The words of the family that showed up: each as it stands in the passage, its type, how many times, sample quotes."""
    by = {}
    for h in hits:
        k = (T.fold_key(h["termino_texto"]), h["tipo_coincidencia"])
        d = by.setdefault(k, {"termino_texto": h["termino_texto"], "tipo_coincidencia": h["tipo_coincidencia"], "declarada": h["declarada"],
                              "count": 0, "quotes": []})
        d["count"] += 1
        if len(d["quotes"]) < SAMPLE:
            d["quotes"].append({"cita": h["cita"], "writingId": h["writingId"], "chapter": h["chapter"], "start": h["start"], "end": h["end"],
                                "citaStart": h["citaStart"], "citaEnd": h["citaEnd"]})
    return sorted(by.values(), key=lambda d: (S._RANK[d["tipo_coincidencia"]], -d["count"], d["termino_texto"].lower()))


def public(res, families, cards=None, groups=()):
    """One family result as the API serves it (hits capped; the sample quotes live in each term)."""
    f = next((x for x in families if x["key"] == res["key"]), {})
    return {"key": res["key"], "label": res["label"], "canonical": res["canonical"], "variants": f.get("variants", []),
            "field": f.get("field", []), "exclude": f.get("exclude", []), "entities": f.get("entities", []), "groups": f.get("groups", []),
            "note": f.get("note", ""), "cardIds": card_ids(f, groups) if f else [], "origin": ORIGIN, "method": METHOD,
            "places": res["places"], "paragraphs": res["paragraphCount"], "writings": res["writings"], "counts": res["counts"],
            "proposes": res["proposes"], "lone": res["lone"], "terms": res["terms"], "ignored": res["ignored"], "discarded": res["discarded"],
            "hits": res["hits"][:MAX_HITS]}


def payload(user, book):
    from services import atlas_coding

    families = families_of(user.id, book.id)
    groups = atlas_coding.get_config(user, book).get("groups", [])
    book_text = source.read_book(user.id, book.id, with_text=True)
    analysis = analyze_book(user.id, book.id, book_text, families)
    return {"families": [public(analysis[f["key"]], families, groups=groups) for f in families if f["key"] in analysis],
            "chapters": [{"writingId": c["writing_id"], "title": c["title"], "number": i + 1} for i, c in enumerate(book_text["chapters"])],
            "rule": RULE, "method": METHOD, "origin": ORIGIN,
            "thresholds": {"minStem": S.MIN_STEM, "minFieldTerms": S.MIN_FIELD_TERMS, "dfMax": S.DF_MAX, "minPlaces": MIN_PLACES,
                           "minTogether": MIN_TOGETHER}}


# ── the views ───────────────────────────────────────────────────────────────


def footprint_rows(user_id, book_id, n_chapters):
    """Huella: one row per family — per chapter, the places where its words appear, with the words and sample quotes."""
    families = families_of(user_id, book_id)
    if not families:
        return []
    analysis = analyze_book(user_id, book_id, None, families)
    from services import atlas_coding

    groups = atlas_coding.read_atlas(user_id, book_id).get("groups", [])
    names = {e.id: e.name for e in AtlasEntity.query.filter_by(book_id=book_id).all()}
    rows = []
    for f in families:
        r = analysis.get(f["key"])
        if r is None or not r["places"]:
            continue
        rows.append({"key": f["key"], "label": f["label"], "canonical": f["canonical"], "counts": list(r["counts"]) + [0] * (n_chapters - len(r["counts"])),
                     "total": r["places"], "cards": [{"id": i, "name": names[i]} for i in card_ids(f, groups) if i in names],
                     "terms": [{k: v for k, v in t.items() if k != "quotes"} for t in r["terms"][:12]],
                     "quotes": [q for t in r["terms"] for q in t["quotes"][:1]][:QUOTES], "origin": ORIGIN, "method": METHOD})
    return rows


def resonance_arcs(user_id, book_id, chapters, min_gap, kinds=None, origin=None):
    """Resonancias: arcs of a family that comes back after chapters without it (the same rule as for a card)."""
    from services.atlas import network

    if origin not in (None, "generated_unconfirmed") or (kinds and "familia" not in kinds):
        return []
    families = families_of(user_id, book_id)
    if not families:
        return []
    analysis = analyze_book(user_id, book_id, None, families)
    presence = {"f:" + k: {"kind": "familia", "origin": ORIGIN, "counts": r["counts"]} for k, r in analysis.items() if r["places"]}
    arcs = network.resonances([{"index": c["index"], "words": c["words"]} for c in chapters], presence, min_gap=min_gap)
    col = {c["index"]: i for i, c in enumerate(chapters)}
    by_pos = {i: c["writing_id"] for i, c in enumerate(chapters)}
    for a in arcs:
        key = a["entity"][2:]
        r = analysis[key]
        a["entity"], a["familyKey"], a["name"], a["method"] = None, key, r["label"], METHOD
        a["terms"] = [{"termino_texto": t["termino_texto"], "tipo_coincidencia": t["tipo_coincidencia"], "count": t["count"]} for t in r["terms"][:6]]
        for side, pos in (("fromQuote", a["from"]), ("toQuote", a["to"])):
            h = next((x for x in r["hits"] if x["writingId"] == by_pos.get(pos)), None)
            a[side] = {"cita": h["cita"], "termino_texto": h["termino_texto"], "tipo_coincidencia": h["tipo_coincidencia"], "writingId": h["writingId"],
                       "start": h["start"], "end": h["end"], "citaStart": h["citaStart"], "citaEnd": h["citaEnd"]} if h else None
    return arcs


def places_for(user, book, chapters, ids):
    """Consultas: {writing_id: [(start, end, pseudo id)]} for the families asked (negative ids)."""
    families = families_of(user.id, book.id)
    analysis = analyze_book(user.id, book.id, {"chapters": chapters}, families)
    out = defaultdict(list)
    for i in ids:
        fam = families[-i - 1] if 0 <= -i - 1 < len(families) else None
        if fam is None or fam["key"] not in analysis:
            continue
        for h in analysis[fam["key"]]["hits"]:
            out[h["writingId"]].append((h["start"], h["end"], i))
    for v in out.values():
        v.sort()
    return out


# ── findings and relations (what goes to the tray) ──────────────────────────


def _ev(h):
    return {"kind": "texto", "writingId": h["writingId"], "start": h["citaStart"], "end": h["citaEnd"], "quote": h["cita"],
            "termino_texto": h["termino_texto"], "tipo_coincidencia": h["tipo_coincidencia"], "familia": h["familia"],
            "termino_canonico": h["termino_canonico"], "chapter": h["chapter"], "palabra": [h["start"], h["end"]]}


def _spread(hits, n=QUOTES):
    """Up to n hits from different paragraphs, in reading order: the quotes that hold a proposal up."""
    seen, out = set(), []
    for h in hits:
        k = (h["writingId"], h["unit"])
        if k not in seen:
            seen.add(k)
            out.append(h)
        if len(out) >= n:
            break
    return out


def _version(book, wid):
    return next((c["version"] for c in book["chapters"] if c["writing_id"] == wid), 1)


def sync(user, book, run_id=None, book_text=None):
    """Make the family proposals match the text now: findings `familia_relacion` and `familia_huella`, and the unconfirmed
    `coaparece` relations behind the first. Dismissed ones stay away; the author's own relations and cards are never touched."""
    from services import atlas_graph, atlas_query

    families = families_of(user.id, book.id)
    stats = {"familias": len(families), "relaciones": 0, "huella": 0, "sin_umbral": 0}
    proposals, wanted_rel, rel_quotes = [], {}, []
    if families:
        book_text = book_text or source.read_book(user.id, book.id, with_text=True)
        analysis = analyze_book(user.id, book.id, book_text, families)
        groups = [g for g in (_cfg_groups(user.id, book.id))]
        ents = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book.id).all()}
        member = {f["key"]: [i for i in card_ids(f, groups) if i in ents] for f in families}
        live = {k: r for k, r in analysis.items() if r["proposes"]}
        stats["sin_umbral"] = len(analysis) - len(live)
        related = {frozenset((r.source_id, r.target_id)) for r in AtlasRelation.query.filter_by(book_id=book.id).all()
                   if not (r.origin == "generated_unconfirmed" and (r.label or "").startswith(LABEL_PREFIX))}
        cards = {i for ids in member.values() for i in ids}
        mentions = defaultdict(list)  # (wid) -> [(start, end, entity)] of the cards that are not in any family too
        for m in AtlasMention.query.filter_by(book_id=book.id).all():
            mentions[m.writing_id].append((m.start_pos, m.end_pos, m.entity_id))
        pairs = {}
        for f in families:
            r = live.get(f["key"])
            ids = member[f["key"]]
            if r is None or not ids:
                continue
            first = _spread(r["hits"])
            # (1) two cards of the same family
            for i, a in enumerate(ids):
                for b in ids[i + 1:]:
                    pairs.setdefault((a, b, f["key"]), (first, "las dos fichas son de tu familia", len(r["hits"])))
            # (2) another card named in paragraphs where this family speaks
            hit_units = defaultdict(list)
            for h in r["hits"]:
                hit_units[(h["writingId"], h["unit"])].append(h)
            para = {}
            for ch in book_text["chapters"]:
                para[ch["writing_id"]] = T.segment(ch["text"], poem=ch["poem"])["paragraphs"] or [(0, len(ch["text"]))]
            together = defaultdict(set)
            for (wid, u), hs in hit_units.items():
                spans = para.get(wid) or []
                for s, _e, eid in mentions.get(wid, ()):
                    if eid not in ents or eid in ids or ents[eid].kind in ("nota", "sin_asignar"):
                        continue
                    if T.unit_of(spans, s) == u:
                        together[eid].add((wid, u))
            for eid, units in sorted(together.items(), key=lambda kv: (-len(kv[1]), kv[0]))[:5]:
                if len(units) < MIN_TOGETHER:
                    continue
                hs = [h for u in sorted(units, key=lambda x: (next(i for i, c in enumerate(book_text["chapters"]) if c["writing_id"] == x[0]), x[1]))
                      for h in hit_units[u][:1]]
                for b in ids:
                    pairs.setdefault((eid, b, f["key"]), (_spread(hs), f"«{ents[eid].name}» se nombra en {len(units)} párrafos donde habla la familia", len(hs)))
        done_rel = set()
        for (a, b, fk), (hits, why, n) in sorted(pairs.items(), key=lambda kv: (-kv[1][2], kv[0])):
            src, dst = min(a, b), max(a, b)
            if frozenset((src, dst)) in related or len(proposals) >= MAX_FINDINGS or not hits:
                continue
            fam = next(f for f in families if f["key"] == fk)
            fp = reconcile.fingerprint(CODE_RELATION, src, dst, fk)
            words = ", ".join(f"«{h['termino_texto']}» ({h['tipo_coincidencia'].replace('_', ' ')})" for h in hits)
            proposals.append({"code": CODE_RELATION, "severity": "sugerencia", "method": METHOD, "area": "relaciones",
                              "message": f"«{ents[src].name}» y «{ents[dst].name}» se acercan por tu familia «{fam['label']}»: {why}. "
                                         f"Palabras que aparecen: {words}. ¿Hay una relación entre ellos?",
                              "entity_ids": [src, dst], "evidence": [_ev(h) for h in hits], "fingerprint": fp})
            if (src, dst) not in done_rel and len(done_rel) < MAX_FAMILY_RELATIONS:
                done_rel.add((src, dst))
                wanted_rel[(src, dst)] = (fam["label"], hits[0], book_text)
        # Huella: chapters where the family speaks and the card it belongs to is not named
        own = atlas_query.places_by_writing(book.id, list(cards)) if cards else {}
        order = {c["writing_id"]: i for i, c in enumerate(book_text["chapters"])}
        for f in families:
            r = live.get(f["key"])
            if r is None:
                continue
            for eid in member[f["key"]]:
                absent = [wid for wid, i in sorted(order.items(), key=lambda kv: kv[1]) if r["counts"][i] and not own.get(eid, {}).get(wid)]
                if not absent:
                    continue
                hs = [next(h for h in r["hits"] if h["writingId"] == wid) for wid in absent[:QUOTES]]
                chs = ", ".join(str(order[w] + 1) for w in absent[:6])
                proposals.append({"code": CODE_FOOTPRINT, "severity": "dato", "method": METHOD, "area": "huella",
                                  "message": f"La familia «{f['label']}» habla en {'el capítulo' if len(absent) == 1 else 'los capítulos'} {chs}"
                                             f"{'…' if len(absent) > 6 else ''} donde «{ents[eid].name}» no se nombra: "
                                             + ", ".join(f"«{h['termino_texto']}»" for h in hs) + ".",
                                  "entity_ids": [eid], "evidence": [_ev(h) for h in hs],
                                  "fingerprint": reconcile.fingerprint(CODE_FOOTPRINT, eid, f["key"])})
    proposals = proposals[:MAX_FINDINGS * 2]
    stats["relaciones"] = sum(1 for p in proposals if p["code"] == CODE_RELATION)
    stats["huella"] = sum(1 for p in proposals if p["code"] == CODE_FOOTPRINT)
    reconcile.sync_findings(user.id, book.id, CODES, proposals, run_id)
    _sync_relations(user, book, wanted_rel, run_id, atlas_graph)
    db.session.commit()
    return stats


def _cfg_groups(user_id, book_id):
    from services import atlas_coding

    return atlas_coding.read_atlas(user_id, book_id).get("groups", [])


def _sync_relations(user, book, wanted, run_id, atlas_graph):
    """Unconfirmed `coaparece` relations (method regla, labelled with the family): created or refreshed over nothing the author
    touched, and withdrawn when the family no longer supports them. A relation the author edited or confirmed is hers."""
    existing = {(r.source_id, r.target_id, r.type): r for r in AtlasRelation.query.filter_by(book_id=book.id).all()
                if r.origin == "generated_unconfirmed" and r.method == METHOD and (r.label or "").startswith(LABEL_PREFIX)}
    quotes = []
    for (src, dst), (label, hit, book_text) in wanted.items():
        row = atlas_graph._engine_relation(user.id, book.id, src, dst, "coaparece", METHOD, 1.0, f"{LABEL_PREFIX}{label}»", run_id, existing)
        if row is not None:
            db.session.flush()
            quotes.append((row, {"writingId": hit["writingId"], "version": _version(book_text, hit["writingId"]), "start": hit["citaStart"],
                                 "end": hit["citaEnd"], "quote": hit["cita"]}))
    for row in existing.values():
        if store.engine_may_delete(row) and not (row.author_fields or []):
            db.session.delete(row)
    db.session.flush()
    atlas_graph._quote_engine_relations(user.id, book.id, quotes)


# ── a draft from a card (never saved) ───────────────────────────────────────

SUGGEST_MIN_PARAS = 2
SUGGEST_LIFT = 2.0
SUGGEST_MAX = 8


def suggest(user, book, entity_id):
    """A draft family for one card, from the book's own text: variants = the words that share the card's stem, field = the words
    that gather in the paragraphs where the card is named (at least SUGGEST_MIN_PARAS of them, twice as often there as in the
    rest of the book). Statistics on the corpus, no model: unconfirmed, nothing is stored until the author saves it."""
    e = store.entity_row(user, book, entity_id)
    book_text = source.read_book(user.id, book.id, with_text=True)
    chapters = book_text["chapters"]
    aliases = [a.form for a in AtlasAlias.query.filter_by(entity_id=e.id).all()]
    names = {w for x in AtlasEntity.query.filter_by(book_id=book.id).all() if x.kind in ("personaje", "lugar")
             for w in T.fold_key(x.name).split()}  # names of people and places gather everywhere: they are not a field
    own = defaultdict(set)
    for m in AtlasMention.query.filter_by(book_id=book.id, entity_id=e.id).all():
        own[m.writing_id].add(m.start_pos)
    base = S.stem(e.name) if " " not in e.name.strip() else None
    paragraphs_with, para_all, total_units, with_units = defaultdict(set), defaultdict(set), 0, 0
    surfaces, first_quote = defaultdict(set), {}
    for ch in chapters:
        if not ch["text"].strip():
            continue
        seg = T.segment(ch["text"], poem=ch["poem"])
        paras = seg["paragraphs"] or [(0, len(ch["text"]))]
        mine = {T.unit_of(paras, s) for s in own.get(ch["writing_id"], ())} - {-1}
        folded = T.fold(ch["text"])
        for u, (ps, pe) in enumerate(paras):
            total_units += 1
            here = u in mine
            with_units += here
            for m in S._WORD.finditer(folded, ps, pe):
                w = m.group(0)
                if len(w) < S.MIN_STEM or w in STOP or w in S.CONNECTORS or w in names:
                    continue
                key = (ch["writing_id"], u)
                para_all[w].add(key)
                if here:
                    paragraphs_with[w].add(key)
                if base and S.stem(w) == base and w != T.fold_key(e.name):
                    surfaces[w].add(ch["text"][m.start():m.end()].lower())
                first_quote.setdefault(w, (ch["writing_id"], ch["index"] + 1, m.start(), m.end(), ch["text"]))
    variants = sorted(surfaces, key=lambda w: -len(para_all[w]))[:SUGGEST_MAX]
    field = []
    if with_units:
        for w, units in paragraphs_with.items():
            if len(units) < SUGGEST_MIN_PARAS or w in surfaces:
                continue
            share_with, share_all = len(units) / with_units, len(para_all[w]) / max(1, total_units)
            if share_all > S.DF_MAX or share_with < SUGGEST_LIFT * share_all:
                continue
            field.append((len(units), round(share_with / max(share_all, 1e-9), 1), w))
    field.sort(key=lambda x: (-x[0], -x[1], x[2]))
    field = field[:SUGGEST_MAX]
    evidence = []
    for _n, lift, w in field:
        wid, chn, s, en, text = first_quote[w]
        spans = T.sentences(text)
        qs, qe = S.cut_quote(text, s, en, spans)
        evidence.append({"termino_texto": text[s:en], "tipo_coincidencia": "campo_semantico", "paragraphs": len(paragraphs_with[w]), "lift": lift,
                         "writingId": wid, "chapter": chn, "start": qs, "end": qe, "cita": text[qs:qe]})
    return {"draft": {"canonical": e.name, "label": e.name, "variants": list(dict.fromkeys(aliases + variants))[:MAX_TERMS],
                      "field": [e["termino_texto"].lower() for e in evidence], "exclude": [], "entities": [e.id], "groups": [], "note": ""},
            "evidence": evidence, "origin": ORIGIN, "method": "estadistica",
            "rule": (f"variantes: palabras del libro con la misma raíz que «{e.name}»; campo: palabras que están en {SUGGEST_MIN_PARAS} o más de los "
                     f"párrafos donde se nombra la ficha y al menos {SUGGEST_LIFT:g} veces más que en el resto del libro. Es un borrador "
                     f"sin confirmar: no se guarda hasta que lo guardes tú, y lo puedes editar."),
            "paragraphsWithCard": with_units, "saved": False}
