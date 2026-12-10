"""Atlas narrativo · graph, equivalences and resonances of a book (Fase 4).

`analyze_graph(user_id, book_id, run_id)` is a stage of the analysis run: it reads the book's mentions and
text and, through the reconciler, leaves proposals that the author confirms or dismisses:

* `coaparece` relations (method estadistica, weight = Dunning's G²) between cards named together in the
  same sentence, paragraph or scene far more than chance would say;
* `causa` / `consecuencia` / `motivo` relations (method heuristica) from connectors inside one sentence,
  each with a `posible_causa` finding that quotes the sentence;
* findings `posible_alias` (two cards that may be one: names, hypocoristics, diminutives, appositions —
  never joined on their own, and a dismissed pair is never joined transitively either), `posible_relacion`,
  `desaparece` (a frequent card absent for long) and `lugar_sin_base` (a place named often with an empty card).

`graph_payload` and `resonances_payload` are what the API serves; they are computed on demand, never stored.
"""
from collections import defaultdict

from atlas_models import AtlasAlias, AtlasEntity, AtlasMention, AtlasRelation
from models import db
from services import atlas_store
from services.atlas import equivalence, network, reconcile, source
from services.atlas import text as T

G2_SHORT = 3.84  # p < 0.05, one degree of freedom
TRIVIAL_WEIGHT = 3  # Parte 2.3: a causal connector between cards with fewer places than this is a loose one
NL = chr(10)
FINDING_CODES = ["posible_alias", "posible_relacion", "posible_causa", "desaparece", "lugar_sin_base"]
ENGINE_RELATION_TYPES = ("coaparece", "causa", "consecuencia", "motivo")
MAX_COOCCURRENCE_RELATIONS = 400
MAX_RELATION_FINDINGS = 10
RULE_STRENGTH = {"aposicion": 0, "inclusion": 1, "hipocoristico": 2, "diminutivo": 3}
RULE_TEXT = {"aposicion": "el texto los presenta como la misma persona", "inclusion": "un nombre contiene al otro",
             "hipocoristico": "uno es el hipocorístico del otro", "diminutivo": "uno es el diminutivo del otro"}


def _mentions_by_writing(book_id):
    out = defaultdict(list)
    for m in AtlasMention.query.filter_by(book_id=book_id).all():
        out[m.writing_id].append((m.start_pos, m.end_pos, m.entity_id, m.alias_id, m.writing_version))
    for v in out.values():
        v.sort()
    return out


def _counts(chapters, by_writing):
    col = {c["writing_id"]: i for i, c in enumerate(chapters)}
    counts = defaultdict(lambda: [0] * len(chapters))
    for wid, hits in by_writing.items():
        if wid in col:
            for h in hits:
                counts[h[2]][col[wid]] += 1
    return counts


def _ev(ch, s, e, text=None):
    text = ch["text"] if text is None else text
    return {"writingId": ch["writing_id"], "version": ch["version"], "start": s, "end": e,
            "quote": text[s:e].strip()[:T.QUOTE_MAX]}


def _engine_relation(user_id, book_id, src, dst, rtype, method, weight, label, run_id, existing):
    """Create or refresh one engine relation (never over what the author touched). Returns the row or None."""
    key = (src, dst, rtype)
    row = existing.pop(key, None)
    fp = reconcile.fingerprint("relation", rtype, src, dst)
    if reconcile.dismissed(book_id, fp):
        return None
    if row is None:
        row = AtlasRelation(user_id=user_id, book_id=book_id, source_id=src, target_id=dst, type=rtype, directed=rtype != "coaparece",
                            sign=0, label=label[:200], weight=weight, origin="generated_unconfirmed", method=method, locked=False,
                            author_fields=[], sync_state="ok")
        db.session.add(row)
    else:
        atlas_store.apply_engine_update(row, {"weight": weight, "label": label[:200]})
    return row


