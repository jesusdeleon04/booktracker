"""Atlas narrativo · the dual chronology of a book (Fase 5, Bloque 2): what services/atlas/chronology.py needs, read
from the database, the milestones and order the reading proposes, and the findings it leaves.

Milestones (`hito`):
* the author's, or confirmed by the author;
* proposed by «Leer libro» (Bloque 2, rule): every sentence of prose (that holds none of the author's milestones) with a mark of time —«al día siguiente»,
  «tres meses después», «años antes», «en 1312», «mientras tanto»— becomes a milestone named
  «<chapter> · <the mark, as written>», unconfirmed, method `regla`, with the sentence as its quote and its place
  in the telling (chapter, offset). At most MAX_PER_CHAPTER per chapter and MAX_MILESTONES per book.

Constraints come from:
* `atlas_order` rows — the author's (`author_written`, `generated_confirmed` or locked) never give way alone;
* the rules on the text, now STORED in `atlas_order` by the reading (unconfirmed, method `regla` or `heuristica`,
  the sentence in `note`): the sentence of a milestone says how it stands to the previous milestone of the telling
  («al día siguiente» → after it; «dos años antes» → before it; «mientras tanto» → at the same time; a pluperfect
  or «recordó» with no measure → before it, heuristic). What the author already states is not repeated; a rule
  against the author's order is kept, gives way in the solver and leaves a finding; a dismissed rule does not come
  back; a rule that no longer holds goes away if the engine may delete it;
* the same rules computed on demand for pairs nothing stored covers (a milestone the author added since the last
  reading);
* the weak hypothesis «the story follows the telling», which gives way first.

A milestone's date written by the author goes in `attrs.fecha` (AAAA, AAAA-MM or AAAA-MM-DD); a pinned
position in the telling in `attrs.relato` (a number).
"""
from atlas_models import AtlasEntity, AtlasEvidence, AtlasMention, AtlasOrder
from models import db
from services import atlas_store
from services.atlas import chronology, reconcile, source
from services.atlas import text as T

MAX_PER_CHAPTER = 3
MAX_MILESTONES = 80
MAX_ANCHOR_GAP = 1  # «al día siguiente» / «mientras tanto» anchor only to a milestone in the same or the previous chapter
RULE_TEXT = ("frase con una marca de tiempo («al día siguiente», «tres meses después», «años antes», «en 1312», «mientras tanto», "
             "«tenía doce años», «durante tres inviernos», «hacía dos años que», «cada primavera»)")
ORIGIN = {"autor": "decisión tuya", "motor": "propuesta del Atlas", "regla": "por marca del texto", "hipotesis": "hipótesis: la historia sigue al relato"}
BIRTH = __import__("re").compile(r"^(?:nacimiento de|nace|nacio|el nacimiento de)\s+(.+)$")
FIX = ("Lo colocaría un hito anterior en el mismo capítulo o en el anterior, una fecha tuya (AAAA, AAAA-MM o AAAA-MM-DD) "
       "o fijar su posición en el relato.")
REL_WORDS = {"antes": "ocurre antes que", "simultaneo": "ocurre a la vez que", "durante": "ocurre durante", "solapa": "se solapa con",
             "incomparable": "no tiene orden con"}


def _number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


# ── what the text says (pure over the chapters) ─────────────────────────────


def detect_milestones(chapters):
    """[{'name', 'writing_id', 'chapter', 'index', 'start', 'end', 'quote', 'match'}] in reading order."""
    out, names = [], set()
    for ch in chapters:
        if ch.get("poem"):
            continue
        text, n = ch["text"], 0
        for s, e in T.sentences(text):
            if n >= MAX_PER_CHAPTER or len(out) >= MAX_MILESTONES:
                break
            sentence = text[s:e]
            expr = chronology.time_expressions(sentence)
            if expr["disjunction"] and not expr["span"]:
                d = chronology._DISJUNCTION.search(chronology.fold(sentence))
                expr["span"] = (d.start(), d.end()) if d else None
            if not (expr["after"] or expr["before"] or expr["year"] or expr["same"] or expr["age"] or expr["duration"] or expr["cycle"]
                    or expr["disjunction"]) or not expr["span"]:
                continue
            a, b = expr["span"]
            mark = sentence[a:b].strip()
            title = (ch["title"] or f"Capítulo {ch['index'] + 1}").strip()
            name = f"{title} · {mark[:1].upper()}{mark[1:]}"[:200]
            k = 2
            while T.fold_key(name) in names:
                name = f"{title} · {mark} ({k})"[:200]
                k += 1
            names.add(T.fold_key(name))
            out.append({"name": name, "writing_id": ch["writing_id"], "chapter": title, "index": ch["index"], "start": s + a,
                        "end": s + b, "quote": sentence.strip()[:T.QUOTE_MAX], "match": mark, "sentence": (s, e)})
            n += 1
    return out


