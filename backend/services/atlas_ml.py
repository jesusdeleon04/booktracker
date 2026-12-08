"""Atlas narrativo · the optional machine-learning layer (Fase 10). NEVER imported by the web process.

It runs only in a separate worker (`python backend/scripts/atlas_ml_worker.py`) when ATLAS_ML=worker:

* spaCy `es_core_news_sm` proposes people (PER) and places (LOC) the rules did not find;
* the FastEmbed echoes already in the lab (services/atlas/themes.py) become `eco` findings between chapters,
  which the Resonances view draws as arcs of type «eco».

Everything is born `generated_unconfirmed` with method `modelo` and goes through the same reconciler as
the rules: nothing the author touched changes, dismissed proposals do not come back. Manuscripts never leave
the machine: the models run locally. With ATLAS_ML unset or off, nothing here runs and the Atlas is exactly
what the rules give.
"""
import os

from atlas_models import AtlasEntity, AtlasRun
from models import db
from services import atlas_store
from services.atlas import reconcile, source
from services.atlas import text as T

KINDS = {"PER": "personaje", "LOC": "lugar"}
MIN_COUNT = 2
MAX_ECHOES = 12


def enabled():
    return os.environ.get("ATLAS_ML", "off").strip().lower() == "worker"


def spacy_entities(text):
    """[(label, start, end)] with spaCy's small Spanish model (loaded once per process)."""
    global _NLP
    try:
        _NLP
    except NameError:
        import spacy  # only ever in the worker

        _NLP = spacy.load(os.environ.get("ATLAS_SPACY_MODEL", "es_core_news_sm"), disable=["parser", "lemmatizer"])
    return [(e.label_, e.start_char, e.end_char) for e in _NLP(text).ents]


def fastembed_echoes(writings):
    """[(similarity, chunk_a, chunk_b)] from the lab's FastEmbed layer (themes._ml_layer), chunks as dicts."""
    from services.atlas import themes

    findings, metrics = themes._ml_layer(writings)
    chunks = themes.passages(writings)
    by_text = {}
    for c in chunks:
        by_text.setdefault(c["text"][:120], c)
    out = []
    for f in findings:
        if f.code != "eco_entre_capitulos" or len(f.evidence) < 2:
            continue
        a, b = (by_text.get(e.rstrip("…")[:120]) for e in f.evidence[:2])
        if a and b:
            out.append((None, a, b))
    return out


def _propose(run, candidates, run_id):
    """Like reconcile.propose_entities, for model proposals of a known kind (personaje / lugar)."""
    known = reconcile.known_keys(run.book_id, skip_proposals=False)
    mine = {(e.kind, T.fold_key(e.name)): e for e in AtlasEntity.query.filter_by(book_id=run.book_id, method="modelo",
                                                                               origin="generated_unconfirmed").all()}
    stats = {"created": 0, "updated": 0, "removed": 0}
    for (kind, key), c in candidates.items():
        if key in known and (kind, key) not in mine:
            continue
        if reconcile.dismissed(run.book_id, reconcile.fingerprint("entity", kind, key)):
            continue
        attrs = {"apariciones": c["count"], "primera": {"writingId": c["writing_id"], "start": c["start"], "end": c["end"], "quote": c["quote"]}}
        row = mine.pop((kind, key), None)
        if row is None:
            db.session.add(AtlasEntity(user_id=run.user_id, book_id=run.book_id, kind=kind, name=c["display"][:200], stage="buzon",
                                       attrs=attrs, origin="generated_unconfirmed", method="modelo", locked=False,
                                       author_fields=[], sync_state="ok", version=1, run_id=run_id))
            stats["created"] += 1
        else:
            applied, _ = atlas_store.apply_engine_update(row, {"attrs": attrs})
            stats["updated"] += bool(applied)
    for row in mine.values():
        if atlas_store.engine_may_delete(row) and not (row.author_fields or []):
            db.session.delete(row)
            stats["removed"] += 1
    db.session.flush()
    return stats


def analyze_run(run, ner=spacy_entities, echoes=fastembed_echoes):
    """The ML pass over a finished run's book. `ner` and `echoes` can be replaced (tests, other models)."""
    book = source.read_book(run.user_id, run.book_id, with_text=True)
    candidates = {}
    for ch in book["chapters"]:
        if ch["poem"]:
            continue
        for label, s, e in ner(ch["text"]):
            kind = KINDS.get(label)
            if not kind:
                continue
            display = ch["text"][s:e].strip()
            key = T.fold_key(display)
            if len(key) < 3:
                continue
            c = candidates.setdefault((kind, key), {"display": display, "count": 0, "writing_id": ch["writing_id"], "start": s,
                                                    "end": e, "quote": T.quote_around(ch["text"], s, e)})
            c["count"] += 1
    candidates = {k: v for k, v in candidates.items() if v["count"] >= MIN_COUNT}
    stats = {"fichas": _propose(run, candidates, run.id)}
    writings = [{"id": c["writing_id"], "chapter": c["index"] + 1, "title": c["title"], "content": c["text"]} for c in book["chapters"]]
    proposals = []
    for _sim, a, b in echoes(writings)[:MAX_ECHOES]:
        ev = [{"writingId": a["writing"], "quote": a["text"][:T.QUOTE_MAX]}, {"writingId": b["writing"], "quote": b["text"][:T.QUOTE_MAX]}]
        proposals.append({"code": "eco", "severity": "dato", "method": "modelo", "area": "resonancias",
                          "message": f"Un pasaje del capítulo {a['chapter']} y otro del capítulo {b['chapter']} se parecen mucho para el "
                                     f"modelo local. Es cercanía estadística, no una interpretación.",
                          "entity_ids": [], "evidence": ev,
                          "fingerprint": reconcile.fingerprint("eco", a["writing"], b["writing"], T.content_hash(a["text"] + b["text"])[:16])})
    reconcile.sync_findings(run.user_id, run.book_id, ["eco"], proposals, run.id)
    stats["ecos"] = len(proposals)
    scope = dict(run.scope or {})
    scope["ml_done"] = True
    scope.setdefault("stats", {})["ml"] = stats
    run.scope = scope
    db.session.commit()
    return stats


def pending_runs():
    return [r for r in AtlasRun.query.filter_by(status="done", ml=True).order_by(AtlasRun.id).all() if not (r.scope or {}).get("ml_done")]