def analyze_graph(user_id, book_id, run_id=None):
    book = source.read_book(user_id, book_id, with_text=True)
    chapters = book["chapters"]
    by_writing = _mentions_by_writing(book_id)
    entities = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book_id).all()}
    relations = AtlasRelation.query.filter_by(book_id=book_id).all()
    stats = {}

    # ── co-occurrence in sentences, paragraphs and scenes ──
    levels = {"frase": [], "parrafo": [], "escena": []}
    causal, appos = [], []
    matcher = None
    for ch in chapters:
        hits = [(s, e, eid, aid) for s, e, eid, aid, _v in by_writing.get(ch["writing_id"], [])]
        seg = T.segment(ch["text"], poem=ch["poem"])
        for name, spans in (("frase", seg["sentences"]), ("parrafo", seg["paragraphs"]), ("escena", seg["scenes"])):
            units = defaultdict(set)
            for s, e, eid, _a in hits:
                u = T.unit_of(spans, s)
                if u >= 0:
                    units[u].add(eid)
            levels[name] += list(units.values()) + [set()] * max(0, len(spans) - len(units))
        if not ch["poem"]:
            for src, dst, rtype, conn, s, e in equivalence.causal_links(ch["text"], seg["sentences"], hits):
                causal.append((src, dst, rtype, conn, _ev(ch, s, e), 0))
            for src, dst, rtype, conn, s, e, dist in equivalence.causal_links_across(ch["text"], seg["sentences"], seg["paragraphs"], hits):
                causal.append((src, dst, rtype, conn, _ev(ch, s, e), dist))  # Bloque C2: between two sentences in a row
            if hits:
                if matcher is None:
                    forms = [(e.name, e.id, None) for e in entities.values()]
                    forms += [(a.form, a.entity_id, a.id) for a in AtlasAlias.query.filter_by(book_id=book_id).all()]
                    matcher = T.Matcher(forms)
                for a, b, s, e in equivalence.appositions(ch["text"], matcher):
                    appos.append((a, b, _ev(ch, s, e)))
    # Adaptive threshold, declared: G² ≥ 10,83 (p < 0,001) in books with 400 units or more of a level;
    # G² ≥ 3,84 (p < 0,05) in short books and poems, where 0,001 would never be reached.
    poetry = bool(chapters) and all(ch["poem"] for ch in chapters)
    best = {}
    for level, units in levels.items():
        threshold = network.G2_CRITICAL if len(units) >= 400 else G2_SHORT
        for a, b, together, score in network.cooccurrence(units, threshold=threshold):
            if (a, b) not in best or score > best[(a, b)][1]:
                best[(a, b)] = (together, score, "verso" if poetry and level == "frase" else level, threshold)
    stats["umbral_g2"] = {lv: (network.G2_CRITICAL if len(u) >= 400 else G2_SHORT) for lv, u in levels.items()}

    declared = {frozenset((r.source_id, r.target_id)) for r in relations
                if r.origin != "generated_unconfirmed" or (r.label or "").startswith("familia «")}  # a family's proposal holds its pair
    existing = {(r.source_id, r.target_id, r.type): r for r in relations
                if r.origin == "generated_unconfirmed" and r.type in ENGINE_RELATION_TYPES and r.method in ("estadistica", "heuristica")}
    kept = set()
    ranked = sorted(best.items(), key=lambda kv: -kv[1][1])[:MAX_COOCCURRENCE_RELATIONS]
    rel_findings = []
    for (a, b), (together, score, level, threshold) in ranked:
        if a not in entities or b not in entities or frozenset((a, b)) in declared:
            continue
        src, dst = min(a, b), max(a, b)
        row = _engine_relation(user_id, book_id, src, dst, "coaparece", "estadistica", round(score, 2),
                               f"juntos en {together} {level}s (G² {score:.1f} ≥ {threshold:.2f})", run_id, existing)
        if row is not None:
            kept.add((src, dst, "coaparece"))
        if len(rel_findings) < MAX_RELATION_FINDINGS and score >= 2 * network.G2_CRITICAL:
            rel_findings.append({"code": "posible_relacion", "severity": "sugerencia", "method": "estadistica", "area": "relaciones",
                                 "message": f"«{entities[a].name}» y «{entities[b].name}» aparecen juntos en {together} "
                                            f"{level}s, mucho más de lo que daría el azar (G² = {score:.1f}). ¿Hay una relación entre ellos?",
                                 "entity_ids": [src, dst], "evidence": [],
                                 "fingerprint": reconcile.fingerprint("posible_relacion", src, dst)})
    stats["coaparece"] = len(kept)

    causa_findings = []
    causal_quotes = []
    seen_causal = set()
    weight = {eid: sum(row) for eid, row in _counts(chapters, by_writing).items()}

    def light(eid):  # Parte 2.3: a card of little weight — few places, or an unconfirmed motif / unassigned proposal
        e = entities[eid]
        return weight.get(eid, 0) < TRIVIAL_WEIGHT or (e.origin == "generated_unconfirmed" and e.kind in ("simbolo", "tema", "sin_asignar"))

    for src, dst, rtype, conn, ev, dist in causal:
        if (src, dst, rtype) in seen_causal or src not in entities or dst not in entities:
            continue
        seen_causal.add((src, dst, rtype))
        label = conn if not dist else f"{conn} (entre frases seguidas)"
        row = _engine_relation(user_id, book_id, src, dst, rtype, "heuristica", 1.0 if not dist else 0.8, label, run_id, existing)
        if row is not None:
            kept.add((src, dst, rtype))
            causal_quotes.append((row, ev))
        trivial = light(src) or light(dst)
        causa_findings.append({"code": "posible_causa", "severity": "dato" if trivial else "sugerencia", "method": "heuristica", "area": "relaciones",
                               "message": f"Por «{conn}»{' (entre dos frases seguidas del párrafo)' if dist else ''}: «{entities[src].name}» → «{entities[dst].name}» ({rtype})."
                                          + (f" Conector suelto entre fichas de poco peso (menos de {TRIVIAL_WEIGHT} lugares o propuesta sin confirmar): va al final." if trivial else ""),
                               "entity_ids": [src, dst], "evidence": [ev],
                               "fingerprint": reconcile.fingerprint("posible_causa", src, dst, rtype)})
    stats["causales"] = len(seen_causal)
    for row in existing.values():  # what the engine proposed before and no longer finds
        if atlas_store.engine_may_delete(row) and not (row.author_fields or []):
            db.session.delete(row)
    db.session.flush()
    _quote_engine_relations(user_id, book_id, causal_quotes)

    # ── possible aliases (never merged on their own) ──
    alias_findings = []
    names = defaultdict(list)
    for e in entities.values():
        names[e.id].append(e.name)
    for a in AtlasAlias.query.filter_by(book_id=book_id).all():
        names[a.entity_id].append(a.form)
    pairs = []
    for a, b, ev in appos:
        if a in entities and b in entities and entities[a].kind == entities[b].kind:
            pairs.append((RULE_STRENGTH["aposicion"], min(a, b), max(a, b), "aposicion", ev))
    by_kind = defaultdict(list)
    for e in entities.values():
        if e.kind not in ("sin_asignar", "nota", "idea"):
            by_kind[e.kind].append(e.id)
    for kind, ids in by_kind.items():
        ids.sort()
        if len(ids) > 1500:  # the pairwise rule is quadratic; very large books keep the textual rule only
            continue
        for i, a in enumerate(ids):
            for b in ids[i + 1:]:
                rule = next((r for x in names[a] for y in names[b] for r in [equivalence.name_rule(x, y)] if r), None)
                if rule:
                    pairs.append((RULE_STRENGTH[rule], a, b, rule, None))
    cannot = [(a, b) for _s, a, b, _r, _e in pairs if reconcile.dismissed(book_id, reconcile.fingerprint("posible_alias", a, b))]
    uf = network.ConstrainedUnionFind(cannot)
    done = set()
    for strength, a, b, rule, ev in sorted(pairs, key=lambda p: (p[0], p[1], p[2])):
        if (a, b) in done or not uf.union(a, b):
            continue
        done.add((a, b))
        alias_findings.append({"code": "posible_alias", "severity": "sugerencia", "method": "regla" if rule == "aposicion" else "heuristica",
                               "area": "fichas", "message": f"«{entities[a].name}» y «{entities[b].name}» podrían ser la misma ficha: "
                                                            f"{RULE_TEXT[rule]}. Si lo son, fusiónalas.",
                               "entity_ids": [a, b], "evidence": [ev] if ev else [],
                               "fingerprint": reconcile.fingerprint("posible_alias", a, b)})
    stats["posibles_alias"] = len(alias_findings)

    # ── footprint: disappearances and places without a card ──
    counts = _counts(chapters, by_writing)
    other = []
    col_of = {c["writing_id"]: i for i, c in enumerate(chapters)}
    for eid, row in counts.items():
        e = entities.get(eid)
        if e is None or e.stage == "archivada":
            continue
        gap = network.disappearances(row)
        if gap:
            i, j = gap
            ch = chapters[i - 1]
            last = [h for h in by_writing.get(ch["writing_id"], []) if h[2] == eid][-1]
            other.append({"code": "desaparece", "severity": "sugerencia", "method": "estadistica", "area": "huella",
                          "message": f"«{e.name}» aparece en {sum(1 for x in row if x)} capítulos y luego falta durante {j - i} "
                                     f"seguidos{' hasta el final' if j == len(row) else ''}. ¿Es a propósito?",
                          "entity_ids": [eid], "evidence": [_ev(ch, *T_span(ch["text"], last[0], last[1]))],
                          "fingerprint": reconcile.fingerprint("desaparece", eid, i)})
        if e.kind == "lugar" and sum(row) >= 5 and not (e.notes or "").strip() and not (e.attrs or {}):
            other.append({"code": "lugar_sin_base", "severity": "dato", "method": "regla", "area": "fichas",
                          "message": f"«{e.name}» se nombra {sum(row)} veces y su ficha está vacía: ¿cómo es ese lugar?",
                          "entity_ids": [eid], "evidence": [], "fingerprint": reconcile.fingerprint("lugar_sin_base", eid)})
    reconcile.sync_findings(user_id, book_id, FINDING_CODES, alias_findings + rel_findings + causa_findings + other, run_id)
    del col_of
    return stats