def _chapter(m):
    pos = m["pinned"] if m.get("pinned") is not None else m.get("position")
    return int(pos) if pos is not None else None


def rule_anchors(milestones):
    """Constraints the sentence of each milestone states, and the milestones whose mark has no sensible anchor.

    Anchors (Bloque 3), declared:
    * «al día siguiente», «tres meses después», «mientras tanto»: the previous milestone of the telling, only if it is in
      the same chapter or the one just before (MAX_ANCHOR_GAP); farther away the mark speaks of a scene the Atlas has no
      milestone for, so nothing is stored and the milestone says «sin ancla»;
    * «años antes», «dos años antes», a pluperfect or «recordó» (analepsis): the narrative present, i.e. the last
      milestone of the telling that is not itself an analepsis, wherever it is; with none before it, «sin ancla».
    -> (constraints, unanchored)"""
    out, loose = [], []
    told = [m for m in chronology.narrative_order(milestones) if m["position"] is not None or m["pinned"] is not None]
    for i, nxt in enumerate(told):
        expr = nxt["_expr"]
        quote = (nxt["_evidence"] or {}).get("quote", "")
        base = {"source": "regla", "quote": quote, "match": expr.get("match", "")}
        back = expr["before"] or (expr["flashback"] and expr.get("match") and not expr["after"] and not expr.get("same"))
        if not (expr["after"] or expr["before"] or expr.get("same") or back):
            continue
        if back:
            prev = next((m for m in reversed(told[:i]) if not (m["_expr"]["before"] or m["_expr"]["flashback"])), None)
            reason = "ningún hito anterior del relato está en el presente narrativo"
        else:
            prev = told[i - 1] if i else None
            if prev is not None and None not in (_chapter(prev), _chapter(nxt)) and _chapter(nxt) - _chapter(prev) > MAX_ANCHOR_GAP:
                reason = f"el hito anterior («{prev['name']}») está a {_chapter(nxt) - _chapter(prev)} capítulos: la marca habla de otra escena"
                prev = None
            else:
                reason = "no hay ningún hito antes en el relato"
        if prev is None:
            loose.append({"id": nxt["id"], "name": nxt["name"], "match": expr.get("match", ""), "reason": reason, "quote": quote})
            continue
        if expr["after"]:
            lo, hi = expr["after"]
            out.append({**base, "id": f"r{prev['id']}-{nxt['id']}", "a": prev["id"], "b": nxt["id"], "rel": "antes", "min_gap": lo,
                        "max_gap": hi, "method": "regla", "desc": f"«{expr['match']}»: «{nxt['name']}» ocurre después de «{prev['name']}»"})
        elif expr["before"]:
            lo, hi = expr["before"]
            out.append({**base, "id": f"r{nxt['id']}-{prev['id']}", "a": nxt["id"], "b": prev["id"], "rel": "antes", "min_gap": lo,
                        "max_gap": hi, "method": "regla",
                        "desc": f"«{expr['match']}»: «{nxt['name']}» ocurre antes que «{prev['name']}» (presente narrativo)"})
        elif expr.get("same"):
            out.append({**base, "id": f"r{prev['id']}={nxt['id']}", "a": prev["id"], "b": nxt["id"], "rel": "simultaneo", "min_gap": None,
                        "max_gap": None, "method": "regla", "desc": f"«{expr['match']}»: «{nxt['name']}» ocurre a la vez que «{prev['name']}»"})
        else:
            out.append({**base, "id": f"r{nxt['id']}-{prev['id']}", "a": nxt["id"], "b": prev["id"], "rel": "antes", "min_gap": None,
                        "max_gap": None, "method": "heuristica",
                        "desc": f"«{expr['match']}» (analepsis): «{nxt['name']}» ocurre antes que «{prev['name']}» (presente narrativo)"})
    return out, loose


