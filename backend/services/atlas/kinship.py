"""Atlas narrativo · kinship with meaning (Bloque C1, 9 Dec 2026). Pure: no database, no network.

A kinship relation of the Atlas is a row of type `parentesco` (the base type of vocab.json) whose subtype is one of the
book's relation types over that base (the menus of Bloque A): the built-in ones below, or the author's own, each with a
role that tells the rules what it means. Every subtype declares its direction, whether it is symmetric, and its inverse
(«progenitor/a de» ↔ «hijo/a de»): the inverse is shown, never stored as a second row.

Three things here, all deterministic and declared:

* `kin_links`: what the text states, by rule, with the sentence as its quote — «X, hijo de Y», «X es la hermana de Y»,
  «X, viuda de Y», «X se casó con Y», and the possessive «X … su madre, Y» (only when X is the one character named before
  it in the sentence: a heuristic, and it says so). No pronouns are resolved (that is C6).
* `check`: the rules over the kinship graph — someone their own ancestor, incompatible ties, more than two parents,
  overlapping marriages, siblings implied by a common parent (a suggestion: they may be half siblings), a parent a common
  parent of the declared siblings may also have, and the minimum gap between parent and child when the author declared
  the years of birth.
* `derive`: grandparents, grandchildren, uncles and aunts, nephews and nieces, cousins and in-laws computed from the graph
  when asked, each with the chain of premises it rests on. They are never stored.
"""
import re
from collections import defaultdict

from .text import fold

ROLES = ("progenitor", "hijo", "hermano", "pareja", "tutor", "causa", "otro")
PAIR_STATES = ("casados", "separados", "viudo")

BUILTIN_TYPES = [
    {"key": "progenitor", "label": "progenitor/a de", "base": "parentesco", "role": "progenitor", "directed": True, "symmetric": False,
     "inverseLabel": "hijo/a de", "builtin": True},
    {"key": "hijo", "label": "hijo/a de", "base": "parentesco", "role": "hijo", "directed": True, "symmetric": False,
     "inverseLabel": "progenitor/a de", "builtin": True},
    {"key": "hermano", "label": "hermano/a de", "base": "parentesco", "role": "hermano", "directed": False, "symmetric": True,
     "inverseLabel": "hermano/a de", "builtin": True},
    {"key": "pareja", "label": "pareja de", "base": "parentesco", "role": "pareja", "directed": False, "symmetric": True,
     "inverseLabel": "pareja de", "builtin": True},
    {"key": "pareja_casados", "label": "casado/a con", "base": "parentesco", "role": "pareja", "state": "casados", "directed": False,
     "symmetric": True, "inverseLabel": "casado/a con", "builtin": True},
    {"key": "pareja_separados", "label": "separado/a de", "base": "parentesco", "role": "pareja", "state": "separados", "directed": False,
     "symmetric": True, "inverseLabel": "separado/a de", "builtin": True},
    {"key": "pareja_viudo", "label": "viudo/a de", "base": "parentesco", "role": "pareja", "state": "viudo", "directed": True,
     "symmetric": False, "inverseLabel": "pareja fallecida de", "builtin": True},
    {"key": "tutor", "label": "tutor/a de", "base": "parentesco", "role": "tutor", "directed": True, "symmetric": False,
     "inverseLabel": "bajo la tutela de", "builtin": True},
    # C2 · optional subtypes of a cause (base `causa`)
    {"key": "detonante", "label": "detona", "base": "causa", "role": "causa", "directed": True, "symmetric": False,
     "inverseLabel": "detonado por", "builtin": True},
    {"key": "condicion", "label": "es condición de", "base": "causa", "role": "causa", "directed": True, "symmetric": False,
     "inverseLabel": "depende de", "builtin": True},
]
BUILTIN = {t["key"]: t for t in BUILTIN_TYPES}
BUILTIN_KEYS = tuple(BUILTIN)

