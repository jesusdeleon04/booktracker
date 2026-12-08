"""
Relaciones narrativas: teoría de grafos y reglas sobre tipos de relación.

Todo es determinista y en Python puro (sin NetworkX, para no sumar memoria en
el plan de 512 MB). Algoritmos:

* Grafo de personajes = relaciones declaradas + coaparición en acontecimientos
  (peso = nº de escenas compartidas).
* Componentes conexas (BFS) y elementos aislados.
* Centralidad de intermediación (Brandes, 2001, sin pesos): quién conecta grupos.
* Puntos de articulación (Tarjan, DFS): personajes cuya ausencia parte la red.
* Comunidades por propagación de etiquetas (Raghavan et al., 2007) con orden
  fijo y desempate determinista: es una heurística de agrupamiento, no una verdad.
* Equilibrio estructural (Heider; Cartwright y Harary): triángulos con signo
  (+ amistad/amor, − enemistad/odio) cuyo producto es negativo = tensión.
* Reglas de consistencia sobre tipos: ciclos de parentesco, relaciones
  incompatibles, más de dos progenitores, matrimonios solapados, lugares
  contenidos en sí mismos, e inferencias de parentesco por hermandad.

Ninguna de estas operaciones lee el manuscrito: trabajan con lo que el escritor
registró en el Atlas.
"""
from collections import deque
from itertools import combinations

from .findings import Finding
from .schema import RELATION_TYPES

_INCOMPATIBLE = [
    ({"padre_de"}, {"hermano_de"}, "progenitor y hermano/a a la vez"),
    ({"padre_de"}, {"casado_con"}, "progenitor y cónyuge a la vez"),
    ({"hermano_de"}, {"casado_con"}, "hermanos y cónyuges a la vez"),
    ({"amigo_de", "ama_a"}, {"enemigo_de", "odia_a"}, "amistad/amor y enemistad a la vez"),
]


def _overlap(a, b):
    """¿Se solapan dos relaciones en el tiempo? (sin fechas se asume que sí)."""
    a_lo = a["since"][0] if a["since"] else -1
    a_hi = a["until"][1] if a["until"] else 10 ** 9
    b_lo = b["since"][0] if b["since"] else -1
    b_hi = b["until"][1] if b["until"] else 10 ** 9
    return a_lo <= b_hi and b_lo <= a_hi


def build_character_graph(atlas):
    """Grafo no dirigido {a: {b: peso}} y signo de cada par {frozenset: +1/-1/0}."""
    adj = {c: {} for c in atlas["characters"]}
    signs = {}
    for r in atlas["relations"]:
        s, t = r["source"], r["target"]
        adj[s][t] = adj[s].get(t, 0) + 1
        adj[t][s] = adj[t].get(s, 0) + 1
        sign = RELATION_TYPES.get(r["type"], {}).get("sign", 0)
        if sign:
            key = frozenset((s, t))
            signs[key] = sign if key not in signs or signs[key] == sign else 0  # ambivalente
    for e in atlas["events"].values():
        ids = sorted({p["id"] for p in e["participants"]})
        for a, b in combinations(ids, 2):
            adj[a][b] = adj[a].get(b, 0) + 1
            adj[b][a] = adj[b].get(a, 0) + 1
    return adj, signs


def components(adj):
    seen, comps = set(), []
    for start in sorted(adj):
        if start in seen:
            continue
        comp, queue = [], deque([start])
        seen.add(start)
        while queue:
            n = queue.popleft()
            comp.append(n)
            for m in sorted(adj[n]):
                if m not in seen:
                    seen.add(m)
                    queue.append(m)
        comps.append(sorted(comp))
    return sorted(comps, key=lambda c: (-len(c), c))


