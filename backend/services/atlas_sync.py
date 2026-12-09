"""Atlas narrativo · keeping quotes anchored while the book changes (Fase 6).

A quote (`atlas_evidence`) holds its own copy of the text and points at a passage of a writing
(`writing_id`, `writing_version`, `start_pos`, `end_pos`). When the book changes, `sync_book` looks at
every quote of the book and sets its `sync_state` (names from vocab.json):

    ok           the passage is where it was, or was found again (exact search first, then difflib)
    ref_altered  the writing changed and the passage is not there any more as it was
    ref_trashed  the writing is in the trash (it may come back: not an orphan)
    orphan       the writing was deleted for good (writing_id is NULL; the quote keeps its text)
    out_of_book  the writing exists but is no longer part of this book

Nothing confirmed ever disappears here: the author decides in the orphans tray —
keep (as free canon: no passage, the quote stays), reassign (to another passage) or unlink (delete the quote).
`sync_state` is a state of the anchor, not of the author's content: it is updated even on locked rows,
which keep everything else untouched.
"""
from difflib import SequenceMatcher

from atlas_models import AtlasEntity, AtlasEvidence, AtlasOrder, AtlasRelation
from models import Writing, db
from services import atlas_store
from services.atlas import source
from services.atlas import text as T

SEVERITY = {"ok": 0, "ref_altered": 1, "ref_trashed": 2, "out_of_book": 3, "orphan": 4}
FUZZY_MIN = 0.8
QUOTE_MAX = 300