def rule_constraints(milestones):
    return rule_anchors(milestones)[0]


# ── from the database ───────────────────────────────────────────────────────


def _milestones(user_id, book_id, book):
    chapters = book["chapters"]
    col = {c["writing_id"]: c for c in chapters}
    hitos = AtlasEntity.query.filter_by(book_id=book_id, kind="hito").order_by(AtlasEntity.id).all()
    first = {}
    for m in AtlasMention.query.filter(AtlasMention.book_id == book_id, AtlasMention.entity_id.in_([h.id for h in hitos] or [0])).all():
        ch = col.get(m.writing_id)
        if ch is None:
            continue
        key = (ch["index"], m.start_pos)
        if m.entity_id not in first or key < first[m.entity_id][0]:
            first[m.entity_id] = (key, ch, m.start_pos, m.end_pos)
    anchors = {}
    for ev in (AtlasEvidence.query.filter(AtlasEvidence.book_id == book_id, AtlasEvidence.entity_id.in_([h.id for h in hitos] or [0]),
                                          AtlasEvidence.writing_id.isnot(None)).order_by(AtlasEvidence.id).all()):
        anchors.setdefault(ev.entity_id, {"writingId": ev.writing_id, "start": ev.start_pos, "end": ev.end_pos, "quote": ev.quote})
    milestones = []
    for h in hitos:
        attrs = h.attrs or {}
        f = first.get(h.id)
        p = attrs.get("primera") if isinstance(attrs.get("primera"), dict) else None
        if f is None and not p and h.id in anchors:  # Bloque A: a milestone the author coded on a passage sits there
            p = anchors[h.id]
        if f is None and p and p.get("writingId") in col:  # a milestone proposed by the reading sits where its sentence is
            ch = col[p["writingId"]]
            if isinstance(p.get("start"), int) and 0 <= p["start"] <= len(ch["text"]):
                f = ((ch["index"], p["start"]), ch, p["start"], p.get("end") or p["start"])
        pos, sentence, span, ev = None, "", None, None
        if f:
            (idx, start), ch, s0, e0 = f
            pos = idx + start / max(1, len(ch["text"]))
            spans = T.sentences(ch["text"])
            u = T.unit_of(spans, start)
            if u >= 0:
                s, e = spans[u]
                sentence, span = ch["text"][s:e], (ch["writing_id"], s, e)
            ev = {"writingId": ch["writing_id"], "version": ch["version"], "start": s0, "end": e0, "quote": sentence[:T.QUOTE_MAX],
                  "chapter": ch["title"], "chapterIndex": ch["index"]}
        expr = chronology.time_expressions(sentence) if sentence else {"after": None, "before": None, "flashback": False, "same": False,
                                                                       "year": None, "match": "", "span": None}
        milestones.append({"id": h.id, "name": h.name, "position": pos, "pinned": _number(attrs.get("relato")),
                           "duration": expr.get("duration"), "duration_match": expr.get("match", ""),
                           "marks": {k: expr.get(k) for k in ("age", "season", "weekday", "cycle") if expr.get(k)},
                           "nace": attrs.get("nace"),
                           "date": attrs.get("fecha") if isinstance(attrs.get("fecha"), (str, int)) else None,
                           "text_date": expr.get("year"), "text_date_quote": sentence[:T.QUOTE_MAX],
                           "flashback": expr["flashback"], "_expr": expr, "_evidence": ev, "_span": span, "origin": h.origin,
                           "method": h.method})
    return milestones


def _is_engine_order(o):
    return o.origin == "generated_unconfirmed" and not o.locked and o.method in ("regla", "heuristica")


