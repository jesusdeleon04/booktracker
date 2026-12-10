"""Atlas narrativo · the analysis queue, run in small steps (Fase 3). No Redis, no Celery.

A run (`atlas_runs`) goes through stages, a little at a time:

    plan → candidates (one writing per turn) → mentions (one changed writing per turn) → sync → graph → timeline → findings → done

`step(run, budget_ms)` does as much as fits in the budget and leaves everything it did committed, so a run
cut short (the process dies, the request times out) is picked up where it was. A step takes a lease
(`lease_until`); a run leased by somebody else is left alone until the lease runs out. Every unit of work
is idempotent: re-analysing a writing replaces its mentions, it never adds them twice.

Only writings whose version or text changed since the last analysis are read again, unless the set of
names the book's cards answer to changed (then all are). Nothing here writes in `studio_writings`.

A background thread (one per process, off with ATLAS_BACKGROUND=0, never under pytest) wakes every
10 minutes, queues the books that already have an Atlas and changed more than 5 minutes ago, and works
through the queue.
"""
import json
import os
import sys
import threading
import time
from datetime import datetime, timedelta

from sqlalchemy.exc import IntegrityError

from atlas_models import AtlasAlias, AtlasEntity, AtlasMention, AtlasRun, AtlasWritingState
from models import StudioCategory, User, Writing, db
from services.atlas import kinds, reconcile, source
from services.atlas import text as T

ALGO_VERSION = "7.0"
LEASE = timedelta(seconds=30)
DEFAULT_BUDGET_MS = 300
MIN_CANDIDATE_COUNT = 3
BACKGROUND_EVERY_S = 600
QUIET_AFTER = timedelta(minutes=5)
ACTIVE = ("queued", "running")
_lock = threading.Lock()
_thread = None


def _now():
    return datetime.utcnow()


# ── queue ───────────────────────────────────────────────────────────────────


def active_run(book_id):
    return AtlasRun.query.filter(AtlasRun.book_id == book_id, AtlasRun.status.in_(ACTIVE)).first()


def enqueue(user_id, book_id, trigger="manual"):
    """The book's active run, or a new one. One per book at a time (a unique index makes sure)."""
    run = active_run(book_id)
    if run:
        return run
    ml = os.environ.get("ATLAS_ML", "off").strip().lower() == "worker"  # Fase 10: a separate worker adds the ML layer
    run = AtlasRun(user_id=user_id, book_id=book_id, status="queued", trigger=trigger, scope={}, progress=0,
                   stage="plan", ml=ml, algo_version=ALGO_VERSION)
    db.session.add(run)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return active_run(book_id)
    return run


def run_dict(run):
    from services.serializers import iso

    scope = run.scope or {}
    return {"id": run.id, "bookId": run.book_id, "status": run.status, "stage": run.stage, "progress": round(run.progress or 0, 3),
            "trigger": run.trigger, "algoVersion": run.algo_version, "error": run.error,
            "done": scope.get("done", 0), "total": scope.get("total", 0), "stats": scope.get("stats", {}),
            "createdAt": iso(run.created_at), "startedAt": iso(run.started_at), "finishedAt": iso(run.finished_at)}


# ── forms and hashes ────────────────────────────────────────────────────────


def _forms(book_id):
    # a milestone the reading proposed is named after its mark of time («La Red · Al día siguiente»): a label, not a name to find
    forms = [(e.name, e.id, None) for e in AtlasEntity.query.filter_by(book_id=book_id).order_by(AtlasEntity.id).all()
             if not (e.kind == "hito" and "marca" in (e.attrs or {}))]
    forms += [(a.form, a.entity_id, a.id) for a in AtlasAlias.query.filter_by(book_id=book_id).order_by(AtlasAlias.id).all()]
    return forms


def _forms_hash(forms):
    return T.content_hash("\n".join(f"{T.fold_key(f)}\t{e}\t{a}" for f, e, a in sorted(forms, key=lambda x: (x[1], str(x[2]), x[0]))))


def _last_done(book_id):
    return AtlasRun.query.filter_by(book_id=book_id, status="done").order_by(AtlasRun.id.desc()).first()


# ── the stages ──────────────────────────────────────────────────────────────


