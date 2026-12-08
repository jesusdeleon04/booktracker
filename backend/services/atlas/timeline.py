"""
Coherencia temporal: Red Temporal Simple (STN, Dechter, Meiri y Pearl, 1991).

Todo lo fechable (inicio y fin de cada acontecimiento, nacimiento y muerte de
cada personaje, comienzo de una relación) es un *punto temporal*. Cada dato del
escritor se traduce en una restricción de diferencia  lo <= t_j - t_i <= hi
(en días). Ejemplos:

    «Boda» está fechada en 1925-08      ->  ord(1-ago-1925) <= boda - Z <= ord(31-ago-1925)
    Elena tiene 20 años en la boda      ->  7305 <= boda - nacimiento(Elena) <= 7669
    Tomás participa en la inauguración  ->  0 <= muerte(Tomás) - inauguración

El conjunto es coherente si y solo si el grafo de distancias no tiene ciclos
negativos. Bellman-Ford encuentra el ciclo, y el ciclo *es la explicación*: la
lista mínima de datos que no pueden ser ciertos a la vez. Luego se aparta una
restricción del ciclo (primero las de verosimilitud) y se busca el siguiente.

Con la red ya coherente, dos caminos mínimos desde el origen dan la ventana
más estrecha posible para cada punto: así se deducen fechas no escritas.

Es lógica pura: no interpreta el texto, solo los datos registrados en el Atlas.
"""
from .findings import Finding
from .schema import (BIRTH_KINDS, NON_PHYSICAL_ROLES, POSTHUMOUS_KINDS, fmt_ordinal, fmt_window)

YEAR = 365.2425
INF = float("inf")
Z = "__origen__"
MAX_CONFLICTS = 12  # conflictos que se explican uno a uno
MAX_REPAIRS = 300  # restricciones que se pueden apartar en total antes de rendirse

# Prioridad para apartar una restricción al explicar un conflicto (la menor sale antes).
_PRIORITY = {"verosimilitud": 0, "relacion": 1, "participacion": 2, "edad": 3, "orden": 4, "fecha": 5, "estructura": 6}


class _Net:
    def __init__(self):
        self.edges = []  # (u, v, w, cid):  t_v - t_u <= w
        self.constraints = {}  # cid -> {desc, kind, hard, entities}
        self.nodes = {Z}

    def add(self, u, v, lo, hi, desc, kind, entities=(), hard=True):
        cid = len(self.constraints)
        self.constraints[cid] = {"desc": desc, "kind": kind, "hard": hard, "entities": list(entities)}
        self.nodes.update((u, v))
        if hi is not None:
            self.edges.append((u, v, hi, cid))
        if lo is not None:
            self.edges.append((v, u, -lo, cid))
        return cid


def _build(atlas):
    net = _Net()
    chars, events = atlas["characters"], atlas["events"]
    born = lambda c: f"{c}:nace"  # noqa: E731
    died = lambda c: f"{c}:muere"  # noqa: E731
    start = lambda e: f"{e}:inicio"  # noqa: E731

    for c in chars.values():
        name = c["name"]
        if c["born"]:
            net.add(Z, born(c["id"]), c["born"][0], c["born"][1], f"{name} nace en {_d(c['born'])}", "fecha", [c["id"]])
        if c["died"]:
            net.add(Z, died(c["id"]), c["died"][0], c["died"][1], f"{name} muere en {_d(c['died'])}", "fecha", [c["id"]])
        if c["born"] or c["died"]:
            net.add(born(c["id"]), died(c["id"]), 0, None, f"{name} no puede morir antes de nacer", "estructura", [c["id"]])
            net.add(born(c["id"]), died(c["id"]), None, int(120 * YEAR),
                    f"{name} vive como mucho 120 años (verosimilitud)", "verosimilitud", [c["id"]], hard=False)

    for e in events.values():
        t, eid = e["title"], e["id"]
        if e["date"]:
            net.add(Z, start(eid), e["date"][0], e["date"][1], f"«{t}» está fechado en {_d(e['date'])}", "fecha", [eid])
        if e["end"]:
            net.add(Z, f"{eid}:fin", e["end"][0], e["end"][1], f"«{t}» termina en {_d(e['end'])}", "fecha", [eid])
            net.add(start(eid), f"{eid}:fin", 0, None, f"«{t}» no puede terminar antes de empezar", "estructura", [eid])
        for p in e["participants"]:
            cid, name = p["id"], chars[p["id"]]["name"]
            physical = (p["role"] or "").lower() not in NON_PHYSICAL_ROLES
            if physical and e["kind"] not in BIRTH_KINDS:
                net.add(born(cid), start(eid), 0, None, f"{name} participa en «{t}», así que ya había nacido",
                        "participacion", [cid, eid])
            if physical and e["kind"] not in POSTHUMOUS_KINDS:
                net.add(start(eid), died(cid), 0, None, f"{name} participa en «{t}», así que aún vivía",
                        "participacion", [cid, eid])
        for cid, age in e["ages"].items():
            lo, hi = int(age * YEAR), int((int(age) + 1) * YEAR) - 1
            net.add(born(cid), start(eid), lo, hi, f"En «{t}», {chars[cid]['name']} tiene {age} años", "edad", [cid, eid])

    for k in atlas["constraints"]:
        b, a = events[k["before"]], events[k["after"]]
        gap = ""
        if k["min_days"] and k["min_days"] > 1:
            gap = f" (al menos {k['min_days']} días después)"
        if k["max_days"] is not None:
            gap += f" (como mucho {k['max_days']} días después)"
        net.add(start(b["id"]), start(a["id"]), k["min_days"], k["max_days"],
                f"«{b['title']}» ocurre antes que «{a['title']}»{gap}", "orden", [b["id"], a["id"]])

    for i, r in enumerate(atlas["relations"]):
        s, t = chars[r["source"]], chars[r["target"]]
        if r["type"] == "padre_de":
            net.add(born(s["id"]), born(t["id"]), int(12 * YEAR), None,
                    f"{s['name']} es progenitor/a de {t['name']}: debería tener al menos 12 años al nacer su hijo/a",
                    "verosimilitud", [s["id"], t["id"]], hard=False)
            net.add(born(t["id"]), died(s["id"]), -300, None,
                    f"{t['name']} no puede nacer más de 10 meses después de la muerte de {s['name']}",
                    "relacion", [s["id"], t["id"]])
        if r["since"]:
            node = f"rel{i}:desde"
            net.add(Z, node, r["since"][0], r["since"][1],
                    f"{s['name']} y {t['name']}: relación «{r['type']}» desde {_d(r['since'])}", "fecha", [s["id"], t["id"]])
            people = (s, t) if r["type"] in ("casado_con", "hermano_de", "amigo_de", "enemigo_de", "rival_de") else (s,)
            for who in people:
                net.add(born(who["id"]), node, 0, None, f"{who['name']} ya había nacido cuando empieza esa relación",
                        "relacion", [who["id"]])
                net.add(node, died(who["id"]), 0, None, f"{who['name']} seguía vivo/a cuando empieza esa relación",
                        "relacion", [who["id"]])
    return net


