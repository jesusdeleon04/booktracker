"""Atlas narrativo · causality validated, and the chains of «¿Por qué?» (Bloque C2, 9 Dec 2026).

The relations `causa`, `consecuencia` and `motivo` of a book form one directed graph (source → what it leads to). Two kinds
of link, never mixed and always labelled:

* EXPLICIT — a connector in the text («porque», «por eso», «para que»… inside one sentence, or opening the next sentence of
  the same paragraph: services/atlas/equivalence.py), with its sentence as quote; or a link the author wrote or confirmed
  (their decision);
* INFERRED — a chain of explicit links (A → B → C says A leads to C through B): computed when asked, with its chain and a
  confidence that is the product of the links' (declared below), never stored.

Optional subtypes of a cause (detonante, condición) are relation types over the base `causa` (the menus of Bloque A).

Validation, as findings (method regla, the quotes of the links, the rule and its premises):
* `causal_ciclo` — a cycle of causes (aviso). A cycle whose links the author marked as one intentional loop
  (`causalLoops`: relation id → group, in the book's menus) is a loop, not a finding;
* `efecto_antes_que_causa` — both ends are milestones and the story order of the chronology (its STN) puts the effect
  strictly before the cause (aviso);
* `hecho_sin_causa` / `hecho_sin_consecuencia` — one of the author's milestones in a causal graph of 3 or more links with
  nothing that causes it, or that it leads to (sugerencia, never an error).
"""
from collections import defaultdict, deque

from atlas_models import AtlasEntity, AtlasRelation
from services import atlas_store as store
from services.atlas import reconcile, source

CAUSAL = ("causa", "consecuencia", "motivo")
CAUSAL_CODES = ["causal_ciclo", "efecto_antes_que_causa", "hecho_sin_causa", "hecho_sin_consecuencia"]
CONFIDENCE = {"tuya": 1.0, "frase": 0.7, "contiguas": 0.55}
MIN_LINKS_FOR_GAPS = 3
MAX_DEPTH = 8
RULES = {
    "frase": "un conector causal dentro de una frase («porque», «por eso», «para que»…): la carta antes o después del conector",
    "contiguas": "una frase que empieza con un conector de consecuencia («Por eso…») enlaza la última ficha de la frase anterior "
                 "del mismo párrafo con la primera de esta (distancia 1)",
    "inferida": "una cadena de enlaces explícitos: si A lleva a B y B lleva a C, A lleva a C a través de B; confianza = producto de "
                f"las de cada enlace (tuyo {CONFIDENCE['tuya']}, conector en la frase {CONFIDENCE['frase']}, entre frases seguidas {CONFIDENCE['contiguas']})",
}


def _cfg(user_id, book_id):
    from services import atlas_coding

    return atlas_coding.read_atlas(user_id, book_id)


def links(user_id, book_id, cfg=None):
    from services import atlas_kin

    cfg = cfg if cfg is not None else _cfg(user_id, book_id)
    tags = cfg.get("relationTags") or {}
    loops = cfg.get("causalLoops") or {}
    t = atlas_kin.types(user_id, book_id, cfg)
    rows = AtlasRelation.query.filter(AtlasRelation.book_id == book_id, AtlasRelation.type.in_(CAUSAL)).order_by(AtlasRelation.id).all()
    q = atlas_kin.quotes_of(book_id, [r.id for r in rows])
    out = []
    for r in rows:
        mine = r.origin != "generated_unconfirmed" or bool(r.locked)
        across = "entre frases seguidas" in (r.label or "")
        basis = "tuya" if mine else "texto"
        conf = CONFIDENCE["tuya"] if mine else CONFIDENCE["contiguas" if across else "frase"]
        key = tags.get(str(r.id))
        out.append({"id": r.id, "a": r.source_id, "b": r.target_id, "type": r.type, "key": key, "subLabel": (t.get(key) or {}).get("label"),
                    "connector": r.label or "", "origin": r.origin, "originLabel": store.vocab.label("origin", r.origin), "method": r.method,
                    "basis": basis, "kind": "explicita", "distance": 1 if across else 0, "confidence": conf,
                    "rule": None if mine else RULES["contiguas" if across else "frase"], "loop": loops.get(str(r.id)), "quotes": q.get(r.id, [])})
    return out