def _quote_engine_relations(user_id, book_id, pairs):
    """Bloque C2: the sentence a causal proposal comes from, as an `atlas_evidence` quote of the relation (unconfirmed),
    so every step of «¿Por qué?» shows its passage. Only the engine's own quote is refreshed."""
    from atlas_models import AtlasEvidence

    for row, ev in pairs:
        old = AtlasEvidence.query.filter_by(book_id=book_id, relation_id=row.id).all()
        if any(o.origin != "generated_unconfirmed" for o in old) or any(o.quote == ev["quote"] for o in old):
            continue
        for o in old:
            db.session.delete(o)
        db.session.add(AtlasEvidence(user_id=user_id, book_id=book_id, relation_id=row.id, writing_id=ev["writingId"],
                                     writing_version=ev["version"], start_pos=ev["start"], end_pos=ev["end"], quote=ev["quote"][:300],
                                     origin="generated_unconfirmed", sync_state="ok"))
    db.session.flush()


def T_span(text, s, e):
    """The sentence around a mention as (start, end), for a quote."""
    q = T.quote_around(text, s, e)
    start = text.find(q, max(0, s - T.QUOTE_MAX))
    return (start, start + len(q)) if start >= 0 else (s, e)


# ── what the API serves ─────────────────────────────────────────────────────