def _d(window):
    lo, _hi, precision = window
    iso = fmt_ordinal(lo)
    return {"día": iso, "mes": iso[:7]}.get(precision, iso[:4])


def _pred_cycle(pred, nodes):
    """Busca un ciclo en el grafo de predecesores (si existe, es un ciclo negativo)."""
    state = {}
    for start in nodes:
        if start in state:
            continue
        path, x = [], start
        while x is not None and x not in state:
            state[x] = start
            path.append(x)
            x = pred[x][0] if x in pred else None
        if x is not None and state[x] == start:  # cerramos un ciclo en este mismo recorrido
            cycle, y = [], x
            while True:
                edge = pred[y]
                cycle.append(edge)
                y = edge[0]
                if y == x:
                    return list(reversed(cycle))
    return None


def _negative_cycle(nodes, edges):
    """Bellman-Ford con fuente virtual y detección temprana: tras cada pasada se mira si el grafo
    de predecesores ya tiene un ciclo (Tarjan/Cherkassky). Devuelve las aristas del ciclo o None."""
    dist = {n: 0 for n in nodes}
    pred = {}
    for _ in range(len(nodes)):
        changed = False
        for u, v, w, cid in edges:
            if dist[u] + w < dist[v]:
                dist[v] = dist[u] + w
                pred[v] = (u, v, w, cid)
                changed = True
        if not changed:
            return None
        cycle = _pred_cycle(pred, nodes)
        if cycle:
            return cycle
    return _pred_cycle(pred, nodes)


def _shortest_from(source, nodes, edges):
    dist = {n: INF for n in nodes}
    dist[source] = 0
    for _ in range(len(nodes) - 1):
        changed = False
        for u, v, w, _cid in edges:
            if dist[u] + w < dist[v]:
                dist[v] = dist[u] + w
                changed = True
        if not changed:
            break
    return dist


