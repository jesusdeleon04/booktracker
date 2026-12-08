"""Atlas narrativo · what the text already says about a card the author just added or changed (Bloques 3 y 4).

When the author creates a card (a character, a place, a seed, a milestone, a note), renames it, gives it another name
(alias), splits or merges cards, the Atlas looks for it in what is already written at once, instead of waiting for the next
«Leer libro». It is incremental: only the touched card is computed.

* mentions (rule): every form of the card (name and aliases, plurals and forms of address as the Matcher does, accents and
  capitals folded, whole words) in every writing; they replace this card's previous automatic mentions, like the reading
  does. The folded text of each writing is kept in memory by (writing, content hash), so a writing that did not change is
  not folded again; no chapter is segmented except the few where the card was found (for the links).
* footprint (rule): mentions, writings, first and last chapter and the longest absence, from those mentions.
* links (rule): other cards named in the same sentences 2 or more times (LINK_MIN), using the mentions already stored for
  them, become a `vinculo_nuevo` finding, unconfirmed, with up to 3 of those sentences as quotes. Accepting it creates the
  relation (atlas_store.ACCEPT); dismissing it is remembered. Pairs that already have a relation are left alone.
* a kind suggestion (heuristic) when the card has no kind yet — only shown, the card is the author's.
* a note of the quick inbox: the cards its text names (rule), only shown.
* milestones: their order is computed on demand from the sentence where they are named (atlas_timeline.rule_anchors).
* staleness: how many writings changed since the last full reading — those propose nothing else until «Leer libro».

When a card is renamed, merged away or deleted, the `vinculo_nuevo` findings that depended on it and nobody acted on are
withdrawn (`withdraw`); nothing the author wrote, confirmed or dismissed is touched. Nothing here writes text.
"""
from collections import OrderedDict

from atlas_models import AtlasAlias, AtlasEntity, AtlasFinding, AtlasMention, AtlasRelation, AtlasRun, AtlasWritingState
from models import _now, db
from services.atlas import kinds, reconcile, source
from services.atlas import text as T

LINK_MIN = 2
QUOTES = 3
NAME_MAX = 60  # a quick note named after a long first line is not a name to look for
RULE = "cada forma de la ficha (nombre y otros nombres) en cada escrito del libro; vínculo: nombradas en la misma frase 2 o más veces"
_FOLDED = OrderedDict()  # (writing_id, content hash) -> folded text
_FOLDED_MAX = 400


def folded(ch):
    key = (ch["writing_id"], ch["hash"])
    hit = _FOLDED.get(key)
    if hit is None:
        hit = T.fold(ch["text"])
        _FOLDED[key] = hit
        while len(_FOLDED) > _FOLDED_MAX:
            _FOLDED.popitem(last=False)
    else:
        _FOLDED.move_to_end(key)
    return hit


def withdraw(book_id, entity_id):
    """Unacted `vinculo_nuevo` findings that depend on a card (it was renamed, merged away or deleted)."""
    n = 0
    for f in AtlasFinding.query.filter_by(book_id=book_id, code="vinculo_nuevo").all():
        if entity_id in (f.entity_ids or []):
            db.session.delete(f)
            n += 1
    return n


def _footprint(chapters, found):
    order = [c["writing_id"] for c in chapters]
    seen = [i for i, wid in enumerate(order) if wid in found]
    if not seen:
        return {"first": None, "last": None, "longestGap": None}
    gap = None
    for a, b in zip(seen, seen[1:]):
        if b - a > 1 and (gap is None or b - a - 1 > gap[1] - gap[0] + 1):
            gap = [a + 2, b]
    return {"first": seen[0] + 1, "last": seen[-1] + 1, "longestGap": gap}


def _staleness(book_id, chapters):
    states = {s.writing_id: s.analyzed_version for s in AtlasWritingState.query.filter_by(book_id=book_id, in_book=True).all()}
    changed = sum(1 for c in chapters if states.get(c["writing_id"]) != c["version"])
    last = AtlasRun.query.filter_by(book_id=book_id, status="done").order_by(AtlasRun.id.desc()).first()
    from services.serializers import iso

    return {"changedSinceReading": changed, "lastReading": iso(last.finished_at) if last else None}


def scan_entity(user_id, book_id, entity_id, book=None):
    e = AtlasEntity.query.filter_by(book_id=book_id, id=entity_id).first()
    if e is None or (e.kind == "hito" and "marca" in (e.attrs or {})):  # a milestone label is not a name to find
        return None
    book = book or source.read_book(user_id, book_id, with_text=True)
    chapters = book["chapters"]
    out = {"entityId": e.id, "rule": RULE, "method": "regla", **_staleness(book_id, chapters)}
    if e.stage == "buzon" and e.origin == "author_written" and e.notes:
        out["refs"] = _refs(book_id, e)
    withdraw(book_id, e.id)
    long_note = e.stage == "buzon" and bool(e.notes) and e.notes.startswith(e.name.rstrip("…"))  # named after its first line
    if long_note or len(e.name) > NAME_MAX or "\n" in e.name:
        db.session.commit()
        return {**out, "mentions": 0, "writings": 0, "of": len(chapters), "quotes": [], "links": [], "suggestion": None,
                "first": None, "last": None, "longestGap": None, "skipped": "una nota larga no es un nombre que buscar"}
    forms = [(e.name, e.id, None)] + [(a.form, e.id, a.id) for a in AtlasAlias.query.filter_by(entity_id=e.id).all()]
    matcher = T.Matcher(forms)
    AtlasMention.query.filter_by(book_id=book_id, entity_id=e.id).delete(synchronize_session=False)
    rows, found, signals, firsts = [], {}, {}, {}
    for ch in chapters:
        text = ch["text"]
        hits = matcher.find(text, folded(ch))
        if not hits:
            continue
        for s, end, _eid, aid in hits:
            rows.append({"user_id": user_id, "book_id": book_id, "entity_id": e.id, "alias_id": aid, "writing_id": ch["writing_id"],
                         "item_id": ch["item_id"], "writing_version": ch["version"], "start_pos": s, "end_pos": end,
                         "quote": T.quote_around(text, s, end), "method": "regla", "created_at": _now()})
        found[ch["writing_id"]] = (ch, hits)
        if e.kind == "sin_asignar" and not ch["poem"]:
            sig, first = kinds.context_signals(text, e.name)
            for k, n in sig.items():
                signals[k] = signals.get(k, 0) + n
            for k, q in first.items():
                firsts.setdefault(k, q[2])
    if rows:  # one batched INSERT, not one per mention
        db.session.execute(AtlasMention.__table__.insert(), rows)
    links = _links(user_id, book_id, e, found)
    db.session.commit()
    quotes = [{"writingId": m["writing_id"], "start": m["start_pos"], "end": m["end_pos"], "quote": m["quote"]} for m in rows[:QUOTES]]
    return {**out, "mentions": len(rows), "writings": len(found), "of": len(chapters), "quotes": quotes, "links": links,
            "suggestion": kinds.classify(e.name, signals, firsts) if e.kind == "sin_asignar" and rows else None,
            **_footprint(chapters, found)}


