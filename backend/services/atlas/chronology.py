"""Atlas narrativo · dual chronology: the order of the telling and the order of the story (Fase 5). Pure.

* Order of the telling (relato): each milestone (`hito`) sits where the book first names it (chapter in
  reading order, then offset), unless the author pinned a position (`attrs.relato`).
* Order of the story (historia): what the constraints allow. Each milestone is an interval [start, end]
  (days, start ≤ end). The relations of the convex subset of Allen's algebra become difference constraints
  of the Simple Temporal Network that timeline.py already solves:

      antes        a before b      start(b) − end(a) ≥ max(1, min_gap)   (≤ max_gap when given)
      simultaneo   a equals b      start(a) = start(b), end(a) = end(b)
      durante      a during b      start(b) ≤ start(a), end(a) ≤ end(b)
      solapa       a overlaps b    start(a) + 1 ≤ start(b) ≤ end(a) ≤ end(b)
      incomparable                 no constraint: it only asks for separate lanes

  Disjunctions («antes o después», «no a la vez») cannot be written as one convex constraint: they are not
  represented, and the result says so.
* Sources, in the order they give way when they clash: the weak hypothesis «the story follows the telling»
  (consecutive milestones of the telling), rules on the text (relative time expressions, flashback marks),
  then what the author wrote or confirmed. A negative cycle (Bellman-Ford) is a contradiction and its list of
  constraints, each with its quote, is the explanation. The weakest generated constraint of the cycle is set
  aside first; an author's constraint is never set aside on its own: a cycle made only of the author's
  constraints is reported, and the whole cycle is set aside together. A cycle whose constraints share a
  `cycle_group` is an intentional loop (a story that returns to its beginning), not a contradiction.
* The story order is then drawn as a Hasse diagram (transitive reduction), in layers (longest path) and
  lanes (milestones that are not ordered with each other get different lanes).
"""
import re
from collections import defaultdict

from .schema import parse_date
from .text import fold
from .timeline import _negative_cycle

INF = float("inf")
Z = "__origen__"
SOURCE_PRIORITY = {"hipotesis": 0, "derivada": 1, "regla": 1, "motor": 2, "autor": 9}
DISJUNCTION_NOTE = ("Solo se calculan las relaciones convexas (antes, simultáneo, durante, solapa). Las disyunciones —«antes o después», "
                    "«nunca a la vez»— no caben en una sola restricción: se listan aparte, con su frase, y no se calculan.")
UNITS = {"dia": 1, "dias": 1, "semana": 7, "semanas": 7, "mes": 30, "meses": 30, "año": 365, "años": 365, "ano": 365, "anos": 365}
NUMBERS = {"un": 1, "una": 1, "uno": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5, "seis": 6, "siete": 7, "ocho": 8,
           "nueve": 9, "diez": 10, "once": 11, "doce": 12, "quince": 15, "veinte": 20, "treinta": 30, "cien": 100,
           "unos": 2, "unas": 2, "varios": 3, "varias": 3, "muchos": 10, "muchas": 10, "algunos": 3, "algunas": 3}
_REL_TIME = re.compile(r"(?<!\w)(?:(?P<n>\d+|" + "|".join(NUMBERS) + r")\s+)?(?P<u>dias?|semanas?|mes(?:es)?|años?|anos?)\s+"
                       r"(?P<dir>despues|mas tarde|antes|atras)(?!\w)")
_SAME = re.compile(r"(?<!\w)(?:mientras tanto|al mismo tiempo|a la misma hora|en ese mismo momento|esa misma (?:noche|mañana|tarde)|"
                   r"ese mismo dia)(?!\w)")