def _presence(user_id, book_id):
    book = source.read_book(user_id, book_id, with_text=False)
    chapters = book["chapters"]
    counts = _counts(chapters, _mentions_by_writing(book_id))
    return chapters, counts


def graph_payload(user_id, book_id):
    chapters, counts = _presence(user_id, book_id)
    entities = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book_id).all()}
    rels = AtlasRelation.query.filter_by(book_id=book_id).all()
    adj = network.adjacency(entities, [(r.source_id, r.target_id) for r in rels])
    bc = network.betweenness({k: {x: 1 for x in v} for k, v in adj.items()}) if len(adj) <= 2000 else {}
    cores = network.k_cores(adj)
    arts = network.articulation_points({k: {x: 1 for x in v} for k, v in adj.items()})
    bridges = network.bridges(adj)
    n = len(chapters)
    thirds = [range(0, n // 3), range(n // 3, 2 * n // 3), range(2 * n // 3, n)] if n >= 3 else [range(0, n)]
    nodes = []
    for eid, e in entities.items():
        row = counts.get(eid, [0] * n)
        gap = network.disappearances(row) if n else None
        nodes.append({"id": eid, "name": e.name, "kind": e.kind, "stage": e.stage, "origin": e.origin,
                      "originLabel": atlas_store.vocab.label("origin", e.origin), "mentions": sum(row),
                      "chapters": sum(1 for x in row if x), "degree": len(adj.get(eid, ())),
                      "betweenness": round(bc.get(eid, 0.0), 4), "core": cores.get(eid, 0), "articulation": eid in arts,
                      "concentration": network.concentration(row), "disappears": list(gap) if gap else None,
                      "spansParts": bool(n >= 3 and all(any(row[i] for i in t) for t in (thirds[0], thirds[-1])))})
    edges = [{"id": r.id, "source": r.source_id, "target": r.target_id, "type": r.type, "directed": bool(r.directed),
              "sign": r.sign, "weight": r.weight, "label": r.label or "", "origin": r.origin, "method": r.method,
              "bridge": frozenset((r.source_id, r.target_id)) in bridges, "locked": bool(r.locked)} for r in rels]
    diagnostic = {"entities": len(entities), "mentioned": sum(1 for x in nodes if x["mentions"]), "withRelations": sum(1 for x in nodes if x["degree"]),
                  "edges": len(edges), "chapters": len(chapters), "analyzed": bool(counts) or bool(edges)}
    omitted = {}
    for x in nodes:  # Bloque 5: noise out of the drawing (only the engine's own unconfirmed proposals; never the author's)
        why = noise_reason(entities[x["id"]], counts.get(x["id"]), n, poetry=bool(chapters) and all(c["poem"] for c in chapters))
        if why:
            omitted[x["id"]] = {"id": x["id"], "name": x["name"], "kind": x["kind"], "reason": why}
    if omitted:
        nodes = [x for x in nodes if x["id"] not in omitted]
        edges = [r for r in edges if r["source"] not in omitted and r["target"] not in omitted]
    diagnostic["omitted"] = sorted(omitted.values(), key=lambda o: o["name"])
    diagnostic["noiseRule"] = NOISE_RULE
    return {"diagnostic": diagnostic, "nodes": sorted(nodes, key=lambda x: (-x["mentions"], x["name"])), "edges": edges,
            "chapters": [{"writingId": c["writing_id"], "title": c["title"], "index": c["index"], "words": c["words"]} for c in chapters],
            "bipartite": [{"entity": eid, "chapters": [i for i, x in enumerate(row) if x]} for eid, row in counts.items() if eid in entities]}


# Everyday nouns with no narrative weight of their own (declared and extendable): an engine proposal with one of these
# names does not draw in Relaciones. The author's cards and the confirmed ones always do, whatever their name.
GENERIC = set("""cosa cosas vez veces dia dias tiempo momento rato lugar parte forma manera modo gente persona personas mano manos
ojo ojos cabeza cara pie pies voz cuerpo brazo brazos pelo boca palabra palabras nada algo todo mundo año años hora horas noche
tarde mañana semana mes lado fondo punto caso hecho idea cosa vida""".split())
NOUN_MAX_WORDS = 4
SPREAD = 0.8  # present in 80 % or more of the chapters, evenly: everywhere, so it says nothing in particular
NOISE_RULE = (f"Se omiten del dibujo las propuestas sin confirmar que son sustantivos cotidianos (lista declarada), frases de más de "
              f"{NOUN_MAX_WORDS} palabras o con un verbo conjugado, o palabras presentes en el {int(SPREAD * 100)} % o más de los "
              f"capítulos sin concentrarse en ninguno (en libros de 5 o más; en un poemario solo las frases largas). Lo tuyo y lo confirmado no se omite nunca.")


def noise_reason(e, row, n, poetry=False):
    """Why an engine proposal is noise in the drawing, or None (services/atlas_graph.NOISE_RULE). In a book of poems the
    recurring images are the signal: only long phrases are left out there."""
    if e is None or e.origin != "generated_unconfirmed" or e.locked or (e.kind == "hito" and "marca" in (e.attrs or {})):
        return None  # the author's and the confirmed never; a milestone of the reading is named after its sentence on purpose
    words = e.name.split()
    if len(words) > NOUN_MAX_WORDS:
        return "frase larga"
    if any(w[:1].islower() and T._looks_verb(w) for w in words[1:]):
        return "frase con verbo"
    if poetry:
        return None
    if T.fold_key(e.name) in GENERIC:
        return "sustantivo cotidiano"
    if e.kind in ("simbolo", "tema") and row and n >= 5:
        present = sum(1 for x in row if x)
        if present / n >= SPREAD and network.concentration(row) < 0.35:
            return "en casi todos los capítulos, sin concentrarse"
    return None


def resonances_payload(user_id, book_id, color="categoria", kinds=None, origin=None):
    chapters, counts = _presence(user_id, book_id)
    entities = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book_id).all()}
    presence = {}
    for eid, row in counts.items():
        e = entities.get(eid)
        if e is None or (kinds and e.kind not in kinds):
            continue
        if origin == "mine" and e.origin == "generated_unconfirmed":
            continue
        if origin and origin not in ("mine",) and e.origin != origin:
            continue
        presence[eid] = {"kind": e.kind, "origin": e.origin, "counts": row}
    # Adaptive, declared: in books of fewer than 8 chapters consecutive chapters count too (min_gap 1).
    min_gap = 1 if len(chapters) < 8 else 2
    arcs = network.resonances([{"index": c["index"], "words": c["words"]} for c in chapters], presence, min_gap=min_gap)
    for a in arcs:
        a["name"] = entities[a["entity"]].name
    from services import atlas_families  # semantic families: arcs of a family that comes back (generated_unconfirmed, regla)

    arcs += atlas_families.resonance_arcs(user_id, book_id, chapters, min_gap, kinds, origin)
    # Fase 10: echoes the local model found between two chapters (only when the ML worker ran)
    col = {c["writing_id"]: i for i, c in enumerate(chapters)}
    if origin in (None, "generated_unconfirmed") and (not kinds or "eco" in kinds):
        from atlas_models import AtlasFinding

        for f in AtlasFinding.query.filter_by(book_id=book_id, code="eco").all():
            ws = [e.get("writingId") for e in (f.evidence or [])[:2]]
            if len(ws) == 2 and ws[0] in col and ws[1] in col and col[ws[0]] != col[ws[1]]:
                lo, hi = sorted((col[ws[0]], col[ws[1]]))
                arcs.append({"entity": None, "kind": "eco", "origin": "generated_unconfirmed", "from": lo, "to": hi, "chapters": hi - lo,
                             "words": sum(c["words"] for c in chapters[lo + 1:hi]), "intensity": 1, "name": "eco del modelo",
                             "method": "modelo", "findingId": f.id})
    for a in arcs:
        a["color"] = a["kind"] if color != "distancia" else ("cerca" if a["chapters"] <= 3 else "media" if a["chapters"] <= 10 else "lejos")
    pairs = sum(max(0, sum(1 for x in info["counts"] if x) - 1) for info in presence.values())
    diagnostic = {"chapters": len(chapters), "entities": len(entities), "mentioned": len(presence),
                  "inSeveralChapters": sum(1 for info in presence.values() if sum(1 for x in info["counts"] if x) >= 2),
                  "pairs": pairs, "minGap": min_gap, "arcs": len(arcs)}
    present = [sum(1 for info in presence.values() if info["counts"][i]) for i in range(len(chapters))]
    ends = [0] * len(chapters)
    for a in arcs:
        ends[a["from"]] += 1
        ends[a["to"]] += 1
    return {"chapters": [{"writingId": c["writing_id"], "title": c["title"], "index": c["index"], "number": i + 1, "words": c["words"],
                          "cards": present[i], "arcs": ends[i]} for i, c in enumerate(chapters)],
            "arcs": arcs, "color": "distancia" if color == "distancia" else "categoria", "diagnostic": diagnostic,
            "legend": {"bar": "palabras del capítulo", "maxWords": max([c["words"] for c in chapters] or [0]),
                       "arc": "una ficha que aparece en dos capítulos y en ninguno entre ellos",
                       "height": "distancia en capítulos entre las dos apariciones", "minGap": min_gap}}