def _plan(run):
    book = source.read_book(run.user_id, run.book_id, with_text=False)
    chapters = [c for c in book["chapters"]]
    forms_hash = _forms_hash(_forms(run.book_id))
    order = [[c["writing_id"], c["item_id"], c["version"], c["hash"]] for c in chapters]
    input_hash = T.content_hash(f"{ALGO_VERSION}|{forms_hash}|{order}")
    states = {s.writing_id: s for s in AtlasWritingState.query.filter_by(book_id=run.book_id).all()}
    in_book = {c["writing_id"] for c in chapters}
    for wid, s in states.items():  # out of the book or in the trash: its automatic mentions go, the state says so
        if wid not in in_book and s.in_book:
            AtlasMention.query.filter_by(book_id=run.book_id, writing_id=wid).delete(synchronize_session=False)
            s.in_book = False
    last = _last_done(run.book_id)
    changed = [c["writing_id"] for c in chapters
               if c["writing_id"] not in states or not states[c["writing_id"]].in_book
               or states[c["writing_id"]].analyzed_version != c["version"] or states[c["writing_id"]].content_hash != c["hash"]]
    run.input_hash = input_hash
    scope = {"all": [c["writing_id"] for c in chapters], "poems": [c["writing_id"] for c in chapters if c["poem"]],
             "items": {str(c["writing_id"]): c["item_id"] for c in chapters},
             "versions": {str(c["writing_id"]): [c["version"], c["hash"]] for c in chapters},
             "queue": changed, "forms": forms_hash, "cand": {}, "cand_i": 0, "done": 0, "total": len(changed), "stats": {}}
    if last is not None and (last.scope or {}).get("forms") != forms_hash:
        scope["queue"] = list(scope["all"])
        scope["total"] = len(scope["all"])
    if last is not None and last.input_hash == input_hash and not changed:
        scope["queue"], scope["total"] = [], 0
    run.scope = scope
    run.stage = "candidates"
    run.progress = 0.05


def _candidates(run, deadline):
    scope = json.loads(json.dumps(run.scope))
    all_ids, poems = scope["all"], set(scope["poems"])
    known = reconcile.known_keys(run.book_id)
    first = True
    while scope["cand_i"] < len(all_ids) and (first or time.monotonic() < deadline):
        first = False
        wid = all_ids[scope["cand_i"]]
        scope["cand_i"] += 1
        if wid in poems:  # never in poems: a capital letter opens every verse
            continue
        text = source.chapter_text(run.user_id, wid) or ""
        for key, (display, count, s, e) in T.name_candidates(text, known, min_count=1).items():
            sig, firsts = kinds.context_signals(text, display)  # the signals of its kind, counted (services/atlas/kinds.py)
            have = scope["cand"].get(key)
            if have:
                if len(have) < 9:  # a run begun by an older version
                    have.extend([{}, {}, []])
                have[1] += count
                for k, n in sig.items():
                    have[6][k] = have[6].get(k, 0) + n
                for k, q in firsts.items():
                    have[7].setdefault(k, q[2])
                if wid not in have[8]:
                    have[8].append(wid)
            else:
                scope["cand"][key] = [display, count, wid, s, e, T.quote_around(text, s, e), dict(sig),
                                      {k: q[2] for k, q in firsts.items()}, [wid]]
    run.progress = 0.05 + 0.3 * (scope["cand_i"] / max(1, len(all_ids)))
    if scope["cand_i"] >= len(all_ids):
        prose = len([w for w in all_ids if w not in poems])
        _join_surnames(scope["cand"])
        cands = {k: {"display": v[0], "count": v[1], "writing_id": v[2], "start": v[3], "end": v[4], "quote": v[5],
                     "writings": len(v[8:9] and v[8]), "of": prose,
                     "tipo": kinds.classify(v[0], v[6] if len(v) > 6 else {}, v[7] if len(v) > 7 else {})}
                 for k, v in scope["cand"].items() if v[1] >= MIN_CANDIDATE_COUNT}
        linked = []  # Bloque C8: near forms of the author's cards become «vincular» findings, not new cards
        scope["stats"]["names"] = reconcile.propose_entities(run.user_id, run.book_id, cands, run.id, linked)
        if poems:  # verse has few names: recurring images are its signal (services/atlas/motifs.py)
            from services.atlas import motifs

            texts = [{"writing_id": wid, "text": source.chapter_text(run.user_id, wid) or ""} for wid in all_ids if wid in poems]
            found = motifs.recurring_motifs(texts, reconcile.known_keys(run.book_id, skip_proposals=False) - reconcile.motif_keys(run.book_id))
            scope["stats"]["motivos"] = reconcile.propose_motifs(run.user_id, run.book_id, found, run.id, linked)
        prose_ids = [wid for wid in all_ids if wid not in poems]
        if prose_ids:  # Bloque 3: recurring motifs and lexicon themes in prose (services/atlas/prose.py)
            from services.atlas import motifs as M
            from services.atlas import prose

            texts = [{"writing_id": wid, "text": source.chapter_text(run.user_id, wid) or ""} for wid in prose_ids]
            names = reconcile.known_keys(run.book_id, skip_proposals=False) - reconcile.motif_keys(run.book_id)
            banned = {w for k in names for w in k.split()}
            if not poems:  # a mixed book keeps the poems' motifs (the same reconciler would withdraw one set for the other)
                found = prose.prose_motifs(texts, banned | M.EXTRA_STOP)
                scope["stats"]["motivos_prosa"] = reconcile.propose_motifs(run.user_id, run.book_id, found, run.id, linked)
            scope["stats"]["temas"] = reconcile.propose_themes(run.user_id, run.book_id, prose.lexicon_themes(texts), run.id, linked)
        uniq = {}
        for f in linked:
            uniq.setdefault(f["fingerprint"], f)
        reconcile.sync_findings(run.user_id, run.book_id, ["vincular_a_ficha"], list(uniq.values()), run.id)
        scope["cand"] = {}
        forms_hash = _forms_hash(_forms(run.book_id))
        if forms_hash != scope["forms"]:  # new names: every writing has to be read for them
            scope["queue"], scope["total"], scope["forms"] = list(scope["all"]), len(scope["all"]), forms_hash
        run.stage = "mentions"
    run.scope = scope