_NEXT_DAY = re.compile(r"(?<!\w)(?:al|el) dia siguiente(?!\w)|(?<!\w)a la mañana siguiente(?!\w)")
_YEAR = re.compile(r"(?<!\w)en (?:el (?:año|ano) )?(?P<y>1[0-9]{3}|2[0-9]{3})(?!\w)")
_NUM = r"(?P<n>\d+|" + "|".join(NUMBERS) + r")"
# Bloque C3 · more marks, by rule (all on the folded sentence)
_AGE = re.compile(r"(?<!\w)(?:tenia|tiene|cumplio|cumplia|cumple|a los|con)\s+" + _NUM + r"\s+(?:años|anos)(?!\w)")
_SEASON = re.compile(r"(?<!\w)(?P<s>primavera|verano|otoño|otono|invierno)(?!\w)")
_WEEKDAY = re.compile(r"(?<!\w)(?P<d>lunes|martes|miercoles|jueves|viernes|sabado|domingo)(?!\w)")
DURATION_UNITS = {**UNITS, "invierno": 365, "inviernos": 365, "verano": 365, "veranos": 365, "primavera": 365, "primaveras": 365,
                  "otoño": 365, "otoños": 365, "noche": 1, "noches": 1, "hora": 0, "horas": 0}
_DURATION = re.compile(r"(?<!\w)durante\s+" + _NUM + r"\s+(?P<u>" + "|".join(sorted(DURATION_UNITS, key=len, reverse=True)) + r")(?!\w)")
_SINCE = re.compile(r"(?<!\w)hacia\s+(?:" + _NUM + r"\s+)?(?P<u>dias?|semanas?|mes(?:es)?|años?|anos?)\s+que(?!\w)")
_CYCLE = re.compile(r"(?<!\w)(?:cada|todos los|todas las|como cada)\s+(?:año|ano|primavera|verano|otoño|otono|invierno|mes|semana|"
                    r"dia|noche|domingo|lunes|martes|miercoles|jueves|viernes|sabado|años|anos|inviernos|veranos|primaveras|otoños)(?!\w)")
_REPEAT = re.compile(r"(?<!\w)(?:otra vez|de nuevo|una vez mas|volvio a|como siempre|como cada)(?!\w)")
_DISJUNCTION = re.compile(r"(?<!\w)(?:antes o despues|despues o antes|nunca al mismo tiempo|no a la vez|nunca a la vez)(?!\w)")
_FLASHBACK = re.compile(r"(?<!\w)(?:recordo|recordaba|recuerda|evoco|evocaba|tiempo atras|años atras|anos atras|"
                        r"habia[n]? (?:sido|estado|\w+(?:ado|ido|to|so|cho)))(?!\w)")


def time_expressions(sentence):
    """What a sentence says about its time relative to the previous milestone of the telling.

    -> {'after': (lo, hi) | None, 'before': (lo, hi) | None, 'flashback': bool, 'same': bool (simultaneous),
        'match': text, 'span': (start, end) of the match in the sentence | None, 'year': 'AAAA' | None}"""
    f = fold(sentence)
    out = {"after": None, "before": None, "flashback": False, "same": False, "match": "", "span": None, "year": None,
           "age": None, "season": None, "weekday": None, "duration": None, "cycle": None, "repeat": False, "disjunction": None}

    def mark(m):
        out["match"], out["span"] = sentence[m.start():m.end()], (m.start(), m.end())

    y = _YEAR.search(f)
    if y:
        out["year"] = y.group("y")
    m = _NEXT_DAY.search(f)
    if m:
        out["after"] = (1, 1)
        mark(m)
    m = _REL_TIME.search(f)
    if m:
        u = UNITS[m.group("u")]
        if m.group("n") is None:  # «años antes», «meses después»: at least one unit, no upper bound
            window = (u, None)
        else:
            n = int(m.group("n")) if m.group("n").isdigit() else NUMBERS[m.group("n")]
            days = n * u
            window = (max(1, int(days * 0.9)), int(days * 1.1) + 1) if days > 1 else (1, 1)
        if m.group("dir") in ("despues", "mas tarde"):
            out["after"] = window
        else:
            out["before"], out["flashback"] = window, True
        mark(m)
    m = _SAME.search(f)
    if m and not (out["after"] or out["before"]):
        out["same"] = True
        mark(m)
    m = _SINCE.search(f)  # «hacía tres años que…»: the state began that long before the narrative present
    if m and not (out["after"] or out["before"]):
        u = UNITS[m.group("u")]
        n = m.group("n")
        days = (int(n) if n and n.isdigit() else NUMBERS.get(n, 1)) * u if n else u
        out["before"] = (max(1, int(days * 0.9)), int(days * 1.1) + 1) if n else (u, None)
        out["flashback"] = True
        mark(m)
    m = _DURATION.search(f)
    if m:
        n = m.group("n")
        n = int(n) if n.isdigit() else NUMBERS[n]
        days = n * DURATION_UNITS[m.group("u")]
        out["duration"] = (max(0, int(days * 0.9)), int(days * 1.1) + 1) if days else (0, 1)
        if not out["match"]:
            mark(m)
    m = _AGE.search(f)
    if m:
        n = m.group("n")
        out["age"] = int(n) if n.isdigit() else NUMBERS[n]
        out["age_at"] = m.start()
        if not out["match"]:
            mark(m)
    for rx, field, g in ((_SEASON, "season", "s"), (_WEEKDAY, "weekday", "d")):
        m = rx.search(f)
        if m:
            out[field] = m.group(g).replace("otono", "otoño")
    m = _CYCLE.search(f)
    if m:
        out["cycle"] = sentence[m.start():m.end()]
        if not out["match"]:
            mark(m)
    out["repeat"] = bool(_REPEAT.search(f)) or bool(out["cycle"])
    m = _DISJUNCTION.search(f)
    if m:
        out["disjunction"] = sentence[m.start():m.end()]
    fb = _FLASHBACK.search(f)
    if fb:
        out["flashback"] = True
        if not out["match"]:
            mark(fb)
    if y and not out["span"]:
        mark(y)
    return out