def _links(user_id, book_id, e, found):
    """Other cards in the same sentences, from the mentions already stored for them (one query)."""
    shared = {}
    if found:
        by_writing = {}
        for m in (AtlasMention.query.filter(AtlasMention.book_id == book_id, AtlasMention.writing_id.in_(list(found)),
                                            AtlasMention.entity_id != e.id).all()):
            by_writing.setdefault(m.writing_id, []).append(m)
        for wid, (ch, hits) in found.items():
            if wid not in by_writing:
                continue  # nobody else named here: the chapter is not segmented
            spans = T.sentences(ch["text"])
            mine = {T.unit_of(spans, s) for s, _e, _x, _a in hits} - {-1}
            for m in by_writing[wid]:
                if any(m.start_pos < e1 and s1 < m.end_pos for s1, e1, _x, _a in hits):
                    continue  # the same words named by two cards («la mujer» and «mujer»): not a co-occurrence
                u = T.unit_of(spans, m.start_pos)
                if u in mine:
                    s0, e0 = spans[u]
                    shared.setdefault(m.entity_id, {}).setdefault((wid, u), {
                        "writingId": wid, "version": ch["version"], "start": s0, "end": e0, "quote": ch["text"][s0:e0].strip()[:T.QUOTE_MAX]})
    names = {x.id: x for x in AtlasEntity.query.filter(AtlasEntity.id.in_(list(shared) or [0])).all()}
    related = set()
    for r in AtlasRelation.query.filter(AtlasRelation.book_id == book_id,
                                        (AtlasRelation.source_id == e.id) | (AtlasRelation.target_id == e.id)).all():
        related.add(r.target_id if r.source_id == e.id else r.source_id)
    links = []
    for oid, sentences in sorted(shared.items(), key=lambda kv: -len(kv[1])):
        o = names.get(oid)
        if o is None or len(sentences) < LINK_MIN or T.fold_key(o.name) == T.fold_key(e.name):  # the same name: an alias, not a link
            continue
        links.append({"id": oid, "name": o.name, "kind": o.kind, "sentences": len(sentences)})
        a, b = min(e.id, oid), max(e.id, oid)
        fp = reconcile.fingerprint("vinculo_nuevo", a, b)
        evidence = list(sentences.values())[:QUOTES]
        # a dismissal holds while the quoted sentences stay the same (as for every finding)
        if oid in related or reconcile.dismissed(book_id, fp, reconcile.evidence_hash(evidence))                 or AtlasFinding.query.filter_by(book_id=book_id, fingerprint=fp).first():
            continue
        db.session.add(AtlasFinding(user_id=user_id, book_id=book_id, code="vinculo_nuevo", severity="dato", method="regla",
                                    area="relaciones", message=f"«{e.name}» y «{o.name}» se nombran en la misma frase {len(sentences)} veces. "
                                                               f"¿Hay un vínculo entre ellos?",
                                    entity_ids=[e.id, oid], evidence=evidence, fingerprint=fp, status="nuevo"))
    return links


def _refs(book_id, note):
    """The cards a quick note names in its text (rule): shown with the note, nothing stored."""
    forms = [(x.name, x.id, None) for x in AtlasEntity.query.filter(AtlasEntity.book_id == book_id, AtlasEntity.id != note.id).all()
             if len(x.name) <= NAME_MAX]
    forms += [(a.form, a.entity_id, a.id) for a in AtlasAlias.query.filter(AtlasAlias.book_id == book_id, AtlasAlias.entity_id != note.id).all()]
    if not forms:
        return []
    text = f"{note.name}\n{note.notes or ''}"
    ids = []
    for _s, _e, eid, _a in T.Matcher(forms).find(text):
        if eid not in ids:
            ids.append(eid)
    names = {x.id: x.name for x in AtlasEntity.query.filter(AtlasEntity.id.in_(ids or [0])).all()}
    return [{"id": i, "name": names[i]} for i in ids if i in names]


def after_change(user_id, book_id, entity_ids):
    """Re-scan the cards a change touched, reading the book once. -> {entity id: scan}"""
    book = source.read_book(user_id, book_id, with_text=True)
    return {eid: scan_entity(user_id, book_id, eid, book) for eid in entity_ids}