def betweenness(adj):
    """Brandes (2001), grafo no dirigido sin pesos, normalizado a [0, 1]."""
    bc = dict.fromkeys(adj, 0.0)
    for s in adj:
        stack, preds = [], {v: [] for v in adj}
        sigma, dist = dict.fromkeys(adj, 0), dict.fromkeys(adj, -1)
        sigma[s], dist[s] = 1, 0
        queue = deque([s])
        while queue:
            v = queue.popleft()
            stack.append(v)
            for w in adj[v]:
                if dist[w] < 0:
                    dist[w] = dist[v] + 1
                    queue.append(w)
                if dist[w] == dist[v] + 1:
                    sigma[w] += sigma[v]
                    preds[w].append(v)
        delta = dict.fromkeys(adj, 0.0)
        while stack:
            w = stack.pop()
            for v in preds[w]:
                delta[v] += sigma[v] / sigma[w] * (1 + delta[w])
            if w != s:
                bc[w] += delta[w]
    n = len(adj)
    scale = 1 / ((n - 1) * (n - 2)) if n > 2 else 1.0  # no dirigido: cada par contado dos veces
    return {k: v * scale for k, v in bc.items()}


def articulation_points(adj):
    """Tarjan: vértices cuya eliminación aumenta el nº de componentes (iterativo, sin recursión)."""
    disc, low, parent, points, timer = {}, {}, {}, set(), [0]
    for root in sorted(adj):
        if root in disc:
            continue
        parent[root] = None
        disc[root] = low[root] = timer[0]
        timer[0] += 1
        children = 0
        stack = [(root, iter(sorted(adj[root])))]
        while stack:
            v, it = stack[-1]
            advanced = False
            for w in it:
                if w not in disc:
                    parent[w] = v
                    disc[w] = low[w] = timer[0]
                    timer[0] += 1
                    if v == root:
                        children += 1
                    stack.append((w, iter(sorted(adj[w]))))
                    advanced = True
                    break
                if w != parent[v]:
                    low[v] = min(low[v], disc[w])
            if advanced:
                continue
            stack.pop()
            if stack:
                p = stack[-1][0]
                low[p] = min(low[p], low[v])
                if parent[p] is not None and low[v] >= disc[p]:
                    points.add(p)
        if children > 1:
            points.add(root)
    return points


def communities(adj, rounds=30):
    """Propagación de etiquetas determinista (orden alfabético, desempate por la etiqueta menor)."""
    label = {n: n for n in adj}
    for _ in range(rounds):
        changed = False
        for n in sorted(adj):
            if not adj[n]:
                continue
            votes = {}
            for m, w in adj[n].items():
                votes[label[m]] = votes.get(label[m], 0) + w
            best = max(votes.values())
            new = min(lbl for lbl, v in votes.items() if v == best)
            if new != label[n]:
                label[n], changed = new, True
        if not changed:
            break
    groups = {}
    for n, lbl in label.items():
        groups.setdefault(lbl, []).append(n)
    return sorted((sorted(g) for g in groups.values()), key=lambda g: (-len(g), g))