def derived_constraints(user_id, book_id, milestones, with_causes=True):
    """Bloque C3: constraints the chronology takes from C1 and C2, computed each time (never stored, never fixed on their
    own: source «derivada», which gives way before the author's), each with its origin:
    * por causa — a causal link between two milestones: the cause before its effect;
    * por parentesco — a progenitor's birth before the child's (milestones «Nacimiento de X», or attrs.nace = the card);
    * por edades — two milestones naming the same one character with ages (12 and 15 years): the gap between them."""
    from services import atlas_kin

    out = []
    ids = {m["id"]: m for m in milestones}
    if with_causes:
        from services import atlas_causal

        for ed in atlas_causal.links(user_id, book_id):
            if ed["a"] in ids and ed["b"] in ids and ed["a"] != ed["b"]:
                q = (ed["quotes"] or [{}])[0].get("quote", "")
                out.append({"id": f"dc{ed['id']}", "a": ed["a"], "b": ed["b"], "rel": "antes", "min_gap": None, "max_gap": None, "source": "derivada",
                            "method": "regla", "origen": "por causa", "relationId": ed["id"], "quote": q,
                            "desc": f"por causa: «{ids[ed['a']]['name']}» lleva a «{ids[ed['b']]['name']}», así que ocurre antes"})
    people = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book_id, kind="personaje").all()}
    birth = {}
    for m in milestones:
        if isinstance(m.get("nace"), int) and m["nace"] in people:
            birth[m["nace"]] = m
            continue
        b = BIRTH.match(T.fold_key(m["name"]))
        if b:
            who = next((p for p in people.values() if T.fold_key(p.name) == b.group(1)), None)
            if who is not None:
                birth[who.id] = m
    if len(birth) >= 2:
        from services.atlas import kinship

        parent_of = kinship.normalize(atlas_kin.edges(user_id, book_id))[0]
        for child, ps in parent_of.items():
            for p, ed in ps.items():
                if child in birth and p in birth:
                    q = (ed["quotes"] or [{}])[0].get("quote", "")
                    out.append({"id": f"dk{ed['id']}", "a": birth[p]["id"], "b": birth[child]["id"], "rel": "antes", "min_gap": 1, "max_gap": None,
                                "source": "derivada", "method": "regla", "origen": "por parentesco", "relationId": ed["id"], "quote": q,
                                "desc": f"por parentesco: «{people[p].name}» es progenitor/a de «{people[child].name}», así que nace antes"})
    aged = [m for m in milestones if (m.get("marks") or {}).get("age") and m.get("_span") and m.get("_evidence")]
    if len(aged) >= 2:
        who = _age_owner(book_id, aged, people)
        for i, x in enumerate(aged):
            for y in aged[i + 1:]:
                wx, wy = who.get(x["id"], []), who.get(y["id"], [])
                if len(wx) == 1 and wx == wy and x["marks"]["age"] != y["marks"]["age"]:
                    a, b = (x, y) if x["marks"]["age"] < y["marks"]["age"] else (y, x)
                    years = b["marks"]["age"] - a["marks"]["age"]
                    name = people[wx[0]].name if wx[0] in people else "?"
                    out.append({"id": f"da{a['id']}-{b['id']}", "a": a["id"], "b": b["id"], "rel": "antes", "min_gap": max(1, (years - 1) * 365),
                                "max_gap": (years + 1) * 365, "source": "derivada", "method": "regla", "origen": "por edades",
                                "quote": (b.get("_evidence") or {}).get("quote", ""),
                                "desc": f"por edades: «{name}» tiene {a['marks']['age']} años en «{a['name']}» y {b['marks']['age']} en «{b['name']}»"})
    return out


def _age_owner(book_id, milestones, people):
    """Whose age a mark gives: the character named last before the mark in its sentence (rule; no pronouns)."""
    out = {}
    writings = {m["_span"][0] for m in milestones}
    by = {}
    for x in AtlasMention.query.filter(AtlasMention.book_id == book_id, AtlasMention.writing_id.in_(list(writings) or [0]),
                                       AtlasMention.entity_id.in_(list(people) or [0])).all():
        by.setdefault(x.writing_id, []).append((x.start_pos, x.entity_id))
    for m in milestones:
        wid, s, _e = m["_span"]
        mark = s + (m["_expr"].get("age_at") or 0)
        before = sorted((p, eid) for p, eid in by.get(wid, []) if s <= p < mark)
        if before:
            out[m["id"]] = [before[-1][1]]
    return out


