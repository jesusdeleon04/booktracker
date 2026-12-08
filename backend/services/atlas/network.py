"""Atlas narrativo · graphs over any kind of card (Fase 4). Pure Python, no database, no NetworkX.

Builds on graph.py (Brandes betweenness, Tarjan articulation points, components) and adds:

* bridges — edges whose removal disconnects the graph (Tarjan low-link, iterative).
* k-cores — Batagelj & Zaversnik (2003), O(m): the largest k such that a node is in a subgraph where
  every node has degree ≥ k.
* Dunning's G² (log-likelihood ratio, 1993) for co-occurrence in units (sentence, paragraph, scene).
* union-find with cannot-link constraints (a dismissed pair is never joined, not even transitively).
* footprint statistics: long disappearances after being frequent, concentration (1 − normalised entropy).
* Resonances: arcs between successive chapters that share a card.
"""
import math
from collections import defaultdict

from .graph import articulation_points, betweenness, components  # noqa: F401  (re-exported for callers)


def adjacency(nodes, edges):
    """Undirected simple graph {node: set(neighbours)} from (a, b) pairs; loops dropped."""
    adj = {n: set() for n in nodes}
    for a, b in edges:
        if a == b:
            continue
        adj.setdefault(a, set()).add(b)
        adj.setdefault(b, set()).add(a)
    return adj


def bridges(adj):
    """Set of frozenset({a, b}) edges whose removal increases the number of components."""
    disc, low, out, timer = {}, {}, set(), 0
    for root in sorted(adj):
        if root in disc:
            continue
        disc[root] = low[root] = timer
        timer += 1
        stack = [(root, None, iter(sorted(adj[root])))]
        while stack:
            v, parent, it = stack[-1]
            advanced = False
            for w in it:
                if w == parent:
                    continue
                if w not in disc:
                    disc[w] = low[w] = timer
                    timer += 1
                    stack.append((w, v, iter(sorted(adj[w]))))
                    advanced = True
                    break
                low[v] = min(low[v], disc[w])
            if advanced:
                continue
            stack.pop()
            if parent is not None:
                low[parent] = min(low[parent], low[v])
                if low[v] > disc[parent]:
                    out.add(frozenset((parent, v)))
    return out


def k_cores(adj):
    """{node: core number} — Batagelj & Zaversnik bucket algorithm, O(n + m)."""
    deg = {v: len(adj[v]) for v in adj}
    if not deg:
        return {}
    md = max(deg.values())
    bins = [0] * (md + 1)
    for d in deg.values():
        bins[d] += 1
    start = 0
    for d in range(md + 1):
        bins[d], start = start, start + bins[d]
    pos, vert = {}, [None] * len(deg)
    for v in sorted(adj, key=str):
        pos[v] = bins[deg[v]]
        vert[pos[v]] = v
        bins[deg[v]] += 1
    for d in range(md, 0, -1):
        bins[d] = bins[d - 1]
    bins[0] = 0
    for i in range(len(vert)):
        v = vert[i]
        for u in adj[v]:
            if deg[u] > deg[v]:
                du, pu = deg[u], pos[u]
                pw = bins[du]
                w = vert[pw]
                if u != w:
                    pos[u], vert[pu], pos[w], vert[pw] = pw, w, pu, u
                bins[du] += 1
                deg[u] -= 1
    return deg


def g2(k11, k12, k21, k22):
    """Dunning's log-likelihood ratio for a 2×2 table (both, only A, only B, neither)."""
    def term(k, row, col, n):
        return k * math.log(k * n / (row * col)) if k > 0 else 0.0

    n = k11 + k12 + k21 + k22
    if n == 0:
        return 0.0
    r1, r2, c1, c2 = k11 + k12, k21 + k22, k11 + k21, k12 + k22
    return 2.0 * (term(k11, r1, c1, n) + term(k12, r1, c2, n) + term(k21, r2, c1, n) + term(k22, r2, c2, n))


G2_CRITICAL = 10.83  # p < 0.001 with one degree of freedom


