"""Atlas narrativo · what the text already says about a card the author just added (Bloque 3, 8 Dec 2026).

When the author creates a card (a character, a place, a seed, a note from the quick inbox), the Atlas looks for it
in what is already written, at once, instead of waiting for the next «Leer libro»:

* mentions (rule): every form of the card (name and aliases, plurals and forms of address as the Matcher does) in
  every writing of the book; they replace this card's previous automatic mentions, like the reading does;
* links (rule): other cards named in the same sentences 2 or more times (LINK_MIN) become a `vinculo_nuevo` finding,
  unconfirmed, with up to 3 of those sentences as quotes. Accepting it creates the relation (atlas_store.ACCEPT);
  dismissing it is remembered. Pairs that already have a relation are left alone;
* a kind suggestion (heuristic) when the card has no kind yet, counted like the reading counts it (services/atlas/kinds.py).
  It is only shown: the card is the author's and its kind is the author's to change.

Nothing here writes text, and nothing the author wrote in the card changes.
"""
from atlas_models import AtlasAlias, AtlasEntity, AtlasFinding, AtlasMention, AtlasRelation
from models import db
from services.atlas import kinds, reconcile, source
from services.atlas import text as T

LINK_MIN = 2
QUOTES = 3
RULE = "cada forma de la ficha (nombre y otros nombres) en cada escrito del libro; vínculo: nombradas en la misma frase 2 o más veces"


def scan_entity(user_id, book_id, entity_id):
    e = AtlasEntity.query.filter_by(book_id=book_id, id=entity_id).first()
    if e is None or (e.kind == "hito" and "marca" in (e.attrs or {})):  # a milestone label is not a name to find
        return None
    forms = [(e.name, e.id, None)] + [(a.form, e.id, a.id) for a in AtlasAlias.query.filter_by(entity_id=e.id).all()]
    matcher = T.Matcher(forms)
    book = source.read_book(user_id, book_id, with_text=True)
    AtlasMention.query.filter_by(book_id=book_id, entity_id=e.id).delete(synchronize_session=False)
    rows, found, signals, firsts = [], {}, {}, {}
    for ch in book["chapters"]:
        text = ch["text"]
        hits = matcher.find(text, T.fold(text))
        if not hits:
            continue
        for s, end, _eid, aid in hits:
            rows.append(AtlasMention(user_id=user_id, book_id=book_id, entity_id=e.id, alias_id=aid, writing_id=ch["writing_id"],
                                     item_id=ch["item_id"], writing_version=ch["version"], start_pos=s, end_pos=end,
                                     quote=T.quote_around(text, s, end), method="regla"))
        found[ch["writing_id"]] = (ch, hits)
        if e.kind == "sin_asignar" and not ch["poem"]:
            sig, first = kinds.context_signals(text, e.name)
            for k, n in sig.items():
                signals[k] = signals.get(k, 0) + n
            for k, q in first.items():
                firsts.setdefault(k, q[2])
    db.session.add_all(rows)
    # links: other cards in the same sentences
    shared = {}
    if found:
        others = (AtlasMention.query.filter(AtlasMention.book_id == book_id, AtlasMention.writing_id.in_(list(found)),
                                            AtlasMention.entity_id != e.id).all())
        by_writing = {}
        for m in others:
            by_writing.setdefault(m.writing_id, []).append(m)
        for wid, (ch, hits) in found.items():
            spans = T.sentences(ch["text"])
            mine = {T.unit_of(spans, s) for s, _e, _x, _a in hits} - {-1}
            for m in by_writing.get(wid, []):
                u = T.unit_of(spans, m.start_pos)
                if u in mine:
                    s0, e0 = spans[u]
                    key = (wid, u)
                    have = shared.setdefault(m.entity_id, {})
                    if key not in have:
                        have[key] = {"writingId": wid, "version": ch["version"], "start": s0, "end": e0,
                                     "quote": ch["text"][s0:e0].strip()[:T.QUOTE_MAX]}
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
        if oid in related or reconcile.dismissed(book_id, fp) or AtlasFinding.query.filter_by(book_id=book_id, fingerprint=fp).first():
            continue
        db.session.add(AtlasFinding(user_id=user_id, book_id=book_id, code="vinculo_nuevo", severity="dato", method="regla",
                                    area="relaciones", message=f"«{e.name}» y «{o.name}» se nombran en la misma frase {len(sentences)} veces. "
                                                               f"¿Hay un vínculo entre ellos?",
                                    entity_ids=[e.id, oid], evidence=list(sentences.values())[:QUOTES], fingerprint=fp, status="nuevo"))
    db.session.commit()
    prose = [c for c in book["chapters"]]
    quotes = [{"writingId": m.writing_id, "start": m.start_pos, "end": m.end_pos, "quote": m.quote} for m in rows[:QUOTES]]
    return {"entityId": e.id, "mentions": len(rows), "writings": len(found), "of": len(prose), "quotes": quotes, "links": links,
            "suggestion": kinds.classify(e.name, signals, firsts) if e.kind == "sin_asignar" and rows else None,
            "rule": RULE, "method": "regla"}