def _s(x):
    return f"{x}:inicio"


def _e(x):
    return f"{x}:fin"


class _Net:
    def __init__(self):
        self.edges, self.info, self.nodes = [], {}, {Z}

    def add(self, cid, u, v, lo, hi):
        """lo ≤ t_v − t_u ≤ hi"""
        self.nodes.update((u, v))
        if hi is not None:
            self.edges.append((u, v, hi, cid))
        if lo is not None:
            self.edges.append((v, u, -lo, cid))


def _encode(net, cid, c):
    a, b, rel = c["a"], c["b"], c["rel"]
    if rel == "antes":
        lo = max(1, c.get("min_gap") or 0)
        net.add(cid, _e(a), _s(b), lo, c.get("max_gap"))
    elif rel == "simultaneo":
        net.add(cid, _s(a), _s(b), 0, 0)
        net.add(cid, _e(a), _e(b), 0, 0)
    elif rel == "durante":
        net.add(cid, _s(b), _s(a), 0, None)
        net.add(cid, _e(a), _e(b), 0, None)
    elif rel == "solapa":
        net.add(cid, _s(a), _s(b), 1, None)
        net.add(cid, _s(b), _e(a), 0, None)
        net.add(cid, _e(a), _e(b), 0, None)


def narrative_order(milestones):
    """Milestones sorted by the telling: pinned position (attrs.relato) first if given, else first appearance."""
    def key(m):
        pinned = m.get("pinned")
        pos = pinned if pinned is not None else m.get("position")
        return (pos is None, pos if pos is not None else 0, m["name"], m["id"])
    return sorted(milestones, key=key)