def _join_surnames(cand):
    """A lone word that is the last word of exactly one longer name joins it: «Ceth» is «Orvane Ceth» opening a sentence
    (the rule skips a sentence's first word), «Vael» is «Sienne Vael». Counts, signals and writings add up."""
    longer = {}
    for k in cand:
        if " " in k:
            longer.setdefault(k.split()[-1], []).append(k)
    for k in [k for k in cand if " " not in k]:
        homes = longer.get(k, [])
        if len(homes) != 1:
            continue
        a, b = cand[homes[0]], cand.pop(k)
        a[1] += b[1]
        if len(a) >= 9 and len(b) >= 9:
            for s, n in b[6].items():
                a[6][s] = a[6].get(s, 0) + n
            for s, q in b[7].items():
                a[7].setdefault(s, q)
            a[8] = sorted(set(a[8]) | set(b[8]))


def analyze_writing(user_id, book_id, writing_id, item_id, matcher, run_id=None):
    """Replace the automatic mentions of one writing in one book. Returns how many."""
    w = Writing.query.filter_by(id=writing_id, user_id=user_id).first()
    AtlasMention.query.filter_by(book_id=book_id, writing_id=writing_id).delete(synchronize_session=False)
    if w is None:
        return 0
    text = T.blank_media(w.content or "")
    folded = T.fold(text)
    rows = []
    for s, e, entity_id, alias_id in matcher.find(text, folded):
        rows.append(AtlasMention(user_id=user_id, book_id=book_id, entity_id=entity_id, alias_id=alias_id, writing_id=writing_id,
                                 item_id=item_id, writing_version=w.version or 1, start_pos=s, end_pos=e,
                                 quote=T.quote_around(text, s, e), method="regla", run_id=run_id))
    db.session.add_all(rows)
    state = AtlasWritingState.query.filter_by(book_id=book_id, writing_id=writing_id).first()
    if state is None:
        state = AtlasWritingState(user_id=user_id, book_id=book_id, writing_id=writing_id)
        db.session.add(state)
    state.analyzed_version, state.content_hash, state.analyzed_at, state.in_book = w.version or 1, T.content_hash(w.content or ""), _now(), True
    return len(rows)