def _cycles(nodes, out_edges):
    """One cycle per strongly connected component of more than one node (Tarjan, iterative) → [[edge, …]]."""
    index, low, on, stack, comps, counter = {}, {}, set(), [], [], [0]
    for root in sorted(nodes):
        if root in index:
            continue
        work = [(root, iter(sorted(out_edges.get(root, {}))))]
        index[root] = low[root] = counter[0]
        counter[0] += 1
        stack.append(root)
        on.add(root)
        while work:
            v, it = work[-1]
            w = next(it, None)
            if w is not None:
                if w not in index:
                    index[w] = low[w] = counter[0]
                    counter[0] += 1
                    stack.append(w)
                    on.add(w)
                    work.append((w, iter(sorted(out_edges.get(w, {})))))
                elif w in on:
                    low[v] = min(low[v], index[w])
                continue
            work.pop()
            if work:
                low[work[-1][0]] = min(low[work[-1][0]], low[v])
            if low[v] == index[v]:
                comp = []
                while True:
                    x = stack.pop()
                    on.discard(x)
                    comp.append(x)
                    if x == v:
                        break
                if len(comp) > 1:
                    comps.append(set(comp))
    out = []
    for comp in comps:  # a concrete cycle inside the component: BFS back to its smallest node
        start = min(comp)
        prev, queue = {start: None}, deque([start])
        found = None
        while queue and found is None:
            v = queue.popleft()
            for w, ed in sorted(out_edges.get(v, {}).items()):
                if w not in comp:
                    continue
                if w == start:
                    found = (v, ed)
                    break
                if w not in prev:
                    prev[w] = (v, ed)
                    queue.append(w)
        if found is None:
            continue
        path, (v, ed) = [found[1]], found
        while prev[v] is not None:
            v, e2 = prev[v]
            path.append(e2)
        out.append(list(reversed(path)))
    return out


def _story_before(user_id, book_id):
    """{(x, y)} pairs of milestones the chronology's story order puts x strictly before y (reachability over its Hasse)."""
    from services import atlas_timeline

    try:
        t = atlas_timeline.timeline_payload(user_id, book_id, with_causes=False)
    except Exception as exc:  # noqa: BLE001 — a timeline that cannot be computed simply gives no order
        import logging

        logging.getLogger(__name__).warning("atlas_causal: sin cronología (%s)", exc)
        return set(), {}
    succ = defaultdict(set)
    for a, b in t["story"]["hasse"]:
        succ[a].add(b)
    before = set()
    for x in list(succ):
        seen, queue = set(), deque(succ[x])
        while queue:
            y = queue.popleft()
            if y in seen:
                continue
            seen.add(y)
            before.add((x, y))
            queue.extend(succ.get(y, ()))
    return before, t