def solve(milestones, constraints, hypothesis=True):
    """milestones: [{'id', 'name', 'position' (float | None), 'pinned' (float | None), 'date' (str | None), 'flashback'}]
    constraints: [{'id', 'a', 'b', 'rel', 'min_gap', 'max_gap', 'source' ('autor'|'regla'|'motor'), 'cycle_group',
                   'quote', 'desc'}]
    -> dict with narrative, story (layers, lanes, hasse), constraints (with 'state'), contradictions, loops, windows."""
    ids = {m["id"] for m in milestones}
    names = {m["id"]: m["name"] for m in milestones}
    told = narrative_order(milestones)
    cons = [dict(c) for c in constraints if c["a"] in ids and c["b"] in ids and c["a"] != c["b"]]
    if hypothesis:
        placed = [m for m in told if m.get("pinned") is not None or m.get("position") is not None]
        for prev, nxt in zip(placed, placed[1:]):
            if nxt.get("flashback"):
                continue  # a flashback steps out of the telling's order
            cons.append({"id": f"h{prev['id']}-{nxt['id']}", "a": prev["id"], "b": nxt["id"], "rel": "_no_antes", "source": "hipotesis",
                         "desc": f"La historia sigue al relato: «{prev['name']}» no ocurre después de «{nxt['name']}»", "quote": ""})
    for c in cons:
        c.setdefault("desc", f"«{names[c['a']]}» {c['rel'].replace('_', ' ')} «{names[c['b']]}»")
        c["state"] = "activa"
    net = _Net()
    by_cid = {}
    for i, c in enumerate(cons):
        by_cid[i] = c
        if c["rel"] == "_no_antes":
            net.add(i, _s(c["a"]), _s(c["b"]), 0, None)
        else:
            _encode(net, i, c)
    for m in milestones:  # every milestone is an interval
        net.add(f"int{m['id']}", _s(m["id"]), _e(m["id"]), 0, None)
        if m.get("duration"):  # Bloque C3: «durante tres inviernos» → the milestone lasts that long (by rule)
            lo, hi = m["duration"]
            k = f"dur{m['id']}"
            by_cid[k] = {"id": k, "a": m["id"], "b": m["id"], "rel": "dura", "source": "regla", "state": "activa", "origen": "por marca del texto",
                         "desc": f"«{m['name']}» dura entre {lo} y {hi} días («{m.get('duration_match', '')}»)", "quote": m.get("text_date_quote", "")}
            cons.append(by_cid[k])
            net.add(k, _s(m["id"]), _e(m["id"]), lo, hi)
        for field, src in (("date", "autor"), ("text_date", "regla")):
            if not m.get(field):
                continue
            try:
                lo, hi, _p = parse_date(m[field])
            except ValueError:
                continue
            k = f"{field}{m['id']}"
            by_cid[k] = {"id": k, "a": m["id"], "b": m["id"], "rel": "fecha", "source": src, "state": "activa",
                         "desc": f"«{m['name']}» está fechado en {m[field]}", "quote": m.get("text_date_quote", "") if src == "regla" else ""}
            cons.append(by_cid[k])
            net.add(k, Z, _s(m["id"]), lo, hi)
    contradictions, loops = [], []
    edges = list(net.edges)
    for _ in range(200):
        cycle = _negative_cycle(sorted(net.nodes, key=str), edges)  # sorted: the same answer on every run
        if not cycle:
            break
        cids = []
        for _u, _v, _w, cid in cycle:
            if cid not in cids and not str(cid).startswith("int"):
                cids.append(cid)
        members = [by_cid[c] for c in cids if c in by_cid]
        groups = {m.get("cycle_group") for m in members if m.get("source") != "hipotesis"}
        if members and None not in groups and len(groups) == 1:
            loops.append({"group": groups.pop(), "constraints": [m["id"] for m in members if m.get("source") != "hipotesis"]})
            drop = set(cids)
            for m in members:
                m["state"] = "bucle"
        else:
            # the weakest source gives way; between equals, the one that comes latest (a stable, explainable choice)
            weakest = min(members, key=lambda m: (SOURCE_PRIORITY.get(m.get("source"), 5), [-ord(ch) for ch in str(m["id"])])) if members else None
            only_author = all(m.get("source") == "autor" for m in members)
            explanation = [{"id": m["id"], "desc": m["desc"], "quote": m.get("quote", ""), "source": m.get("source")} for m in members
                           if m.get("source") != "hipotesis"]
            if only_author:
                drop = set(cids)
                for m in members:
                    m["state"] = "en_conflicto"
                contradictions.append({"authorOnly": True, "constraints": explanation, "setAside": [m["id"] for m in members]})
            else:
                drop = {c for c in cids if by_cid.get(c) is weakest}
                weakest["state"] = "apartada"
                if weakest.get("source") != "hipotesis":
                    contradictions.append({"authorOnly": False, "constraints": explanation, "setAside": [weakest["id"]]})
        edges = [e for e in edges if e[3] not in drop]
    order = _story_order(milestones, cons)
    return {"narrative": [{"id": m["id"], "name": m["name"], "position": m.get("position"), "pinned": m.get("pinned"),
                           "flashback": bool(m.get("flashback"))} for m in told],
            "story": order, "constraints": cons, "contradictions": contradictions, "loops": loops, "note": DISJUNCTION_NOTE}