def _mentions(run, deadline):
    scope = json.loads(json.dumps(run.scope))
    matcher = T.Matcher(_forms(run.book_id))
    queue = list(scope["queue"])
    first = True
    while queue and (first or time.monotonic() < deadline):
        first = False
        wid = queue.pop(0)
        n = analyze_writing(run.user_id, run.book_id, wid, scope["items"].get(str(wid)), matcher, run.id)
        scope["stats"]["mentions"] = scope["stats"].get("mentions", 0) + n
        scope["done"] = scope.get("done", 0) + 1
        scope["queue"] = queue
        run.scope = json.loads(json.dumps(scope))
        db.session.commit()  # each writing is a finished unit: a cut after this point does not redo it
    run.progress = 0.35 + 0.6 * (scope["done"] / max(1, scope["total"]))
    if not queue:
        run.stage = "sync"
    run.scope = scope


def _sync(run):
    """Fase 6: quotes re-anchored after edits, trash, deletions (services/atlas_sync.py)."""
    from services import atlas_sync

    scope = json.loads(json.dumps(run.scope))
    scope["stats"]["citas"] = atlas_sync.sync_book(run.user_id, run.book_id)
    run.scope = scope
    run.stage = "graph"


def _graph(run):
    """Fase 4: co-occurrence, causal connectors, possible aliases, disappearances (services/atlas_graph.py)."""
    from services import atlas_graph

    scope = json.loads(json.dumps(run.scope))
    scope["stats"]["grafo"] = atlas_graph.analyze_graph(run.user_id, run.book_id, run.id)
    from services import atlas_kin  # Bloque C1: kinship the text states and the rules of lineage

    scope["stats"]["parentesco"] = atlas_kin.analyze(run.user_id, run.book_id, run.id)
    run.scope = scope
    run.progress = 0.97
    run.stage = "timeline"


def _timeline(run):
    """Fase 5: contradictions of the story's order (services/atlas_timeline.py)."""
    from services import atlas_timeline

    scope = json.loads(json.dumps(run.scope))
    scope["stats"]["cronologia"] = atlas_timeline.analyze_timeline(run.user_id, run.book_id, run.id)
    from services import atlas_causal  # Bloque C2: the causal graph validated (after the chronology: effect before cause)

    scope["stats"]["causas"] = atlas_causal.analyze(run.user_id, run.book_id, run.id)
    run.scope = scope
    run.progress = 0.98
    run.stage = "findings"


def _findings(run):
    """Radar of seeds: the first time the text names a card that is still a seed."""
    order = {wid: i for i, wid in enumerate(run.scope["all"])}
    proposals = []
    for e in AtlasEntity.query.filter_by(book_id=run.book_id, stage="semilla").all():
        ms = AtlasMention.query.filter_by(book_id=run.book_id, entity_id=e.id).all()
        ms = [m for m in ms if m.writing_id in order]
        if not ms:
            continue
        first = min(ms, key=lambda m: (order[m.writing_id], m.start_pos))
        ev = [{"writingId": first.writing_id, "version": first.writing_version, "start": first.start_pos, "end": first.end_pos,
               "quote": first.quote or ""}]
        proposals.append({"code": "semilla_mencionada", "severity": "dato", "method": "regla", "area": "semillas",
                          "message": f"La semilla «{e.name}» ya aparece en el texto ({len(ms)} {'vez' if len(ms) == 1 else 'veces'}).",
                          "entity_ids": [e.id], "evidence": ev, "fingerprint": reconcile.fingerprint("semilla_mencionada", e.id)})
    reconcile.sync_findings(run.user_id, run.book_id, ["semilla_mencionada"], proposals, run.id)
    from services import atlas_roles  # Bloque 5: figures without a name, and the author's silent cards they may be

    scope = json.loads(json.dumps(run.scope))
    scope.setdefault("stats", {})["roles"] = atlas_roles.analyze_roles(run.user_id, run.book_id, run.id)
    from services import atlas_symbols  # Refinamiento: a hypothesis by template of what each symbol does, with its passages

    scope["stats"]["simbolos"] = atlas_symbols.analyze(run.user_id, run.book_id, run.id)
    from services import atlas_continuity  # Parte 2.1: the author's continuity rules, contrasted again with the text
    from models import StudioCategory

    owner, book = db.session.get(User, run.user_id), db.session.get(StudioCategory, run.book_id)
    if owner is not None and book is not None:
        scope["stats"]["continuidad"] = atlas_continuity.sync(owner, book, run.id)
    if owner is not None and book is not None:  # semantic families: the crossing of the author's families with the text
        from services import atlas_families

        scope["stats"]["familias"] = atlas_families.sync(owner, book, run.id)
    run.scope = scope
    run.stage = "done"