# word → (subtype, the first name is the source?, method)
WORDS = {
    "hijo": ("progenitor", False, "regla"), "hija": ("progenitor", False, "regla"),
    "padre": ("progenitor", True, "regla"), "madre": ("progenitor", True, "regla"),
    "hermano": ("hermano", True, "regla"), "hermana": ("hermano", True, "regla"),
    "viudo": ("pareja_viudo", True, "regla"), "viuda": ("pareja_viudo", True, "regla"),
    "esposo": ("pareja_casados", True, "regla"), "esposa": ("pareja_casados", True, "regla"), "marido": ("pareja_casados", True, "regla"),
    "mujer": ("pareja_casados", True, "heuristica"),
    "tutor": ("tutor", True, "regla"), "tutora": ("tutor", True, "regla"),
}
_W = "|".join(sorted(WORDS, key=len, reverse=True))
APPOSITION = re.compile(r"^\s*,?\s*(?:que\s+)?(?:es|era|fue|seria|habia sido)?\s*(?:el|la|su)?\s*(?P<w>" + _W + r")\s+de\s*$")
MARRIED = re.compile(r"^\s*,?\s*(?:se caso|se casaria|se habia casado|casad[oa]|caso)\s+con\s*$")
POSSESSIVE = re.compile(r"(?:^|\s)su\s+(?P<w>" + _W + r")\s*,?\s*$")
RULES = {
    "aposicion": "«X, <parentesco> de Y» o «X es <parentesco> de Y» en la misma frase",
    "boda": "«X se casó con Y» en la misma frase",
    "posesivo": "«X … su <parentesco>, Y»: X es el único personaje nombrado antes en la frase (heurística: no se resuelven pronombres)",
}
MIN_PARENT_GAP = 12  # years between a parent and a child, when the author declared both years of birth


def kin_links(text, sentence_spans, hits):
    """[{'src', 'dst', 'key', 'word', 'method', 'rule', 'start', 'end'}] — `hits` are mentions of characters only,
    [(start, end, entity_id, …)]; `start`/`end` are the sentence's."""
    folded = fold(text)
    out = []
    for s, e in sentence_spans:
        inside = sorted([h for h in hits if h[0] >= s and h[1] <= e], key=lambda h: h[0])
        for i in range(1, len(inside)):
            x, y = inside[i - 1], inside[i]
            if x[2] == y[2]:
                continue
            gap = folded[x[1]:y[0]]
            if any(ch in gap for ch in ".;:?!"):
                continue
            m = APPOSITION.match(gap)
            if m:
                key, x_src, method = WORDS[m.group("w")]
                src, dst = (x[2], y[2]) if x_src else (y[2], x[2])
                out.append({"src": src, "dst": dst, "key": key, "word": m.group("w"), "method": method, "rule": "aposicion", "start": s, "end": e})
                continue
            if MARRIED.match(gap):
                out.append({"src": x[2], "dst": y[2], "key": "pareja_casados", "word": "casó", "method": "regla", "rule": "boda", "start": s, "end": e})
                continue
            m = POSSESSIVE.search(gap)
            if m and len({h[2] for h in inside[:i]}) == 1:
                key, y_src, _method = WORDS[m.group("w")]  # Y is <word> of X
                src, dst = (y[2], x[2]) if y_src else (x[2], y[2])
                out.append({"src": src, "dst": dst, "key": key, "word": m.group("w"), "method": "heuristica", "rule": "posesivo", "start": s, "end": e})
    return out


def _types(types):
    if isinstance(types, dict):
        return {**BUILTIN, **types}
    return {**BUILTIN, **{t["key"]: t for t in (types or [])}}


def normalize(edges, types=None):
    """edges: [{'id', 'key', 'a', 'b', 'origin', 'since', 'until'}] → (parent_of {child: {parent: edge}}, siblings {frozenset: edge},
    partners [edge with 'state'], by_pair {frozenset: [(role, edge)]})."""
    t = _types(types)
    parent_of, siblings, partners, by_pair = defaultdict(dict), {}, [], defaultdict(list)
    for ed in edges:
        role = (t.get(ed.get("key")) or {}).get("role")
        a, b = ed["a"], ed["b"]
        if role == "progenitor":
            parent_of[b][a] = ed
            by_pair[frozenset((a, b))].append(("progenitor", ed))
        elif role == "hijo":
            parent_of[a][b] = ed
            by_pair[frozenset((a, b))].append(("progenitor", ed))
        elif role == "hermano":
            siblings[frozenset((a, b))] = ed
            by_pair[frozenset((a, b))].append(("hermano", ed))
        elif role == "pareja":
            partners.append({**ed, "state": (t.get(ed["key"]) or {}).get("state")})
            by_pair[frozenset((a, b))].append(("pareja", ed))
    return parent_of, siblings, partners, by_pair


def _year(value):
    m = re.match(r"^\s*(-?\d{1,4})", str(value or ""))
    return int(m.group(1)) if m else None


def _overlap(x, y):
    lo = lambda r: _year(r.get("since")) if r.get("since") else -10 ** 6  # noqa: E731
    hi = lambda r: _year(r.get("until")) if r.get("until") else 10 ** 6  # noqa: E731
    return lo(x) <= hi(y) and lo(y) <= hi(x)