def gather(user_id, book_id, book=None, with_causes=True):
    book = book or source.read_book(user_id, book_id, with_text=True)
    milestones = _milestones(user_id, book_id, book)
    names = {m["id"]: m["name"] for m in milestones}
    constraints, covered = [], set()
    for o in AtlasOrder.query.filter_by(book_id=book_id).all():
        mine = o.origin != "generated_unconfirmed" or o.locked
        covered.update({(o.a_id, o.b_id), (o.b_id, o.a_id)})
        desc = f"«{names.get(o.a_id, '?')}» {REL_WORDS.get(o.rel, o.rel)} «{names.get(o.b_id, '?')}»"
        constraints.append({"id": f"o{o.id}", "orderId": o.id, "a": o.a_id, "b": o.b_id, "rel": o.rel, "min_gap": o.min_gap,
                            "max_gap": o.max_gap, "cycle_group": o.cycle_group, "source": "autor" if mine else "motor",
                            "origin": o.origin, "method": o.method, "quote": (o.note or "")[:T.QUOTE_MAX], "desc": desc,
                            "origen": ORIGIN["regla"] if _is_engine_order(o) else ORIGIN["autor"] if mine else ORIGIN["motor"]})
    for c in rule_constraints(milestones):
        if (c["a"], c["b"]) in covered or reconcile.dismissed(book_id, reconcile.fingerprint("order", c["rel"], c["a"], c["b"])):
            continue  # stored (or dismissed): the stored row speaks for it
        constraints.append(c)
    for c in derived_constraints(user_id, book_id, milestones, with_causes):
        if (c["a"], c["b"]) in covered:
            continue  # the author (or a stored rule) already says how these two stand
        constraints.append(c)
    for c in constraints:
        c.setdefault("origen", ORIGIN.get(c.get("source"), ""))
    return milestones, constraints


# ── what «Leer libro» stores ────────────────────────────────────────────────


def _is_engine_milestone(e):
    return e.kind == "hito" and e.origin == "generated_unconfirmed" and e.method == "regla" and not e.locked and "marca" in (e.attrs or {})


def propose_milestones(user_id, book_id, run_id=None, book=None):
    """Sentences with a mark of time → milestones, unconfirmed. Returns stats and leaves the book read."""
    book = book or source.read_book(user_id, book_id, with_text=True)
    stats = {"created": 0, "updated": 0, "removed": 0, "dismissed": 0}
    found = detect_milestones(book["chapters"])
    rows = AtlasEntity.query.filter_by(book_id=book_id).all()
    open_props = {T.fold_key(e.name): e for e in rows if _is_engine_milestone(e)}
    others = {T.fold_key(e.name) for e in rows if not _is_engine_milestone(e)}
    theirs = [e.id for e in rows if e.kind == "hito" and e.origin != "generated_unconfirmed"]
    held = {}  # sentences that already hold one of the author's milestones: the reading does not propose another there
    for m in AtlasMention.query.filter(AtlasMention.book_id == book_id, AtlasMention.entity_id.in_(theirs or [0])).all():
        held.setdefault(m.writing_id, []).append(m.start_pos)
    for f in found:
        key = T.fold_key(f["name"])
        if key in others:
            continue  # the author already has a card with that name
        s0, e0 = f["sentence"]
        if any(s0 <= pos < e0 for pos in held.get(f["writing_id"], ())):
            stats["held"] = stats.get("held", 0) + 1
            continue
        if reconcile.name_dismissed(book_id, key):
            stats["dismissed"] += 1
            continue
        attrs = {"marca": f["match"], "capitulo": f["chapter"], "regla": RULE_TEXT,
                 "primera": {"writingId": f["writing_id"], "start": f["start"], "end": f["end"], "quote": f["quote"]}}
        row = open_props.pop(key, None)
        if row is None:
            db.session.add(AtlasEntity(user_id=user_id, book_id=book_id, kind="hito", name=f["name"], stage="activa", attrs=attrs,
                                       origin="generated_unconfirmed", method="regla", locked=False, author_fields=[], sync_state="ok",
                                       version=1, run_id=run_id))
            stats["created"] += 1
        else:
            applied, _ = atlas_store.apply_engine_update(row, {"attrs": attrs, "run_id": run_id})
            stats["updated"] += bool(applied)
    for row in open_props.values():
        if atlas_store.engine_may_delete(row) and not (row.author_fields or []):
            db.session.delete(row)
            stats["removed"] += 1
    db.session.flush()
    stats["marcas"] = len(found)
    return stats