def step(run, budget_ms=DEFAULT_BUDGET_MS):
    """Advance `run` for about `budget_ms`. Safe to call from a request, a poll or the background thread."""
    if run is None or run.status not in ACTIVE:
        return run
    now = _now()
    if run.lease_until is not None and run.lease_until > now:
        return run  # somebody else is on it
    if not _lock.acquire(blocking=False):
        return run
    try:
        run.lease_until = now + LEASE
        if run.status == "queued":
            run.status, run.started_at = "running", now
        db.session.commit()
        deadline = time.monotonic() + budget_ms / 1000.0
        first = True
        while run.status == "running" and (first or time.monotonic() < deadline):  # at least one turn
            first = False
            if run.stage == "plan":
                _plan(run)
            elif run.stage == "candidates":
                _candidates(run, deadline)
            elif run.stage == "mentions":
                _mentions(run, deadline)
            elif run.stage == "sync":
                _sync(run)
            elif run.stage == "graph":
                _graph(run)
            elif run.stage == "timeline":
                _timeline(run)
            elif run.stage == "findings":
                _findings(run)
            if run.stage == "done":
                run.status, run.progress, run.finished_at = "done", 1.0, _now()
            db.session.commit()
        run.lease_until = None
        db.session.commit()
    except Exception as exc:  # a bug, not a cut: the run says so and the next one starts afresh
        db.session.rollback()
        run = db.session.get(AtlasRun, run.id)
        if run is not None:
            run.status, run.error, run.lease_until, run.finished_at = "failed", f"{type(exc).__name__}: {exc}"[:500], None, _now()
            db.session.commit()
    finally:
        _lock.release()
    return run


def run_to_end(run, budget_ms=DEFAULT_BUDGET_MS, max_steps=100000):
    for _ in range(max_steps):
        if run is None or run.status not in ACTIVE:
            break
        step(run, budget_ms)
    return run


# ── what the drawer and the footprint read ──────────────────────────────────


def footprint(user_id, book_id):
    """Cards × chapters: how many times each card is named in each chapter, in reading order."""
    book = source.read_book(user_id, book_id, with_text=False)
    chapters = book["chapters"]
    col = {c["writing_id"]: i for i, c in enumerate(chapters)}
    from services import atlas_query  # the one count of every view: mentions and anchored passages (a place counts once)

    counts = {}
    for entity_id, per in atlas_query.places_by_writing(book_id).items():
        for writing_id, n in per.items():
            if writing_id in col:
                counts.setdefault(entity_id, [0] * len(chapters))[col[writing_id]] = n
    entities = AtlasEntity.query.filter(AtlasEntity.book_id == book_id, AtlasEntity.id.in_(list(counts) or [0])).all()
    return {"chapters": [{"writingId": c["writing_id"], "itemId": c["item_id"], "title": c["title"], "index": c["index"],
                          "depth": c["depth"], "words": c["words"], "included": c["included"]} for c in chapters],
            "entities": [{"id": e.id, "name": e.name, "kind": e.kind, "stage": e.stage, "origin": e.origin, "counts": counts[e.id],
                          "total": sum(counts[e.id])} for e in sorted(entities, key=lambda e: (-sum(counts[e.id]), e.name))],
            "trashed": book["trashed"],
            # semantic families (services/atlas_families.py): where the words of each family appear, per chapter (never stored)
            "families": _family_rows(user_id, book_id, len(chapters))}


def _family_rows(user_id, book_id, n):
    from services import atlas_families

    return atlas_families.footprint_rows(user_id, book_id, n)