def check(edges, names, types=None, births=None):
    """The rules over the kinship graph → [{'code', 'severity', 'rule', 'message', 'entity_ids', 'premises': [edge ids]}]."""
    births = births or {}
    name = lambda i: f"«{names.get(i, '?')}»"  # noqa: E731
    parent_of, siblings, partners, by_pair = normalize(edges, types)
    out = []
    # someone their own ancestor
    children = defaultdict(dict)
    for c, ps in parent_of.items():
        for p, ed in ps.items():
            children[p][c] = ed
    color, reported = {}, set()
    for root in sorted(children):
        if color.get(root):
            continue
        stack, path = [(root, iter(sorted(children[root])))], [root]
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
                if frozenset(cyc) not in reported:
                    reported.add(frozenset(cyc))
                    loop = cyc + [nxt]
                    prem = [children[u][w]["id"] for u, w in zip(loop, loop[1:])]
                    out.append({"code": "ciclo_genealogico", "severity": "error", "rule": "un ciclo en el grafo progenitor → hijo",
                                "message": "Alguien acaba siendo su propio antepasado: " + " → ".join(name(c) for c in loop) + ".",
                                "entity_ids": sorted(set(cyc)), "premises": prem})
            elif not color.get(nxt):
                color[nxt] = 1
                path.append(nxt)
                stack.append((nxt, iter(sorted(children.get(nxt, ())))))
    # incompatible ties between the same two people
    clash = {frozenset(("progenitor", "hermano")): "progenitor y hermano/a a la vez", frozenset(("progenitor", "pareja")): "progenitor y pareja a la vez",
             frozenset(("hermano", "pareja")): "hermanos y pareja a la vez"}
    for pair, items in sorted(by_pair.items(), key=lambda kv: sorted(kv[0])):
        roles = {r for r, _e in items}
        for combo, say in clash.items():
            if combo <= roles:
                a, b = sorted(pair)
                out.append({"code": "parentesco_incompatible", "severity": "aviso", "rule": f"{say}: dos parentescos que se excluyen",
                            "message": f"{name(a)} y {name(b)}: {say}.", "entity_ids": [a, b],
                            "premises": sorted(e["id"] for r, e in items if r in combo)})
    # more than two parents
    for c, ps in sorted(parent_of.items()):
        if len(ps) > 2:
            out.append({"code": "demasiados_progenitores", "severity": "aviso", "rule": "más de dos progenitores registrados",
                        "message": f"{name(c)} tiene {len(ps)} progenitores registrados: {', '.join(name(p) for p in sorted(ps))}. "
                                   f"Si alguno es tutor/a o de crianza, usa ese tipo.",
                        "entity_ids": [c, *sorted(ps)], "premises": sorted(e["id"] for e in ps.values())})
    # overlapping marriages
    married = [p for p in partners if p.get("state") in (None, "casados")]
    for i, x in enumerate(married):
        for y in married[i + 1:]:
            shared = {x["a"], x["b"]} & {y["a"], y["b"]}
            if len(shared) == 1 and _overlap(x, y):
                p = shared.pop()
                out.append({"code": "parejas_solapadas", "severity": "aviso", "rule": "dos parejas a la vez (sin fechas se supone que se solapan)",
                            "message": f"{name(p)} figura en pareja a la vez con {name(({x['a'], x['b']} - {p}).pop())} y "
                                       f"{name(({y['a'], y['b']} - {p}).pop())}. Si una terminó, marca «separados» o «viudo/a» o añade fechas.",
                            "entity_ids": sorted({x["a"], x["b"], y["a"], y["b"]}), "premises": sorted([x["id"], y["id"]])})
    # siblings implied by a common parent
    kids = defaultdict(set)
    for c, ps in parent_of.items():
        for p in ps:
            kids[p].add(c)
    seen = set()
    for p in sorted(kids):
        for a in sorted(kids[p]):
            for b in sorted(kids[p]):
                if a >= b or frozenset((a, b)) in siblings or frozenset((a, b)) in seen or frozenset((a, b)) in by_pair:
                    continue
                seen.add(frozenset((a, b)))
                out.append({"code": "hermanos_implicitos", "severity": "sugerencia", "rule": "dos hijos/as del mismo progenitor",
                            "message": f"{name(a)} y {name(b)} comparten progenitor ({name(p)}): ¿son hermanos? Si son medio hermanos, también.",
                            "entity_ids": [a, b, p], "premises": sorted([parent_of[a][p]["id"], parent_of[b][p]["id"]])})
    for pair, ed in sorted(siblings.items(), key=lambda kv: sorted(kv[0])):
        a, b = sorted(pair)
        for x, y in ((a, b), (b, a)):
            if len(parent_of.get(y, {})) >= 2:
                continue
            for p in sorted(set(parent_of.get(x, {})) - set(parent_of.get(y, {})) - {y}):
                out.append({"code": "progenitor_implicito", "severity": "sugerencia", "rule": "hermanos declarados y un progenitor de uno solo",
                            "message": f"{name(x)} y {name(y)} son hermanos y {name(p)} es progenitor/a de {name(x)}. ¿También de {name(y)}? "
                                       f"Si son medio hermanos, todo está bien.",
                            "entity_ids": [p, x, y], "premises": sorted([ed["id"], parent_of[x][p]["id"]])})
    # the years of birth the author declared
    for c, ps in sorted(parent_of.items()):
        yc = _year(births.get(c))
        for p, ed in sorted(ps.items()):
            yp = _year(births.get(p))
            if yc is None or yp is None:
                continue
            if yc - yp < MIN_PARENT_GAP:
                out.append({"code": "edad_progenitor", "severity": "error" if yc <= yp else "aviso",
                            "rule": f"un progenitor nace al menos {MIN_PARENT_GAP} años antes que su hijo/a (mínimo declarado)",
                            "message": f"{name(p)} nació en {yp} y {name(c)} en {yc}: {yc - yp} años de diferencia.",
                            "entity_ids": [p, c], "premises": [ed["id"]]})
    return out