def analyze_timeline(atlas):
    net = _build(atlas)
    findings, active = [], list(net.edges)
    removed = set()

    extra, consistent = 0, False
    for n in range(MAX_REPAIRS):
        cycle = _negative_cycle(net.nodes, active)
        if not cycle:
            consistent = True
            break
        cids = list(dict.fromkeys(c for *_e, c in cycle))
        parts = [net.constraints[c] for c in cids]
        if n < MAX_CONFLICTS:
            hard = all(p["hard"] for p in parts)
            entities = list(dict.fromkeys(e for p in parts for e in p["entities"]))
            findings.append(Finding(
                "conflicto_temporal" if hard else "inverosimilitud_temporal",
                "error" if hard else "aviso", "regla", "tiempo",
                ("Estos datos no pueden ser ciertos a la vez:" if hard
                 else "Estos datos solo encajan si se acepta algo poco habitual:"),
                entities, [p["desc"] for p in parts]))
        else:
            extra += 1
        drop = min(cids, key=lambda c: (_PRIORITY[net.constraints[c]["kind"]], -c))
        removed.add(drop)
        active = [e for e in active if e[3] != drop]
    if extra:
        findings.append(Finding("mas_conflictos", "error", "regla", "tiempo",
                                f"Hay al menos {extra} conflictos temporales más. Corrige los anteriores y vuelve a "
                                f"analizar.", []))
    if not consistent:
        findings.append(Finding("demasiados_conflictos", "error", "regla", "tiempo",
                                "Hay tantos conflictos que no se puede deducir una cronología fiable.", []))
        return findings, []

    # Ventanas deducidas: sin conflictos y solo con datos firmes (no con los de verosimilitud,
    # que darían cotas como «antes de 2026» por la regla de los 120 años).
    active = [e for e in active if net.constraints[e[3]]["hard"]]
    up = _shortest_from(Z, net.nodes, active)  # t - Z <= up
    rev = [(v, u, w, c) for u, v, w, c in active]
    down = _shortest_from(Z, net.nodes, rev)  # Z - t <= down  ->  t >= -down
    window = {n: (None if down[n] == INF else -down[n], None if up[n] == INF else up[n]) for n in net.nodes}

    events, chars = atlas["events"], atlas["characters"]
    timeline = []
    for e in events.values():
        lo, hi = window.get(f"{e['id']}:inicio", (None, None))
        timeline.append({"id": e["id"], "title": e["title"], "chapter": e["chapter"],
                         "earliest": fmt_ordinal(lo) if lo is not None else None,
                         "latest": fmt_ordinal(hi) if hi is not None else None,
                         "declared": e["date"] is not None})
        if e["date"] is None and (lo is not None or hi is not None):
            findings.append(Finding("fecha_deducida", "dato", "regla", "tiempo",
                                    f"«{e['title']}» no tiene fecha; según tus otros datos ocurre {fmt_window(lo, hi)}.",
                                    [e["id"]]))
    for c in chars.values():
        lo, hi = window.get(f"{c['id']}:nace", (None, None))
        if c["born"] is None and (lo is not None and hi is not None) and hi - lo < 3 * 366:
            findings.append(Finding("nacimiento_deducido", "dato", "regla", "tiempo",
                                    f"{c['name']} no tiene fecha de nacimiento; según las edades registradas nació "
                                    f"{fmt_window(lo, hi)}.", [c["id"]]))

    findings += _ubiquity(atlas, window)
    findings += _narrative_order(timeline)
    timeline.sort(key=lambda r: (r["earliest"] or r["latest"] or "9999", r["title"]))
    return findings, timeline


def _place_chain(places, pid):
    chain, seen = [], set()
    while pid and pid not in seen:
        seen.add(pid)
        chain.append(pid)
        pid = places[pid]["parent"]
    return chain


def _ubiquity(atlas, window):
    """Mismo personaje, mismo día exacto, dos lugares que no están uno dentro del otro."""
    out, events, places = [], atlas["events"], atlas["places"]
    by_char = {}
    for e in events.values():
        lo, hi = window.get(f"{e['id']}:inicio", (None, None))
        if lo is None or lo != hi or not e["place"] or e["end"]:
            continue
        for p in e["participants"]:
            if (p["role"] or "").lower() not in NON_PHYSICAL_ROLES:
                by_char.setdefault(p["id"], []).append((lo, e))
    for cid, items in by_char.items():
        items.sort(key=lambda x: x[0])
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                (d1, e1), (d2, e2) = items[i], items[j]
                if d1 != d2:
                    break
                c1, c2 = _place_chain(places, e1["place"]), _place_chain(places, e2["place"])
                if e1["place"] in c2 or e2["place"] in c1:
                    continue
                name = atlas["characters"][cid]["name"]
                out.append(Finding("ubicuidad", "aviso", "regla", "tiempo",
                                   f"{name} está el {fmt_ordinal(d1)} en «{places[e1['place']]['name']}» y en "
                                   f"«{places[e2['place']]['name']}». ¿Le da tiempo a viajar?",
                                   [cid, e1["id"], e2["id"]],
                                   [f"«{e1['title']}» en {places[e1['place']]['name']}",
                                    f"«{e2['title']}» en {places[e2['place']]['name']}"]))
    return out


def _narrative_order(timeline):
    """Capítulos cuyo acontecimiento es anterior al de un capítulo previo: analepsis (no es un error)."""
    rows = [r for r in timeline if isinstance(r["chapter"], (int, float)) and (r["earliest"] or r["latest"])]
    rows.sort(key=lambda r: (r["chapter"], r["earliest"] or r["latest"]))
    out, latest_seen = [], None
    for r in rows:
        when = r["latest"] or r["earliest"]
        if latest_seen and when < latest_seen[0]:
            out.append(Finding("analepsis", "dato", "regla", "tiempo",
                               f"El capítulo {r['chapter']} vuelve atrás en el tiempo: «{r['title']}» ({when[:7]}) es "
                               f"anterior a «{latest_seen[1]}», del capítulo {latest_seen[2]}. Si es un salto "
                               f"intencionado, no hay nada que corregir.", [r["id"]]))
        mark = r["earliest"] or r["latest"]
        if latest_seen is None or mark > latest_seen[0]:
            latest_seen = (mark, r["title"], r["chapter"])
    return out