def drawer(user_id, book_id, writing_id):
    """What the Atlas knows about one chapter: the cards it names (with their first quote) and the book's seeds."""
    rows = AtlasMention.query.filter_by(book_id=book_id, writing_id=writing_id).order_by(AtlasMention.start_pos).all()
    by_entity = {}
    for m in rows:
        d = by_entity.setdefault(m.entity_id, {"count": 0, "first": {"start": m.start_pos, "end": m.end_pos, "quote": m.quote}})
        d["count"] += 1
    # Bloque C8: the one count of every view (mentions + passages the author anchored, a place counted once)
    from atlas_models import AtlasEvidence
    from services import atlas_query

    for ev in (AtlasEvidence.query.filter(AtlasEvidence.book_id == book_id, AtlasEvidence.writing_id == writing_id,
                                          AtlasEvidence.entity_id.isnot(None)).order_by(AtlasEvidence.start_pos).all()):
        by_entity.setdefault(ev.entity_id, {"count": 0, "first": {"start": ev.start_pos, "end": ev.end_pos, "quote": ev.quote}})
    places = atlas_query.places_by_writing(book_id, list(by_entity))
    for eid, d in by_entity.items():
        d["mentions"] = d["count"]
        d["count"] = places.get(eid, {}).get(writing_id, d["count"])
    ents = {e.id: e for e in AtlasEntity.query.filter(AtlasEntity.id.in_(list(by_entity) or [0])).all()}
    seeds = AtlasEntity.query.filter_by(book_id=book_id, stage="semilla").order_by(AtlasEntity.name).all()
    from services.atlas import vocab

    return {"bookId": book_id, "writingId": writing_id,
            "entities": [{"id": eid, "name": ents[eid].name, "kind": ents[eid].kind, "origin": ents[eid].origin,
                          "originLabel": vocab.label("origin", ents[eid].origin), **d}
                         for eid, d in sorted(by_entity.items(), key=lambda kv: kv[1]["first"]["start"]) if eid in ents],
            "seeds": [{"id": s.id, "name": s.name, "kind": s.kind, "here": s.id in by_entity} for s in seeds],
            # every mention, for the optional highlight layer of the writing machine (off by default)
            "mentions": [[m.start_pos, m.end_pos, m.entity_id] for m in rows if m.entity_id in ents]}


# ── the background thread ───────────────────────────────────────────────────


def books_with_changes(now=None):
    """(user_id, book_id) of books that already have an Atlas, changed, and have been quiet for a while."""
    now = now or _now()
    out = []
    for user_id, book_id in db.session.query(AtlasRun.user_id, AtlasRun.book_id).distinct().all():
        if active_run(book_id):
            continue
        states = {s.writing_id: s.analyzed_version for s in AtlasWritingState.query.filter_by(book_id=book_id, in_book=True).all()}
        recent = False
        changed = False
        for w in Writing.query.filter_by(user_id=user_id, category_id=book_id).all():
            if states.get(w.id) != (w.version or 1):
                changed = True
                if w.last_written_at and now - w.last_written_at < QUIET_AFTER:
                    recent = True
        if changed and not recent:
            out.append((user_id, book_id))
    return out


def background_tick(app):
    with app.app_context():
        for user_id, book_id in books_with_changes():
            if db.session.get(User, user_id) and db.session.get(StudioCategory, book_id):
                enqueue(user_id, book_id, trigger="auto")
        for run in AtlasRun.query.filter(AtlasRun.status.in_(ACTIVE)).order_by(AtlasRun.id).all():
            for _ in range(2000):
                run = step(run)
                if run is None or run.status not in ACTIVE:
                    break
                time.sleep(0.02)
        db.session.remove()


def start_background(app):
    """One thread per process; off with ATLAS_BACKGROUND=0 and always off under pytest."""
    global _thread
    if os.environ.get("ATLAS_BACKGROUND", "1") == "0" or "pytest" in sys.modules or _thread is not None:
        return None

    def loop():
        while True:
            time.sleep(BACKGROUND_EVERY_S)
            try:
                import config

                if config.atlas_heavy_enabled():
                    background_tick(app)
            except Exception as exc:  # never take the web process down
                app.logger.warning("atlas: el análisis en segundo plano falló (%s)", type(exc).__name__)

    _thread = threading.Thread(target=loop, name="atlas-runner", daemon=True)
    _thread.start()
    return _thread