def store_rule_order(user_id, book_id, book=None):
    """The order the sentences state → `atlas_order` rows, unconfirmed, with the sentence in `note`."""
    book = book or source.read_book(user_id, book_id, with_text=True)
    milestones = _milestones(user_id, book_id, book)
    stats = {"created": 0, "updated": 0, "removed": 0, "dismissed": 0, "skipped_author": 0}
    orders = AtlasOrder.query.filter_by(book_id=book_id).all()
    author_same = {(o.a_id, o.b_id, o.rel) for o in orders if not _is_engine_order(o)}
    open_rows = {(o.a_id, o.b_id, o.rel): o for o in orders if _is_engine_order(o)}
    for c in rule_constraints(milestones):
        if (c["a"], c["b"], c["rel"]) in author_same:  # the author already says the same: nothing to add.
            stats["skipped_author"] += 1           # A rule against the author's order is kept: the solver sets it aside
            continue                               # and the contradiction becomes a finding the author can read.
        if reconcile.dismissed(book_id, reconcile.fingerprint("order", c["rel"], c["a"], c["b"])):
            stats["dismissed"] += 1
            continue
        values = {"min_gap": c["min_gap"], "max_gap": c["max_gap"], "note": c["quote"][:T.QUOTE_MAX], "method": c["method"]}
        row = open_rows.pop((c["a"], c["b"], c["rel"]), None)
        if row is None:
            db.session.add(AtlasOrder(user_id=user_id, book_id=book_id, a_id=c["a"], b_id=c["b"], rel=c["rel"], origin="generated_unconfirmed",
                                      locked=False, author_fields=[], sync_state="ok", **values))
            stats["created"] += 1
        else:
            applied, _ = atlas_store.apply_engine_update(row, values)
            stats["updated"] += bool(applied)
    for row in open_rows.values():
        if atlas_store.engine_may_delete(row) and not (row.author_fields or []):
            db.session.delete(row)
            stats["removed"] += 1
    db.session.flush()
    return stats


# ── what the view reads ─────────────────────────────────────────────────────


def _lanes(book_id, milestones):
    """Characters named in the sentence of each milestone: {milestone id: [entity ids]} (lanes by character)."""
    spans = {m["id"]: m["_span"] for m in milestones if m.get("_span")}
    if not spans:
        return {}, []
    people = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book_id, kind="personaje").all()}
    if not people:
        return {}, []
    writings = {s[0] for s in spans.values()}
    by_writing = {}
    for m in AtlasMention.query.filter(AtlasMention.book_id == book_id, AtlasMention.writing_id.in_(list(writings)),
                                       AtlasMention.entity_id.in_(list(people))).all():
        by_writing.setdefault(m.writing_id, []).append((m.start_pos, m.entity_id))
    who = {}
    for mid, (wid, s, e) in spans.items():
        ids = sorted({eid for pos, eid in by_writing.get(wid, []) if s <= pos < e})
        if ids:
            who[mid] = ids
    used = sorted({i for ids in who.values() for i in ids}, key=lambda i: people[i].name)
    return who, [{"id": i, "name": people[i].name, "origin": people[i].origin} for i in used]


def timeline_payload(user_id, book_id, with_causes=True):
    book = source.read_book(user_id, book_id, with_text=True)
    milestones, constraints = gather(user_id, book_id, book, with_causes)
    result = chronology.solve(milestones, constraints)
    info = {m["id"]: m for m in milestones}
    for item in result["narrative"]:
        m = info[item["id"]]
        item["evidence"] = m["_evidence"]
        item["origin"] = m["origin"]
        item["method"] = m["method"]
        item["date"] = m["date"]
        item["textDate"] = m["text_date"]
        item["marks"] = m.get("marks") or {}
        if m.get("duration"):
            item["duration"] = list(m["duration"])
    for c in result["constraints"]:
        c.setdefault("method", "regla" if c.get("source") in ("regla", "hipotesis", "derivada") else None)
        c.setdefault("origen", ORIGIN.get(c.get("source"), ""))
        c["basis"] = "tuya" if c.get("source") == "autor" else "regla"  # C10: the quote is shown apart, as «dato del texto»
    result["disjunctions"] = [{"id": m["id"], "name": m["name"], "match": m["_expr"]["disjunction"], "quote": (m["_evidence"] or {}).get("quote", ""),
                               "note": "restricción disyuntiva: no cabe en una sola restricción convexa; se avisa y no se calcula"}
                              for m in milestones if m["_expr"].get("disjunction")]
    who, people = _lanes(book_id, milestones)
    result["unanchored"] = [{**u, "fix": FIX} for u in rule_anchors(milestones)[1]]
    prose = [c for c in book["chapters"] if not c.get("poem")]
    result["lanes"] = {"who": who, "people": people}
    result["diagnostic"] = {
        "chapters": len(prose), "milestones": len(milestones),
        "proposed": sum(1 for m in milestones if m["origin"] == "generated_unconfirmed"),
        "placed": sum(1 for m in milestones if m["position"] is not None or m["pinned"] is not None),
        "marks": len(detect_milestones(prose)), "stored": sum(1 for c in constraints if c.get("orderId")),
        "rule": RULE_TEXT, "maxPerChapter": MAX_PER_CHAPTER,
    }
    return result


