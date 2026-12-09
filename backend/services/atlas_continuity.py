"""Atlas narrativo · continuity rules the author writes, contrasted with the text (Parte 2.1, 9 Dec 2026).

A rule is the author's (kept in the book's menus, studio_books.extra["atlas"]["rules"], logged and undoable like any
change of the menus): a subject card, a kind, an optional second card or words, a range of chapters (desde / hasta,
1-based, inclusive) and a note. Kinds:

* debe_aparecer   — the subject should be in every chapter of the range: chapters without it are absences; a run of
                    ABSENCE_RUN or more chapters in a row is a «ausencia prolongada»;
* no_debe_aparecer — the subject should not be in the range: every place of it there is a tension;
* solo_en         — the subject only belongs to the range: every place of it outside is a tension;
* exclusion       — the subject and the second card never in the same paragraph (in the range): each such paragraph is
                    a tension;
* junto_a         — the subject goes with the second card (in the range): each paragraph with the subject and without
                    the second card is a tension («el anillo en la mano de Fia desde el capítulo 3»);
* estado          — the subject does not go with these words in the range («Aedo no sabe leer hasta el capítulo 5»:
                    leer, leyó, leía…): each paragraph with the subject and one of the words is a tension.

The contrast is deterministic and reuses the places of the cards (services/atlas_query: mentions and anchored quotes).
Coincidences (paragraphs or chapters that agree with the rule) are counted; tensions and prolonged absences become
findings `continuidad`, method regla, with the exact passage and a mechanical explanation — a clue for the author, never
a verdict. Editing or deleting a rule withdraws the findings it generated (they are synced each time); a dismissed one
does not come back while its passage stays the same.
"""
from services import atlas_store as store
from services.atlas import reconcile, source
from services.atlas import text as T

KINDS = ("debe_aparecer", "no_debe_aparecer", "solo_en", "exclusion", "junto_a", "estado")
NEEDS_OTHER = ("exclusion", "junto_a")
ABSENCE_RUN = 2
MAX_TENSIONS = 10
MAX_RULES = 60
SAY = {"debe_aparecer": "debe aparecer", "no_debe_aparecer": "no debe aparecer", "solo_en": "solo aparece", "exclusion": "nunca junto a",
       "junto_a": "siempre junto a", "estado": "no va con las palabras"}


def clean_rules(user, book, items):
    from atlas_models import AtlasEntity

    if not isinstance(items, list) or len(items) > MAX_RULES:
        raise store.AtlasError(f"Caben hasta {MAX_RULES} reglas.")
    cards = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book.id).all()}
    out, seen = [], set()
    for i, r in enumerate(items):
        if not isinstance(r, dict):
            raise store.AtlasError("Una regla no es válida.")
        kind = r.get("kind")
        if kind not in KINDS:
            raise store.AtlasError(f"El tipo de regla no es válido: {', '.join(KINDS)}.")
        subject = store._int(r.get("subject"), "la ficha de la regla", allow_none=False)
        if subject not in cards:
            raise store.AtlasError("La ficha de la regla no es de este libro.", 404)
        other = store._int(r.get("other"), "la segunda ficha")
        if kind in NEEDS_OTHER and (other not in cards or other == subject):
            raise store.AtlasError("Esta regla necesita una segunda ficha distinta.")
        words = [w.strip() for w in (r.get("words") or []) if isinstance(w, str) and w.strip()][:20] if kind == "estado" else []
        if kind == "estado" and not words:
            raise store.AtlasError("Una regla de estado necesita las palabras que no van con la ficha.")
        lo, hi = store._int(r.get("from"), "el capítulo inicial"), store._int(r.get("to"), "el capítulo final")
        if lo is not None and hi is not None and lo > hi:
            raise store.AtlasError("El capítulo inicial va después del final.")
        rid = str(r.get("id") or f"r{i + 1}")[:12]
        while rid in seen:
            rid += "x"
        seen.add(rid)
        out.append({"id": rid, "kind": kind, "subject": subject, "other": other if kind in NEEDS_OTHER else None, "words": words,
                    "from": lo, "to": hi, "note": store._text(r.get("note"), "la nota", 500) or "", "active": r.get("active", True) is not False})
    return out


def _label(r, names):
    rng = (f" del capítulo {r['from']} al {r['to']}" if r["from"] and r["to"] else f" desde el capítulo {r['from']}" if r["from"]
           else f" hasta el capítulo {r['to']}" if r["to"] else "")
    tail = f" «{names.get(r['other'], '?')}»" if r["other"] else f" ({', '.join(r['words'])})" if r["words"] else ""
    return f"«{names.get(r['subject'], '?')}» {SAY[r['kind']]}{tail}{rng}"


