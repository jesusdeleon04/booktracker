"""Atlas narrativo · the dual chronology of a book (Fase 5): what services/atlas/chronology.py needs, read from
the database, and the findings it leaves.

Constraints come from:
* `atlas_order` rows — the author's (`author_written`, `generated_confirmed` or locked) never give way alone;
  unconfirmed engine rows give way before them;
* rules on the text (computed on demand, never stored): the sentence where a milestone is first named may
  say «al día siguiente», «tres meses después», «años antes», «recordó»… relative to the previous milestone of
  the telling, or «en 1931»; each one carries its quote and method `regla` / `heuristica`;
* the weak hypothesis «the story follows the telling», which gives way first.

A milestone's date written by the author goes in `attrs.fecha` (AAAA, AAAA-MM or AAAA-MM-DD); a pinned
position in the telling in `attrs.relato` (a number).
"""
from atlas_models import AtlasEntity, AtlasMention, AtlasOrder
from services.atlas import chronology, reconcile, source
from services.atlas import text as T


def _number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def gather(user_id, book_id):
    book = source.read_book(user_id, book_id, with_text=True)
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
            first[m.entity_id] = (key, ch, m)
    milestones = []
    for h in hitos:
        attrs = h.attrs or {}
        f = first.get(h.id)
        pos = None
        sentence = ""
        if f:
            (idx, start), ch, m = f
            pos = idx + start / max(1, len(ch["text"]))
            spans = T.sentences(ch["text"])
            u = T.unit_of(spans, start)
            if u >= 0:
                s, e = spans[u]
                sentence = ch["text"][s:e]
            ev = {"writingId": ch["writing_id"], "version": ch["version"], "start": m.start_pos, "end": m.end_pos, "quote": sentence[:T.QUOTE_MAX]}
        else:
            ev = None
        expr = chronology.time_expressions(sentence) if sentence else {"after": None, "before": None, "flashback": False, "year": None}
        milestones.append({"id": h.id, "name": h.name, "position": pos, "pinned": _number(attrs.get("relato")),
                           "date": attrs.get("fecha") if isinstance(attrs.get("fecha"), (str, int)) else None,
                           "text_date": expr.get("year"), "text_date_quote": sentence[:T.QUOTE_MAX],
                           "flashback": expr["flashback"], "_expr": expr, "_evidence": ev, "origin": h.origin})
    constraints = []
    for o in AtlasOrder.query.filter_by(book_id=book_id).all():
        mine = o.origin != "generated_unconfirmed" or o.locked
        constraints.append({"id": f"o{o.id}", "orderId": o.id, "a": o.a_id, "b": o.b_id, "rel": o.rel, "min_gap": o.min_gap,
                            "max_gap": o.max_gap, "cycle_group": o.cycle_group, "source": "autor" if mine else "motor",
                            "origin": o.origin, "quote": (o.note or "")[:T.QUOTE_MAX]})
    told = [m for m in chronology.narrative_order(milestones) if m["position"] is not None or m["pinned"] is not None]
    for prev, nxt in zip(told, told[1:]):
        expr = nxt["_expr"]
        quote = (nxt["_evidence"] or {}).get("quote", "")
        if expr["after"]:
            lo, hi = expr["after"]
            constraints.append({"id": f"r{prev['id']}-{nxt['id']}", "a": prev["id"], "b": nxt["id"], "rel": "antes", "min_gap": lo,
                                "max_gap": hi, "source": "regla", "method": "regla", "quote": quote,
                                "desc": f"«{expr['match']}»: «{nxt['name']}» ocurre después de «{prev['name']}»"})
        elif expr["before"]:
            lo, hi = expr["before"]
            constraints.append({"id": f"r{nxt['id']}-{prev['id']}", "a": nxt["id"], "b": prev["id"], "rel": "antes", "min_gap": lo,
                                "max_gap": hi, "source": "regla", "method": "regla", "quote": quote,
                                "desc": f"«{expr['match']}»: «{nxt['name']}» ocurre antes que «{prev['name']}»"})
    return milestones, constraints


def timeline_payload(user_id, book_id):
    milestones, constraints = gather(user_id, book_id)
    result = chronology.solve(milestones, constraints)
    evidence = {m["id"]: m["_evidence"] for m in milestones}
    for item in result["narrative"]:
        item["evidence"] = evidence.get(item["id"])
        item["origin"] = next(m["origin"] for m in milestones if m["id"] == item["id"])
    for c in result["constraints"]:
        c.setdefault("method", "regla" if c.get("source") in ("regla", "hipotesis") else None)
    return result


def analyze_timeline(user_id, book_id, run_id=None):
    """A run stage: contradictions of the story's order become findings, each with its explanation."""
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
    reconcile.sync_findings(user_id, book_id, ["contradiccion_temporal"], proposals, run_id)
    return {"contradicciones": len(proposals), "bucles": len(result["loops"])}