def cooccurrence(units, min_together=2, threshold=G2_CRITICAL):
    """units: list of sets of node ids (one per sentence, paragraph or scene).
    -> [(a, b, together, g2)] for pairs seen together more than chance would say (positive association)."""
    n = len(units)
    alone = defaultdict(int)
    pair = defaultdict(int)
    for u in units:
        ids = sorted(u)
        for a in ids:
            alone[a] += 1
        for i in range(len(ids)):
            for j in range(i + 1, len(ids)):
                pair[(ids[i], ids[j])] += 1
    out = []
    for (a, b), k11 in pair.items():
        if k11 < min_together:
            continue
        k12, k21 = alone[a] - k11, alone[b] - k11
        k22 = n - k11 - k12 - k21
        expected = alone[a] * alone[b] / n if n else 0
        if k11 <= expected:
            continue
        score = g2(k11, k12, k21, k22)
        if score >= threshold:
            out.append((a, b, k11, score))
    return sorted(out, key=lambda t: (-t[3], str(t[0]), str(t[1])))


class ConstrainedUnionFind:
    """Union-find where some pairs may never end in the same set (cannot-link)."""

    def __init__(self, cannot=()):
        self.parent, self.members, self.cannot = {}, {}, set()
        for a, b in cannot:
            self.cannot.add(frozenset((a, b)))

    def find(self, x):
        self.parent.setdefault(x, x)
        self.members.setdefault(x, {x})
        root = x
        while self.parent[root] != root:
            root = self.parent[root]
        while self.parent[x] != root:
            self.parent[x], x = root, self.parent[x]
        return root

    def can_union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return True
        return not any(frozenset((x, y)) in self.cannot for x in self.members[ra] for y in self.members[rb])

    def union(self, a, b):
        if not self.can_union(a, b):
            return False
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            if len(self.members[ra]) < len(self.members[rb]):
                ra, rb = rb, ra
            self.parent[rb] = ra
            self.members[ra] |= self.members.pop(rb)
        return True


def disappearances(counts, min_chapters=3):
    """counts: occurrences per chapter (reading order). After being frequent (in ≥ min_chapters chapters),
    the longest absence of more than max(3, 25 % of the chapters). -> (gap_start, gap_end_exclusive) or None.
    A gap that runs to the end of the book counts too."""
    n = len(counts)
    present = [i for i, c in enumerate(counts) if c > 0]
    if len(present) < min_chapters:
        return None
    limit = max(3, math.ceil(0.25 * n))
    best = None
    seen = 0
    for i, c in enumerate(counts):
        if c > 0:
            seen += 1
            continue
        if seen < min_chapters:
            continue
        if i > 0 and counts[i - 1] > 0:
            j = i
            while j < n and counts[j] == 0:
                j += 1
            if j - i > limit and (best is None or j - i > best[1] - best[0]):
                best = (i, j)
    return best


def concentration(counts):
    """1 − normalised Shannon entropy of a card over the chapters: 0 = evenly spread, 1 = in one chapter."""
    total = sum(counts)
    k = len(counts)
    if total == 0 or k < 2:
        return 0.0
    h = -sum((c / total) * math.log(c / total) for c in counts if c)
    return round(1 - h / math.log(k), 4)


def resonances(chapters, presence, cap_per_kind=300, min_gap=2):
    """Arcs between successive chapters that share a card.

    chapters: [{'index', 'words'}] in reading order; presence: {entity_id: {'kind', 'origin', 'counts': [...]}}.
    -> [{'entity', 'kind', 'origin', 'from', 'to', 'chapters', 'words', 'intensity'}] (from/to = chapter
    positions), at most `cap_per_kind` per kind, strongest first."""
    words_before = [0]
    for ch in chapters:
        words_before.append(words_before[-1] + (ch.get("words") or 0))
    by_kind = defaultdict(list)
    for eid, info in presence.items():
        idx = [i for i, c in enumerate(info["counts"]) if c > 0]
        for a, b in zip(idx, idx[1:]):
            if b - a < min_gap:  # neighbours are continuity, not resonance (in long books)
                continue
            by_kind[info["kind"]].append({
                "entity": eid, "kind": info["kind"], "origin": info.get("origin"), "from": a, "to": b, "chapters": b - a,
                "words": words_before[b] - words_before[a + 1], "intensity": min(info["counts"][a], info["counts"][b])})
    out = []
    for kind, arcs in sorted(by_kind.items()):
        arcs.sort(key=lambda r: (-r["intensity"], -r["chapters"], str(r["entity"]), r["from"]))
        out += arcs[:cap_per_kind]
    return out