def analyze_relations(atlas):
    chars, events, places, rels = atlas["characters"], atlas["events"], atlas["places"], atlas["relations"]
    name = lambda c: chars[c]["name"]  # noqa: E731
    out = []
    adj, signs = build_character_graph(atlas)

    # ── elementos aislados ──────────────────────────────────────────────────
    in_events = {p["id"] for e in events.values() for p in e["participants"]}
    in_rels = {r["source"] for r in rels} | {r["target"] for r in rels}
    for c in chars:
        if c not in in_events and c not in in_rels:
            out.append(Finding("personaje_aislado", "aviso", "regla", "relaciones",
                               f"{name(c)} no tiene relaciones ni participa en ningún acontecimiento.", [c]))
        elif c not in in_events:
            out.append(Finding("personaje_sin_escena", "sugerencia", "regla", "relaciones",
                               f"{name(c)} tiene relaciones pero no aparece en ningún acontecimiento.", [c]))
    used_places = {e["place"] for e in events.values() if e["place"]}
    parents = {p["parent"] for p in places.values() if p["parent"]}
    for p in places.values():
        if p["id"] not in used_places and p["id"] not in parents:
            out.append(Finding("lugar_sin_uso", "sugerencia", "regla", "relaciones",
                               f"En «{p['name']}» no ocurre ningún acontecimiento.", [p["id"]]))
    for e in events.values():
        if not e["participants"]:
            out.append(Finding("acontecimiento_sin_personajes", "sugerencia", "regla", "relaciones",
                               f"«{e['title']}» no tiene personajes asociados.", [e["id"]]))
        if not e["place"]:
            out.append(Finding("acontecimiento_sin_lugar", "dato", "regla", "relaciones",
                               f"«{e['title']}» no tiene lugar.", [e["id"]]))

    comps = [c for c in components(adj) if len(c) > 1]
    if len(comps) > 1:
        for comp in comps[1:]:
            out.append(Finding("trama_desconectada", "sugerencia", "regla", "relaciones",
                               f"Este grupo no tiene ningún vínculo con el resto del reparto: "
                               f"{', '.join(name(c) for c in comp)}. ¿Es una trama paralela a propósito?", comp))

    # ── contradicciones por tipo ────────────────────────────────────────────
    by_pair = {}
    for r in rels:
        by_pair.setdefault(frozenset((r["source"], r["target"])), []).append(r)
    for pair, items in by_pair.items():
        a, b = sorted(pair)
        for left, right, why in _INCOMPATIBLE:
            ls = [r for r in items if r["type"] in left]
            rs = [r for r in items if r["type"] in right]
            if any(_overlap(x, y) for x in ls for y in rs):
                severity = "aviso" if "amistad" in why else "error"
                out.append(Finding("relaciones_incompatibles", severity, "regla", "relaciones",
                                   f"{name(a)} y {name(b)}: {why}." + (" Puede ser ambivalencia intencionada."
                                                                        if severity == "aviso" else ""),
                                   [a, b], [f"{name(r['source'])} {RELATION_TYPES[r['type']]['label']} "
                                            f"{name(r['target'])}" for r in ls + rs]))

    parent_of = {}
    for r in rels:
        if r["type"] == "padre_de":
            parent_of.setdefault(r["target"], set()).add(r["source"])
    for child, ps in parent_of.items():
        if len(ps) > 2:
            out.append(Finding("demasiados_progenitores", "aviso", "regla", "relaciones",
                               f"{name(child)} tiene {len(ps)} progenitores registrados: "
                               f"{', '.join(sorted(name(p) for p in ps))}.", [child, *sorted(ps)]))
    out += _parent_cycles(parent_of, name)

    marriages = [r for r in rels if r["type"] == "casado_con"]
    for x, y in combinations(marriages, 2):
        shared = ({x["source"], x["target"]} & {y["source"], y["target"]})
        if len(shared) == 1 and _overlap(x, y):
            p = shared.pop()
            out.append(Finding("matrimonios_solapados", "aviso", "regla", "relaciones",
                               f"{name(p)} figura casado/a a la vez con dos personas. Si hay fechas de inicio y fin, "
                               f"añádelas.", [x["source"], x["target"], y["source"], y["target"]]))

    out += _sibling_inference(rels, parent_of, name)
    out += _place_cycles(places)

    # ── patrones ────────────────────────────────────────────────────────────
    share = {}
    for e in events.values():
        ids = sorted({p["id"] for p in e["participants"]})
        for a, b in combinations(ids, 2):
            share.setdefault(frozenset((a, b)), []).append(e["title"])
    for pair, items in by_pair.items():
        if pair not in share:
            a, b = sorted(pair)
            types = ", ".join(sorted({r["type"] for r in items}))
            out.append(Finding("relacion_sin_escena", "sugerencia", "regla", "relaciones",
                               f"{name(a)} y {name(b)} tienen una relación ({types}) pero nunca coinciden en un "
                               f"acontecimiento.", [a, b]))
    for pair, titles in share.items():
        if pair not in by_pair and len(titles) >= 3:
            a, b = sorted(pair)
            out.append(Finding("coaparicion_sin_relacion", "sugerencia", "estadistica", "relaciones",
                               f"{name(a)} y {name(b)} coinciden en {len(titles)} acontecimientos y no tienen una "
                               f"relación registrada.", [a, b], titles[:5]))

    signed = {}
    for pair, sg in signs.items():
        if sg:
            a, b = tuple(pair)
            signed.setdefault(a, set()).add(b)
            signed.setdefault(b, set()).add(a)
    for a, b in sorted(tuple(sorted(p)) for p, sg in signs.items() if sg):
        for c in sorted(signed[a] & signed[b]):
            if c <= b:  # cada triángulo una sola vez (a < b < c)
                continue
            if signs[frozenset((a, b))] * signs[frozenset((b, c))] * signs[frozenset((a, c))] < 0:
                out.append(Finding("triangulo_en_tension", "dato", "regla", "relaciones",
                                   f"Triángulo inestable entre {name(a)}, {name(b)} y {name(c)}: los signos de sus "
                                   f"vínculos no cuadran (p. ej. «el amigo de mi amigo es mi enemigo»). Suele ser "
                                   f"motor de conflicto.", [a, b, c]))

    bc = betweenness(adj)
    cut = articulation_points(adj)
    groups = [g for g in communities(adj) if len(g) > 1]
    for p in sorted(cut, key=lambda c: -bc[c]):
        out.append(Finding("personaje_puente", "dato", "regla", "relaciones",
                           f"{name(p)} es un puente: sin él/ella, parte del reparto queda desconectada.", [p]))

    metrics = {
        "characters": [{"id": c, "name": name(c), "degree": len(adj[c]),
                        "weightedDegree": sum(adj[c].values()), "betweenness": round(bc[c], 4),
                        "bridge": c in cut} for c in sorted(chars, key=lambda c: (-bc[c], -len(adj[c]), c))],
        "components": comps,
        "communities": groups,
        "edges": [{"a": a, "b": b, "weight": w, "sign": signs.get(frozenset((a, b)), 0)}
                  for a in sorted(adj) for b, w in sorted(adj[a].items()) if a < b],
    }
    return out, metrics