ARC_QUOTES = 3


def arc_detail(user_id, book_id, entity_id, a, b):
    """One arc of Resonancias, explained: the two chapters it joins, what it measures, the rule, and the real quotes of
    the card in each chapter (at most ARC_QUOTES each). Observational: nothing is stored."""
    from atlas_models import AtlasMention

    chapters, counts = _presence(user_id, book_id)
    if not (0 <= a < b < len(chapters)):
        raise atlas_store.AtlasError("Ese arco no une dos capítulos de este libro.", 404)
    e = AtlasEntity.query.filter_by(book_id=book_id, id=entity_id).first()
    if e is None:
        raise atlas_store.AtlasError("Esa ficha no existe en este libro.", 404)
    row = counts.get(e.id, [0] * len(chapters))
    min_gap = 1 if len(chapters) < 8 else 2

    def side(i):
        ch = chapters[i]
        ms = (AtlasMention.query.filter_by(book_id=book_id, entity_id=e.id, writing_id=ch["writing_id"])
              .order_by(AtlasMention.start_pos).limit(ARC_QUOTES).all())
        return {"index": i, "number": i + 1, "title": ch["title"], "writingId": ch["writing_id"], "words": ch["words"], "count": row[i],
                "quotes": [{"start": m.start_pos, "end": m.end_pos, "quote": m.quote or ""} for m in ms]}

    gap_words = sum(c["words"] for c in chapters[a + 1:b])
    shared = sorted((x for x, r in counts.items() if x != e.id and r[a] and r[b]), key=lambda x: -(counts[x][a] + counts[x][b]))[:8]
    names = {x.id: x.name for x in AtlasEntity.query.filter(AtlasEntity.id.in_(shared or [0])).all()}
    between = [i + 1 for i in range(a + 1, b) if row[i]]
    return {"entity": {"id": e.id, "name": e.name, "kind": e.kind, "origin": e.origin, "method": e.method},
            "from": side(a), "to": side(b), "chapters": b - a, "wordsBetween": gap_words, "intensity": min(row[a], row[b]),
            "minGap": min_gap, "successive": not between, "method": "regla",
            "criterion": (f"«{e.name}» aparece en el capítulo {a + 1} ({row[a]} {'vez' if row[a] == 1 else 'veces'}) y vuelve en el "
                          f"capítulo {b + 1} ({row[b]} {'vez' if row[b] == 1 else 'veces'}) sin aparecer entre medias. "
                          f"El arco se dibuja cuando dos apariciones sucesivas están a {min_gap} capítulo{'s' if min_gap > 1 else ''} o más; "
                          f"su altura es la distancia ({b - a} capítulo{'s' if b - a != 1 else ''}, {gap_words} palabras entre ambos) "
                          f"y su intensidad, la menor de las dos cuentas ({min(row[a], row[b])})."),
            "alsoShared": [{"id": x, "name": names.get(x, "?")} for x in shared if x in names],
            **arc_logic(user_id, book_id, e, chapters[a], chapters[b])}