def analyze(user_id, book_id, run_id=None, book=None):
    from services import atlas_kin

    book = book or source.read_book(user_id, book_id, with_text=True)
    ls = links(user_id, book_id)
    ents = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book_id).all()}
    name = lambda i: f"«{ents[i].name}»" if i in ents else "«?»"  # noqa: E731
    out_edges = defaultdict(dict)
    for ed in ls:
        out_edges[ed["a"]].setdefault(ed["b"], ed)
    nodes = {ed["a"] for ed in ls} | {ed["b"] for ed in ls}
    proposals, stats = [], {"enlaces": len(ls), "ciclos": 0, "bucles": 0, "sin_cita": 0}

    def finding(code, severity, rule, message, ids, prem, conf=0.95):
        texts = [q for p in prem for q in p["quotes"]][:3]
        if not texts:
            texts = atlas_kin.basis_quotes(book_id, book["chapters"], ids)
        if not texts:
            stats["sin_cita"] += 1
            return
        evidence = texts + [{"kind": "premisa", "relationId": p["id"], "origin": p["origin"], "method": p["method"],
                             "desc": f"{name(p['a'])} → {name(p['b'])} ({p['subLabel'] or p['type']}{', «' + p['connector'] + '»' if p['connector'] else ''})"}
                            for p in prem] + [{"kind": "regla", "rule": rule, "method": "regla", "confidence": conf}]
        proposals.append({"code": code, "severity": severity, "method": "regla", "area": "relaciones", "message": message,
                          "entity_ids": sorted(set(ids)), "evidence": evidence,
                          "fingerprint": reconcile.fingerprint("causal", code, *sorted(set(ids)))})

    for cyc in _cycles(nodes, out_edges):
        groups = {ed.get("loop") for ed in cyc}
        if None not in groups and len(groups) == 1:
            stats["bucles"] += 1
            continue
        stats["ciclos"] += 1
        chain = [cyc[0]["a"]] + [ed["b"] for ed in cyc]
        finding("causal_ciclo", "aviso", "un ciclo en el grafo de causas (A lleva a B … y algo lleva de nuevo a A)",
                "Las causas dan la vuelta: " + " → ".join(name(i) for i in chain) + ". Si es un bucle a propósito, márcalo como bucle "
                "en «¿Por qué?».", chain, cyc)
    hitos = {i for i in nodes if i in ents and ents[i].kind == "hito"}
    if any(ed["a"] in hitos and ed["b"] in hitos for ed in ls):
        before, _t = _story_before(user_id, book_id)
        for ed in ls:
            if ed["a"] in hitos and ed["b"] in hitos and (ed["b"], ed["a"]) in before:
                finding("efecto_antes_que_causa", "aviso", "el orden de la historia (la cronología) pone el efecto antes que su causa",
                        f"{name(ed['b'])} es efecto de {name(ed['a'])}, pero la cronología lo sitúa antes.", [ed["a"], ed["b"]], [ed])
    if len(ls) >= MIN_LINKS_FOR_GAPS:
        incoming = defaultdict(list)
        for ed in ls:
            incoming[ed["b"]].append(ed)
        for h in sorted(hitos):
            e = ents[h]
            if e.origin == "generated_unconfirmed":
                continue  # «hechos clave»: the author's milestones only
            if not incoming[h] and out_edges.get(h):
                finding("hecho_sin_causa", "sugerencia", "un hito tuyo que lleva a algo y que nada causa (en un grafo de causas de 3 o más enlaces)",
                        f"{name(h)} lleva a {', '.join(name(b) for b in sorted(out_edges[h]))}, pero nada en el Atlas lo causa. ¿Hay un porqué?",
                        [h], list(out_edges[h].values()), 0.5)
            if incoming[h] and not out_edges.get(h):
                finding("hecho_sin_consecuencia", "sugerencia", "un hito tuyo causado por algo que no lleva a nada (en un grafo de 3 o más enlaces)",
                        f"{name(h)} tiene causa ({', '.join(name(x['a']) for x in incoming[h])}) y ninguna consecuencia en el Atlas.",
                        [h], incoming[h], 0.5)
    reconcile.sync_findings(user_id, book_id, CAUSAL_CODES, proposals, run_id)
    stats["hallazgos_causales"] = len(proposals)
    return stats