def _parent_cycles(parent_of, name):
    """Ciclos en el grafo dirigido progenitor -> hijo (alguien es su propio antepasado)."""
    children = {}
    for child, ps in parent_of.items():
        for p in ps:
            children.setdefault(p, set()).add(child)
    color, out, reported = {}, [], set()
    for root in sorted(children):
        if color.get(root):
            continue
        stack, path = [(root, iter(sorted(children.get(root, ()))))], [root]
        color[root] = 1
        while stack:
            v, it = stack[-1]
            nxt = next(it, None)
            if nxt is None:
                color[v] = 2
                stack.pop()
                path.pop()
                continue
            if color.get(nxt) == 1:
                cyc = path[path.index(nxt):]
                key = frozenset(cyc)
                if key not in reported:
                    reported.add(key)
                    out.append(Finding("ciclo_genealogico", "error", "regla", "relaciones",
                                       "Ciclo genealógico: alguien acaba siendo su propio antepasado.",
                                       cyc, [" → ".join(name(c) for c in cyc + [nxt])]))
            elif not color.get(nxt):
                color[nxt] = 1
                path.append(nxt)
                stack.append((nxt, iter(sorted(children.get(nxt, ())))))
    return out


def _sibling_inference(rels, parent_of, name):
    out = []
    for r in rels:
        if r["type"] != "hermano_de":
            continue
        a, b = r["source"], r["target"]
        pa, pb = parent_of.get(a, set()), parent_of.get(b, set())
        for x, y, missing in ((a, b, pa - pb), (b, a, pb - pa)):
            for p in sorted(missing):
                if p == y:  # ya lo señala «relaciones_incompatibles»
                    continue
                if len(pb if y == b else pa) < 2:
                    out.append(Finding("parentesco_implicito", "sugerencia", "regla", "relaciones",
                                       f"{name(x)} y {name(y)} son hermanos y {name(p)} es progenitor/a de {name(x)}. "
                                       f"¿También de {name(y)}? Si son medio hermanos, todo está bien.",
                                       [p, x, y]))
    return out


def _place_cycles(places):
    out, reported = [], set()
    for pid in places:
        seen, cur = [], pid
        while cur and cur not in seen:
            seen.append(cur)
            cur = places[cur]["parent"]
        if cur and cur in seen:
            cyc = seen[seen.index(cur):]
            key = frozenset(cyc)
            if key not in reported:
                reported.add(key)
                out.append(Finding("lugar_circular", "error", "regla", "relaciones",
                                   "Lugares contenidos en sí mismos: " +
                                   " ⊂ ".join(places[c]["name"] for c in cyc + [cur]) + ".", cyc))
    return out