def _scene(text, pos):
    """The paragraph around a position (a line of the writing): the unit of «escena» for these rules."""
    s = text.rfind(NL, 0, pos) + 1
    e = text.find(NL, pos)
    return s, (len(text) if e < 0 else e)


def arc_logic(user_id, book_id, e, ch_a, ch_b):
    """Bloque 5 · the logical conditions that join the two ends of an arc, by declared rules (method regla), each with
    its quote; nothing is interpreted.
    * co-presence in a scene: another card named in the same paragraph as this one, at both ends;
    * dialogue: this card named in a line of dialogue (it opens with «—» or holds «…»);
    * indirect reference: named through another of its names (an alias, a role the author linked);
    * states: words of the declared lexicon (services/atlas/roles.STATES: sueño, trance, recuerdo, ausencia, muerte) in
      the paragraphs where it is named — the same state at both ends, or a change of state between them.
    -> {'logic': [{'rule', 'detail', 'quotes'}], 'intervene': {'both': [...], 'from': [...], 'to': [...]}, 'states': {...}}"""
    from atlas_models import AtlasAlias, AtlasMention
    from services.atlas import roles

    aliases = {a.id: a.form for a in AtlasAlias.query.filter_by(entity_id=e.id).all()}
    info = {}
    for key, ch in (("from", ch_a), ("to", ch_b)):
        text = source.chapter_text(user_id, ch["writing_id"]) or ""
        mine = AtlasMention.query.filter_by(book_id=book_id, entity_id=e.id, writing_id=ch["writing_id"]).order_by(AtlasMention.start_pos).all()
        others = AtlasMention.query.filter(AtlasMention.book_id == book_id, AtlasMention.writing_id == ch["writing_id"],
                                           AtlasMention.entity_id != e.id).all()
        scenes = {_scene(text, m.start_pos) for m in mine}
        with_me = {}
        for o in others:
            sc = _scene(text, o.start_pos)
            if sc in scenes:
                with_me.setdefault(o.entity_id, text[sc[0]:sc[1]].strip()[:T.QUOTE_MAX])
        dialog = [text[s:t].strip()[:T.QUOTE_MAX] for s, t in sorted(scenes)
                  if text[s:t].lstrip().startswith(("—", "-", "«", '"')) or "«" in text[s:t]]
        states = {}
        for s, t in sorted(scenes):
            for st, word in roles.states_in(text[s:t]):
                states.setdefault(st, (word, text[s:t].strip()[:T.QUOTE_MAX]))
        indirect = [(aliases.get(m.alias_id), m.quote) for m in mine if m.alias_id in aliases]
        info[key] = {"ch": ch, "with": with_me, "dialog": dialog, "states": states, "indirect": indirect}
    names = {x.id: x.name for x in AtlasEntity.query.filter(AtlasEntity.id.in_(
        list(set(info["from"]["with"]) | set(info["to"]["with"])) or [0])).all()}
    na, nb = ch_a["index"] + 1, ch_b["index"] + 1
    logic = []
    both = [x for x in info["from"]["with"] if x in info["to"]["with"] and x in names]
    for x in both[:4]:
        logic.append({"rule": "co-presencia en escena en los dos tramos", "detail": f"«{e.name}» y «{names[x]}» en el mismo párrafo en el capítulo {na} y en el {nb}",
                      "quotes": [info["from"]["with"][x], info["to"]["with"][x]]})
    if info["from"]["dialog"] and info["to"]["dialog"]:
        logic.append({"rule": "en diálogo en los dos tramos", "detail": f"nombrado en una línea de diálogo en el capítulo {na} y en el {nb}",
                      "quotes": [info["from"]["dialog"][0], info["to"]["dialog"][0]]})
    sa, sb = info["from"]["states"], info["to"]["states"]
    for st in sorted(set(sa) & set(sb)):
        logic.append({"rule": f"mismo estado en los dos tramos: {st}", "detail": f"«{sa[st][0]}» en el capítulo {na}; «{sb[st][0]}» en el {nb}",
                      "quotes": [sa[st][1], sb[st][1]]})
    for st_a in sorted(set(sa) - set(sb)):
        for st_b in sorted(set(sb) - set(sa)):
            logic.append({"rule": f"cambio de estado: {st_a} → {st_b}", "detail": f"«{sa[st_a][0]}» en el capítulo {na}; «{sb[st_b][0]}» en el {nb}",
                          "quotes": [sa[st_a][1], sb[st_b][1]]})
    for key, n in (("from", na), ("to", nb)):
        if info[key]["indirect"]:
            forms = sorted({f for f, _q in info[key]["indirect"] if f})
            logic.append({"rule": "referencia indirecta", "detail": f"en el capítulo {n} se le nombra como {', '.join(f'«{f}»' for f in forms)} "
                                                                     f"({len(info[key]['indirect'])} {'vez' if len(info[key]['indirect']) == 1 else 'veces'})",
                          "quotes": [info[key]["indirect"][0][1] or ""]})
    return {"logic": logic, "logicMethod": "regla",
            "logicNote": "Reglas: misma escena = mismo párrafo; diálogo = línea que abre con «—» o lleva «…»; estados = léxico declarado "
                         "(sueño, trance, recuerdo, ausencia, muerte) en los párrafos donde se le nombra. Nada se interpreta.",
            "intervene": {"both": [{"id": x, "name": names[x]} for x in both],
                          "from": [{"id": x, "name": names[x]} for x in info["from"]["with"] if x in names and x not in both],
                          "to": [{"id": x, "name": names[x]} for x in info["to"]["with"] if x in names and x not in both]},
            "states": {"from": sorted(sa), "to": sorted(sb)}}