def check(user, book, rules=None):
    """-> [{rule, label, coincidences, tensions: [passage], absences: [{from, to}]}] for the active rules."""
    from atlas_models import AtlasEntity
    from services import atlas_coding, atlas_query

    rules = rules if rules is not None else atlas_coding.get_config(user, book).get("rules", [])
    rules = [r for r in rules if r.get("active", True)]
    if not rules:
        return []
    chapters = [c for c in source.read_book(user.id, book.id, with_text=True)["chapters"]]
    num = {c["writing_id"]: i + 1 for i, c in enumerate(chapters)}
    ids = {r["subject"] for r in rules} | {r["other"] for r in rules if r.get("other")}
    places = atlas_query._places(book.id, ids, None)
    names = {e.id: e.name for e in AtlasEntity.query.filter(AtlasEntity.id.in_(list(ids) or [0])).all()}
    out = []
    for r in rules:
        lo, hi = r.get("from") or 1, r.get("to") or len(chapters)
        inside = lambda n: lo <= n <= hi  # noqa: E731
        coincide, tensions, absences = 0, [], []
        present_in = set()
        for ch in chapters:
            n = num[ch["writing_id"]]
            mine = [(s, e) for s, e, x in places.get(ch["writing_id"], []) if x == r["subject"]]
            other = [(s, e) for s, e, x in places.get(ch["writing_id"], []) if x == r.get("other")]
            if mine:
                present_in.add(n)
            if r["kind"] in ("no_debe_aparecer", "solo_en"):
                bad = inside(n) if r["kind"] == "no_debe_aparecer" else not inside(n)
                if mine and bad:
                    tensions += [_pass(ch, s, e, f"aparece en el capítulo {n}") for s, e in mine]
                elif not bad:
                    coincide += bool(mine) if r["kind"] == "solo_en" else 0
                if r["kind"] == "no_debe_aparecer" and inside(n) and not mine:
                    coincide += 1
                continue
            if r["kind"] == "debe_aparecer":
                coincide += bool(mine and inside(n))
                continue
            if not inside(n) or not mine:
                continue
            spans = atlas_query._units(ch["text"], "parrafo")
            paras_mine = {T.unit_of(spans, s) for s, _e in mine} - {-1}
            paras_other = {T.unit_of(spans, s) for s, _e in other} - {-1}
            for u in sorted(paras_mine):
                s0, e0 = spans[u]
                para = ch["text"][s0:e0]
                if r["kind"] == "exclusion":
                    hit = u in paras_other
                elif r["kind"] == "junto_a":
                    hit = u not in paras_other
                else:  # estado
                    f = T.fold(para)
                    hit = next((w for w in r["words"] if _has(f, w)), None)
                if hit:
                    why = (f"junto a «{names.get(r['other'])}» en el mismo párrafo" if r["kind"] == "exclusion"
                           else f"sin «{names.get(r['other'])}» en el párrafo" if r["kind"] == "junto_a" else f"con «{hit}» en el párrafo")
                    tensions.append(_pass(ch, s0, e0, f"capítulo {n}: {why}"))
                else:
                    coincide += 1
        if r["kind"] == "debe_aparecer":
            run = []
            for n in range(lo, hi + 1):
                if n not in present_in and n <= len(chapters):
                    run.append(n)
                    continue
                if len(run) >= ABSENCE_RUN:
                    absences.append({"from": run[0], "to": run[-1]})
                run = []
            if len(run) >= ABSENCE_RUN:
                absences.append({"from": run[0], "to": run[-1]})
        out.append({"rule": r, "label": _label(r, names), "coincidences": coincide, "tensions": tensions[:MAX_TENSIONS],
                    "tensionCount": len(tensions), "absences": absences, "method": "regla"})
    return out


def _has(folded, word):
    import re

    return re.search(r"(?<!\w)" + re.escape(T.fold(word.strip())) + r"(?!\w)", folded) is not None


def _pass(ch, s, e, note):
    text = ch["text"]
    q = text[s:e].strip()
    if len(q) < 20:  # a mention: its sentence
        q = T.quote_around(text, s, e)
    return {"writingId": ch["writing_id"], "version": ch["version"], "start": s, "end": e, "quote": q[:T.QUOTE_MAX], "note": note}


def sync(user, book, run_id=None):
    """Findings `continuidad` = the tensions and prolonged absences of the active rules (the rest go away)."""
    proposals = []
    for res in check(user, book):
        r = res["rule"]
        for t in res["tensions"]:
            proposals.append({"code": "continuidad", "severity": "sugerencia", "method": "regla", "area": "continuidad",
                              "message": f"Tu regla {res['label']}: posible tensión, {t['note']}." + (f" Tu nota: {r['note']}" if r["note"] else ""),
                              "entity_ids": [r["subject"]] + ([r["other"]] if r.get("other") else []),
                              "evidence": [{k: t[k] for k in ("writingId", "version", "start", "end", "quote")}],
                              "fingerprint": reconcile.fingerprint("continuidad", r["id"], t["writingId"], t["start"])})
        for a in res["absences"]:
            proposals.append({"code": "continuidad", "severity": "dato", "method": "regla", "area": "continuidad",
                              "message": f"Tu regla {res['label']}: no aparece del capítulo {a['from']} al {a['to']} (ausencia prolongada).",
                              "entity_ids": [r["subject"]], "evidence": [],
                              "fingerprint": reconcile.fingerprint("continuidad", r["id"], "ausencia", a["from"], a["to"])})
    reconcile.sync_findings(user.id, book.id, ["continuidad"], proposals, run_id)
    from models import db

    db.session.commit()
    return len(proposals)