def analyze_timeline(user_id, book_id, run_id=None):
    """A run stage: proposes milestones and the order the text states, then contradictions become findings."""
    book = source.read_book(user_id, book_id, with_text=True)
    hitos = propose_milestones(user_id, book_id, run_id, book)
    order = store_rule_order(user_id, book_id, book)
    result = timeline_payload(user_id, book_id)
    proposals = []
    for k in result["contradictions"]:
        ids = sorted(str(c["id"]) for c in k["constraints"])
        lines = "; ".join(c["desc"] for c in k["constraints"])
        proposals.append({"code": "contradiccion_temporal", "severity": "aviso" if k["authorOnly"] else "sugerencia",
                          "method": "regla", "area": "cronologia",
                          "message": ("Tus datos del orden de la historia no pueden ser ciertos a la vez: " if k["authorOnly"]
                                      else "Una deducción choca con tus datos y se apartó: ") + lines + ".",
                          "entity_ids": [], "evidence": [{"quote": c["quote"]} for c in k["constraints"] if c.get("quote")],
                          "fingerprint": reconcile.fingerprint("contradiccion_temporal", *ids)})
    info = {m["id"]: m for m in result["narrative"]}
    by_id = {str(c["id"]): c for c in result["constraints"]}
    for k in result["contradictions"]:  # Bloque C3: a contradiction among repeated scenes may be a loop on purpose
        ids = sorted({x for c in k["constraints"] for x in (by_id.get(str(c["id"]), {}).get("a"), by_id.get(str(c["id"]), {}).get("b")) if x})
        rep = [i for i in ids if (info.get(i, {}).get("marks") or {}).get("cycle") or _repeats(i, book)]
        if rep:
            quotes = [{"kind": "texto", "quote": (info[i].get("evidence") or {}).get("quote", "")} for i in rep if (info[i].get("evidence") or {}).get("quote")]
            if quotes:
                proposals.append({"code": "posible_bucle", "severity": "sugerencia", "method": "heuristica", "area": "cronologia",
                                  "message": "Esta contradicción cae sobre escenas que el texto repite (" + ", ".join(f"«{info[i]['name']}»" for i in rep)
                                             + "). ¿Es un ciclo a propósito? Si lo es, pon a sus órdenes el mismo grupo de ciclo.",
                                  "entity_ids": rep, "evidence": quotes + [{"kind": "regla", "rule": "contradicción + marca de repetición («cada primavera», «de nuevo», «otra vez»)",
                                                                           "method": "heuristica", "confidence": 0.5}],
                                  "fingerprint": reconcile.fingerprint("posible_bucle", *ids)})
    for d in result["disjunctions"]:
        if d["quote"]:
            proposals.append({"code": "disyuncion_temporal", "severity": "dato", "method": "regla", "area": "cronologia",
                              "message": f"«{d['name']}» dice «{d['match']}»: una disyunción. La cronología no la calcula (no cabe en una restricción convexa); "
                                         "ordénalo tú si lo sabes.",
                              "entity_ids": [d["id"]], "evidence": [{"kind": "texto", "quote": d["quote"]},
                                                                    {"kind": "regla", "rule": "«antes o después», «nunca a la vez»: restricción disyuntiva", "method": "regla", "confidence": 0.9}],
                              "fingerprint": reconcile.fingerprint("disyuncion_temporal", d["id"])})
    reconcile.sync_findings(user_id, book_id, ["contradiccion_temporal", "posible_bucle", "disyuncion_temporal"], proposals, run_id)
    return {"contradicciones": len(proposals), "bucles": len(result["loops"]), "hitos": hitos, "orden": order}