def why_payload(user, book, entity_id, depth=MAX_DEPTH):
    """Backwards (its causes) and forwards (its consequences) from one card: steps with their quotes, roots, sinks, the
    longest chain through it, and the inferred links (chains of 2 or more steps), each with its chain and confidence."""
    e = store.entity_row(user, book, entity_id)
    ls = links(user.id, book.id)
    ents = {x.id: x for x in AtlasEntity.query.filter_by(book_id=book.id).all()}
    fwd, back = defaultdict(list), defaultdict(list)
    for ed in ls:
        fwd[ed["a"]].append(ed)
        back[ed["b"]].append(ed)

    def walk(start, nxt, end):
        """BFS by levels → (steps [{level, edge}], reached {node: (level, chain of edges)})."""
        reached, steps, queue = {start: (0, [])}, [], deque([start])
        while queue:
            v = queue.popleft()
            lv, chain = reached[v]
            if lv >= depth:
                continue
            for ed in sorted(nxt[v], key=lambda x: x["id"]):
                w = ed[end]
                steps.append({"level": lv + 1, "edge": ed["id"]})
                if w not in reached:
                    reached[w] = (lv + 1, chain + [ed])
                    queue.append(w)
        return steps, reached

    causes, up = walk(e.id, back, "a")
    effects, down = walk(e.id, fwd, "b")
    used = {s["edge"] for s in causes + effects}
    roots = sorted(i for i in up if i != e.id and not back.get(i))
    sinks = sorted(i for i in down if i != e.id and not fwd.get(i))

    def longest(start, nxt, end):
        memo = {}

        def go(v, seen):
            if v in memo:
                return memo[v]
            out = []
            for ed in nxt[v]:
                w = ed[end]
                if w in seen:
                    continue
                cand = [ed] + go(w, seen | {w})
                if len(cand) > len(out):
                    out = cand
            memo[v] = out
            return out
        return go(start, {start})

    before, after = longest(e.id, back, "a"), longest(e.id, fwd, "b")
    chain = [x["id"] for x in reversed(before)] + [x["id"] for x in after]
    inferred = []
    for reached, direction in ((up, "causa"), (down, "consecuencia")):
        for node, (lv, path) in sorted(reached.items()):
            if lv < 2:
                continue
            conf = 1.0
            for ed in path:
                conf *= ed["confidence"]
            inferred.append({"node": node, "name": ents[node].name if node in ents else "?", "direction": direction, "steps": lv,
                             "chain": [ed["id"] for ed in (reversed(path) if direction == "causa" else path)],
                             "confidence": round(conf, 3), "kind": "inferida", "rule": RULES["inferida"]})
    nodes = sorted({e.id, *up, *down})
    return {"entity": {"id": e.id, "name": e.name, "kind": e.kind},
            "nodes": [{"id": i, "name": ents[i].name, "kind": ents[i].kind, "origin": ents[i].origin} for i in nodes if i in ents],
            "edges": [ed for ed in ls if ed["id"] in used], "causes": causes, "consequences": effects, "roots": roots, "sinks": sinks,
            "longest": chain, "inferred": inferred, "rules": RULES,
            "note": "Explícito: un conector del texto o tu decisión. Inferido: una cadena de enlaces explícitos, calculada ahora y no guardada."}


def set_loop(user, book, data):
    """Mark (or unmark, with group empty) some causal links as one intentional loop (logged in the menus, undoable)."""
    from services import atlas_coding

    ids = [store._int(x, "la relación", allow_none=False) for x in (data.get("relationIds") or [])]
    rows = {r.id for r in AtlasRelation.query.filter(AtlasRelation.book_id == book.id, AtlasRelation.type.in_(CAUSAL),
                                                    AtlasRelation.id.in_(ids or [0])).all()}
    if not ids or rows != set(ids):
        raise store.AtlasError("Elige relaciones causales de este libro.")
    group = store._text(data.get("group"), "el nombre del bucle", 40) or ""
    loops = dict(atlas_coding.read_atlas(user.id, book.id).get("causalLoops") or {})
    for i in ids:
        if group:
            loops[str(i)] = group
        else:
            loops.pop(str(i), None)
    atlas_coding.put_config(user, book, {"causalLoops": loops})
    analyze(user.id, book.id)
    from models import db

    db.session.commit()
    return {"causalLoops": loops}