def derive(edges, x, types=None):
    """Kinship derived for `x` when asked: [{'relation', 'of', 'chain': [edge ids]}]. Never stored."""
    parent_of, siblings, partners, by_pair = normalize(edges, types)
    children = defaultdict(dict)
    for c, ps in parent_of.items():
        for p, ed in ps.items():
            children[p][c] = ed

    def sibs(a):  # declared, or through a common parent
        out = {}
        for pair, ed in siblings.items():
            if a in pair:
                out[(set(pair) - {a}).pop()] = [ed["id"]]
        for p, ed in parent_of.get(a, {}).items():
            for c, ed2 in children[p].items():
                if c != a and c not in out:
                    out[c] = [ed["id"], ed2["id"]]
        return out

    def mates(a):
        return {(({p["a"], p["b"]} - {a}).pop()): [p["id"]] for p in partners if a in (p["a"], p["b"]) and p.get("state") != "separados"}

    found = {}

    def add(rel, other, chain):
        if other == x or frozenset((x, other)) in by_pair:
            return
        k = (rel, other)
        if k not in found or len(chain) < len(found[k]):
            found[k] = chain

    for p, e1 in parent_of.get(x, {}).items():
        for g, e2 in parent_of.get(p, {}).items():
            add("nieto/a de", g, [e1["id"], e2["id"]])
        for u, ch in sibs(p).items():
            add("sobrino/a de", u, [e1["id"], *ch])
            for c, e3 in children[u].items():
                add("primo/a de", c, [e1["id"], *ch, e3["id"]])
    for c, e1 in children[x].items():
        for g, e2 in children[c].items():
            add("abuelo/a de", g, [e1["id"], e2["id"]])
    for s, ch in sibs(x).items():
        for c, e3 in children[s].items():
            add("tío/a de", c, [*ch, e3["id"]])
        for m, ch2 in mates(s).items():
            add("cuñado/a de", m, [*ch, *ch2])
    for m, ch in mates(x).items():
        for s, ch2 in sibs(m).items():
            add("cuñado/a de", s, [*ch, *ch2])
    return [{"relation": r, "of": o, "chain": c} for (r, o), c in sorted(found.items(), key=lambda kv: (kv[0][0], kv[0][1]))]


def generations(people, edges, types=None):
    """{person: generation}: longest path over progenitor → hijo, partners and siblings on the same row. Cycle-safe."""
    parent_of, sibs, partners, _p = normalize(edges, types)
    partners = partners + [{"a": min(p), "b": max(p)} for p in sibs]  # siblings on the same row as well
    gen = {p: 0 for p in people}
    n = len(gen) + 2
    for _ in range(n):
        changed = False
        for c, ps in parent_of.items():
            for p in ps:
                if c in gen and p in gen and gen[c] < gen[p] + 1:
                    gen[c] = gen[p] + 1
                    changed = True
        for pr in partners:
            a, b = pr["a"], pr["b"]
            if a in gen and b in gen and gen[a] != gen[b]:
                gen[a] = gen[b] = max(gen[a], gen[b])
                changed = True
        if not changed:
            break
        if max(gen.values() or [0]) > n:  # a cycle: stop climbing
            break
    return gen