def _story_order(milestones, cons):
    """Hasse diagram of the precedences still active: layers by longest path, lanes for what is not ordered."""
    ids = [m["id"] for m in milestones]
    parent = {i: i for i in ids}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for c in cons:
        if c["state"] in ("activa",) and c["rel"] == "simultaneo":
            parent[find(c["a"])] = find(c["b"])
    succ = defaultdict(set)
    for c in cons:
        if c["state"] != "activa":
            continue
        a, b = find(c["a"]), find(c["b"])
        if a == b:
            continue
        if c["rel"] in ("antes", "solapa", "_no_antes"):  # the kept hypothesis orders what nothing else orders
            succ[a].add(b)
    groups = sorted({find(i) for i in ids}, key=str)
    order = topological(groups, succ)
    if order is None:  # should not happen once the network is consistent; keep the telling's order then
        order, succ = groups, defaultdict(set)
    hasse = transitive_reduction(order, succ)
    layer = {}
    for g in order:
        layer[g] = 0
    for g in order:
        for h in hasse.get(g, ()):
            layer[h] = max(layer[h], layer[g] + 1)
    lanes = assign_lanes(order, hasse, layer)
    members = defaultdict(list)
    for i in ids:
        members[find(i)].append(i)
    out_layers = defaultdict(list)
    for g in order:
        out_layers[layer[g]].extend(sorted(members[g], key=str))
    return {"layers": [out_layers[k] for k in sorted(out_layers)],
            "layer": {i: layer[find(i)] for i in ids}, "lane": {i: lanes[find(i)] for i in ids},
            "hasse": sorted([[a, b] for a in hasse for b in hasse[a]], key=lambda e: (str(e[0]), str(e[1]))),
            "same": [sorted(v, key=str) for v in members.values() if len(v) > 1]}


def topological(nodes, succ):
    indeg = {n: 0 for n in nodes}
    for a in nodes:
        for b in succ.get(a, ()):
            indeg[b] += 1
    ready = sorted([n for n in nodes if indeg[n] == 0], key=str)
    out = []
    while ready:
        n = ready.pop(0)
        out.append(n)
        for b in sorted(succ.get(n, ()), key=str):
            indeg[b] -= 1
            if indeg[b] == 0:
                ready.append(b)
        ready.sort(key=str)
    return out if len(out) == len(nodes) else None


def transitive_reduction(order, succ):
    """Edges (a, b) of the DAG with no other path from a to b. Reachability as bit sets, in reverse topological order."""
    pos = {n: i for i, n in enumerate(order)}
    reach = {}
    for n in reversed(order):
        r = 0
        for m in succ.get(n, ()):
            r |= (1 << pos[m]) | reach[m]
        reach[n] = r
    out = {}
    for n in order:
        direct = succ.get(n, set())
        keep = set()
        for m in direct:
            if not any(o != m and (reach[o] >> pos[m]) & 1 for o in direct):
                keep.add(m)
        out[n] = keep
    return out


def assign_lanes(order, hasse, layer):
    """A lane per chain: a milestone continues the lane of a predecessor that ends there, else opens one."""
    preds = defaultdict(list)
    for a, bs in hasse.items():
        for b in bs:
            preds[b].append(a)
    lane, tail_of_lane = {}, {}
    for n in sorted(order, key=lambda x: (layer[x], str(x))):
        chosen = None
        for p in sorted(preds[n], key=lambda x: (lane[x], str(x))):
            if tail_of_lane.get(lane[p]) == p:
                chosen = lane[p]
                break
        if chosen is None:
            used = {lane[x] for x in lane if layer[x] == layer[n]}
            chosen = 0
            while chosen in used or (chosen in tail_of_lane and layer[tail_of_lane[chosen]] >= layer[n]):
                chosen += 1
        lane[n] = chosen
        tail_of_lane[chosen] = n
    return lane