def _repeats(milestone_id, book):
    """Does the sentence of this milestone say it happens again («de nuevo», «otra vez», «cada primavera»)?"""
    e = db.session.get(AtlasEntity, milestone_id)
    q = ((e.attrs or {}).get("primera") or {}).get("quote", "") if e is not None else ""
    return bool(q) and chronology.time_expressions(q)["repeat"]


# ── placing a milestone by hand (Bloque 3) ──────────────────────────────────

PLACES = ("inicio", "final", "antes", "despues", "a_la_vez", "posicion")


def place(user, book, milestone_id, data):
    """Put a milestone at the start, the end, before / after / with another one, or at position N — in the telling
    (`axis` relato: a pinned position, attrs.relato) or in the story (`axis` historia: the author's own order rows,
    author_written and locked). Everything goes through atlas_store, so it is logged and can be undone; nothing the author
    already fixed is removed (a new order against an old one shows up as a contradiction, it does not erase it)."""
    from services import atlas_store as store

    e = store.entity_row(user, book, milestone_id)
    if e.kind != "hito":
        raise store.AtlasError(f"«{e.name}» no es un hito: la cronología coloca hitos.")
    axis = store.pick(data, "axis", default="relato")
    where = store.pick(data, "where")
    if axis not in ("relato", "historia") or where not in PLACES:
        raise store.AtlasError("Indica dónde: al inicio, al final, antes, después, a la vez o en una posición.")
    ref = store.pick(data, "ref", "refId")
    if where in ("antes", "despues", "a_la_vez"):
        ref = store.entity_row(user, book, ref).id
        if ref == e.id:
            raise store.AtlasError("Un hito no se coloca respecto a sí mismo.")
    book_data = source.read_book(user.id, book.id, with_text=True)
    milestones = _milestones(user.id, book.id, book_data)
    if axis == "relato":
        if where == "a_la_vez":
            raise store.AtlasError("En el relato cada hito tiene su sitio: elige antes o después.")
        others = [m for m in chronology.narrative_order(milestones) if m["id"] != e.id]
        pos = [(m["pinned"] if m["pinned"] is not None else m["position"]) for m in others]
        pairs = [(m, p) for m, p in zip(others, pos) if p is not None]
        values = [p for _m, p in pairs]
        if not values:
            target = 0.0
        elif where == "inicio":
            target = values[0] - 1
        elif where == "final":
            target = values[-1] + 1
        else:
            if where == "posicion":
                n = store._int(store.pick(data, "n", "position"), "la posición", allow_none=False)
                k = max(0, min(len(values), n - 1))  # before the one now in place N
            else:
                k = next(i for i, (m, _p) in enumerate(pairs) if m["id"] == ref) + (1 if where == "despues" else 0)
            lo = values[k - 1] if k > 0 else values[0] - 1
            hi = values[k] if k < len(values) else values[-1] + 1
            target = (lo + hi) / 2
        attrs = dict(e.attrs or {})
        attrs["relato"] = round(target, 6)
        return {"entity": store.update_entity(user, book, e.id, {"attrs": attrs}), "orders": []}
    # historia: the author's order rows
    if where == "posicion":
        raise store.AtlasError("En la historia no hay posiciones fijas: di antes o después de qué hito ocurre.")
    result = chronology.solve(milestones, gather(user.id, book.id, book_data)[1])
    hasse = result["story"]["hasse"]
    has_pred = {b for _a, b in hasse}
    has_succ = {a for a, _b in hasse}
    ids = [m["id"] for m in milestones if m["id"] != e.id]
    if where == "inicio":
        pairs = [(e.id, x, "antes") for x in ids if x not in has_pred]
    elif where == "final":
        pairs = [(x, e.id, "antes") for x in ids if x not in has_succ]
    elif where == "antes":
        pairs = [(e.id, ref, "antes")]
    elif where == "despues":
        pairs = [(ref, e.id, "antes")]
    else:
        pairs = [(e.id, ref, "simultaneo")]
    have = {(o.a_id, o.b_id, o.rel) for o in AtlasOrder.query.filter_by(book_id=book.id).all() if o.origin != "generated_unconfirmed"}
    made = []
    for a, b, rel in pairs:
        if (a, b, rel) in have:
            continue
        o = store.create_order(user, book, {"aId": a, "bId": b, "rel": rel})
        made.append(store.lock(user, book, "order", o["id"], on=True))
    return {"entity": store.entity_dict(e), "orders": made}