def poetry_payload(user_id, book_id):
    """The poems of the book measured by rule (services/poetry/forms.py, the same count the server already uses):
    verses, stanzas, dominant measure and the form it seems to have. Observational: nothing is stored or changed.
    The verse-by-verse detail (synalepha, accents, rhyme scheme) is in the writing machine's «Verso» tab."""
    from collections import Counter

    from services.poetry import forms

    book = source.read_book(user_id, book_id, with_text=True)
    out = []
    for ch in book["chapters"]:
        if not ch["poem"]:
            continue
        lines = ch["text"].split("\n")
        verses = [l for l in lines if l.strip()]
        if not verses:
            continue
        counts = [forms.syllables(v) for v in verses]
        dominant, times = Counter(counts).most_common(1)[0]
        stanzas = len([b for b in "\n".join(lines).split("\n\n") if b.strip()])
        out.append({"writingId": ch["writing_id"], "title": ch["title"], "index": ch["index"], "verses": len(verses), "stanzas": stanzas,
                    "dominant": dominant, "dominantShare": round(times / len(verses), 2), "form": forms.detect(lines) or "sin forma fija",
                    "firstVerse": verses[0].strip()[:160], "method": "regla"})
    return {"poems": out, "isPoetry": bool(out), "note": "Recuento por reglas (sinalefa incluida). El detalle verso a verso está en la pestaña «Verso» de la revisión."}