def find_again(text, quote, near=0):
    """(start, end, exact) of the passage `quote` in `text`, or None. Exact match nearest to `near` first;
    otherwise the best window by difflib with a ratio of at least FUZZY_MIN."""
    if not quote:
        return None
    hits, i = [], text.find(quote)
    while i >= 0:
        hits.append(i)
        i = text.find(quote, i + 1)
    if hits:
        s = min(hits, key=lambda h: abs(h - (near or 0)))
        return s, s + len(quote), True
    n = len(quote)
    if n < 12 or not text:
        return None
    best, best_ratio = None, 0.0
    sm = SequenceMatcher(autojunk=False)
    sm.set_seq2(quote)
    step = max(1, n // 4)
    lo = max(0, (near or 0) - 20000)
    hi = min(len(text), (near or 0) + 20000)
    for s in range(lo, max(lo + 1, hi - n + 1), step):
        window = text[s:s + n]
        sm.set_seq1(window)
        if sm.real_quick_ratio() < FUZZY_MIN or sm.quick_ratio() < FUZZY_MIN:
            continue
        r = sm.ratio()
        if r > best_ratio:
            best, best_ratio = (s, s + n), r
    if best and best_ratio >= FUZZY_MIN:
        return best[0], best[1], False
    return None


def _row_of(ev):
    if ev.entity_id:
        return db.session.get(AtlasEntity, ev.entity_id)
    if ev.relation_id:
        return db.session.get(AtlasRelation, ev.relation_id)
    return db.session.get(AtlasOrder, ev.order_id)


def sync_book(user_id, book_id):
    """Re-anchor every quote of the book and set the sync_state of the quotes and of the data they back.
    Returns counts per state."""
    book = source.read_book(user_id, book_id, with_text=False)
    in_book = {c["writing_id"] for c in book["chapters"]}
    counts = {k: 0 for k in SEVERITY}
    worst = {}
    texts = {}
    for ev in AtlasEvidence.query.filter_by(book_id=book_id).all():
        state = ev.sync_state
        if ev.writing_id is None:
            state = "ok" if ev.start_pos is None else "orphan"  # no passage at all = kept as free canon
        else:
            w = Writing.query.execution_options(include_trashed=True).filter_by(id=ev.writing_id, user_id=user_id).first()
            if w is None:
                state = "orphan"
            elif w.deleted_at is not None:
                state = "ref_trashed"
            elif w.id not in in_book:
                state = "out_of_book"
            elif (w.version or 1) == (ev.writing_version or 0) and ev.sync_state == "ok":
                state = "ok"
            else:
                text = texts.get(w.id)
                if text is None:
                    text = texts[w.id] = T.blank_media(w.content or "")
                found = find_again(text, ev.quote, ev.start_pos or 0)
                if found:
                    ev.start_pos, ev.end_pos = found[0], found[1]
                    ev.writing_version = w.version or 1
                    state = "ok" if found[2] else "ref_altered"
                else:
                    state = "ref_altered"
        ev.sync_state = state
        counts[state] += 1
        key = ("entity", ev.entity_id) if ev.entity_id else ("relation", ev.relation_id) if ev.relation_id else ("order", ev.order_id)
        if SEVERITY[state] >= SEVERITY.get(worst.get(key, "ok"), 0):
            worst[key] = state
    for model, what in ((AtlasEntity, "entity"), (AtlasRelation, "relation"), (AtlasOrder, "order")):
        for row in model.query.filter_by(book_id=book_id).all():
            state = worst.get((what, row.id), "ok")
            if row.sync_state != state:
                row.sync_state = state
    db.session.flush()
    return counts


# ── the orphans tray ────────────────────────────────────────────────────────


def evidence_dict(ev):
    from services.atlas import vocab
    from services.serializers import iso

    target = "entity" if ev.entity_id else "relation" if ev.relation_id else "order"
    return {"id": ev.id, "target": target, "targetId": ev.entity_id or ev.relation_id or ev.order_id, "writingId": ev.writing_id,
            "itemId": ev.item_id, "version": ev.writing_version, "start": ev.start_pos, "end": ev.end_pos, "quote": ev.quote,
            "origin": ev.origin, "originLabel": vocab.label("origin", ev.origin), "syncState": ev.sync_state,
            "syncLabel": vocab.label("sync_state", ev.sync_state), "free": ev.writing_id is None and ev.start_pos is None,
            "createdAt": iso(ev.created_at)}


def orphans(user, book):
    sync_book(user.id, book.id)
    db.session.commit()
    rows = AtlasEvidence.query.filter(AtlasEvidence.user_id == user.id, AtlasEvidence.book_id == book.id,
                                      AtlasEvidence.sync_state.in_(("orphan", "out_of_book", "ref_altered", "ref_trashed"))
                                      ).order_by(AtlasEvidence.id).all()
    return [evidence_dict(e) for e in rows]


def _evidence(user, book, evidence_id):
    try:
        evidence_id = int(evidence_id)
    except (TypeError, ValueError):
        raise atlas_store.AtlasError("Cita no encontrada.", 404)
    ev = AtlasEvidence.query.filter_by(id=evidence_id, user_id=user.id, book_id=book.id).first()
    if not ev:
        raise atlas_store.AtlasError("Cita no encontrada.", 404)
    return ev


def _anchor(user, writing_id, start, end, expected=None):
    w = Writing.query.filter_by(id=atlas_store._int(writing_id, "el escrito", allow_none=False), user_id=user.id).first()
    if not w:
        raise atlas_store.AtlasError("Escrito no encontrado.", 404)
    start, end = atlas_store._int(start, "el inicio", allow_none=False), atlas_store._int(end, "el final", allow_none=False)
    text = w.content or ""
    if expected and text[start:end] != expected:
        # Bloque A: the writing machine sends the words it saw; the saved text may lag a few characters behind. The nearest
        # occurrence of exactly those words is the passage; if they are not in the saved text, nothing is anchored.
        found, at = [], text.find(expected)
        while at >= 0:
            found.append(at)
            at = text.find(expected, at + 1)
        if not found:
            raise atlas_store.AtlasError("Ese pasaje aún no está guardado: guarda el escrito y vuelve a marcarlo.", 409)
        start = min(found, key=lambda x: abs(x - start))
        end = start + len(expected)
    if not 0 <= start < end <= len(text):
        raise atlas_store.AtlasError("Ese pasaje no está dentro del escrito.")
    if end - start > QUOTE_MAX:
        raise atlas_store.AtlasError(f"Una cita admite hasta {QUOTE_MAX} caracteres.")
    quote = text[start:end]
    if not quote.strip():
        raise atlas_store.AtlasError("El pasaje está vacío.")
    return w, start, end, quote


def add_evidence(user, book, what, row_id, data):
    """The author anchors a card, relation or order to a passage of a writing."""
    row = atlas_store._get(atlas_store.MODELS[what], user, book, row_id, what)
    w, start, end, quote = _anchor(user, atlas_store.pick(data, "writingId", "writing_id"), atlas_store.pick(data, "start"),
                                   atlas_store.pick(data, "end"), atlas_store.pick(data, "quote"))
    ev = AtlasEvidence(user_id=user.id, book_id=book.id, writing_id=w.id, writing_version=w.version or 1, start_pos=start,
                       end_pos=end, quote=quote, origin="author_written", sync_state="ok", **{f"{what}_id": row.id})
    db.session.add(ev)
    db.session.flush()
    atlas_store._log(user, book, "evidence", ev.id, "create", None, {"target": what, "targetId": row.id, "writingId": w.id})
    db.session.commit()
    return evidence_dict(ev)


def orphan_action(user, book, evidence_id, action, data):
    ev = _evidence(user, book, evidence_id)
    before = {"writingId": ev.writing_id, "start": ev.start_pos, "end": ev.end_pos, "syncState": ev.sync_state}
    if action == "keep":  # free canon: the quote stays, without a passage
        ev.writing_id, ev.item_id, ev.start_pos, ev.end_pos, ev.sync_state = None, None, None, None, "ok"
    elif action == "reassign":
        w, start, end, quote = _anchor(user, atlas_store.pick(data, "writingId", "writing_id"), atlas_store.pick(data, "start"),
                                       atlas_store.pick(data, "end"))
        ev.writing_id, ev.writing_version, ev.start_pos, ev.end_pos, ev.quote, ev.sync_state = w.id, w.version or 1, start, end, quote, "ok"
        ev.item_id = None
    elif action == "unlink":
        atlas_store._log(user, book, "evidence", ev.id, "unlink", {**before, "quote": ev.quote, "row": atlas_store._snapshot(ev)}, None)
        db.session.delete(ev)
        sync_book(user.id, book.id)
        db.session.commit()
        return {"id": evidence_id, "deleted": True}
    else:
        raise atlas_store.AtlasError("Acción no válida.")
    atlas_store._log(user, book, "evidence", ev.id, action, before, {"writingId": ev.writing_id, "start": ev.start_pos})
    sync_book(user.id, book.id)
    db.session.commit()
    return evidence_dict(ev)


def list_evidence(user, book, what, row_id):
    row = atlas_store._get(atlas_store.MODELS[what], user, book, row_id, what)
    rows = AtlasEvidence.query.filter_by(book_id=book.id, **{f"{what}_id": row.id}).order_by(AtlasEvidence.id).all()
    return [evidence_dict(e) for e in rows]


def impact(user_id, book_id):
    """What deleting the book would take from the Atlas (for the confirmation dialog)."""
    owner = dict(user_id=user_id, book_id=book_id)
    return {"entities": AtlasEntity.query.filter_by(**owner).count(), "relations": AtlasRelation.query.filter_by(**owner).count(),
            "order": AtlasOrder.query.filter_by(**owner).count(), "quotes": AtlasEvidence.query.filter_by(**owner).count(),
            "confirmed": AtlasEntity.query.filter(AtlasEntity.user_id == user_id, AtlasEntity.book_id == book_id,
                                                  AtlasEntity.origin != "generated_unconfirmed").count()}
