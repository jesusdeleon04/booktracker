"""Atlas narrativo · Fase 4: graph algorithms against brute force, equivalence and causal rules, the graph stage."""
import itertools
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.atlas import equivalence, network  # noqa: E402
from services.atlas import text as T  # noqa: E402
from tests.test_atlas_api import base, ent  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401


# ── algorithms ──────────────────────────────────────────────────────────────


def _components(adj):
    return len(network.components({k: {x: 1 for x in v} for k, v in adj.items()}))


def _brute_bridges(adj):
    base_n, out = _components(adj), set()
    for v in adj:
        for u in adj[v]:
            if v < u:
                a = {k: set(x) for k, x in adj.items()}
                a[v].discard(u)
                a[u].discard(v)
                if _components(a) > base_n:
                    out.add(frozenset((u, v)))
    return out


def _brute_cores(adj):
    core = {v: 0 for v in adj}
    for k in range(1, len(adj) + 1):
        nodes = set(adj)
        changed = True
        while changed:
            changed = False
            for v in list(nodes):
                if len(adj[v] & nodes) < k:
                    nodes.discard(v)
                    changed = True
        for v in nodes:
            core[v] = k
    return core


def test_bridges_and_k_cores_match_brute_force_on_random_graphs():
    rnd = random.Random(4)
    for _ in range(300):
        n = rnd.randint(1, 13)
        p = rnd.random() * 0.55
        adj = network.adjacency(range(n), [e for e in itertools.combinations(range(n), 2) if rnd.random() < p])
        assert network.bridges(adj) == _brute_bridges(adj)
        assert network.k_cores(adj) == _brute_cores(adj)


def test_g2_is_zero_for_independence_and_grows_with_association():
    assert abs(network.g2(10, 10, 10, 10)) < 1e-9
    assert network.g2(20, 2, 2, 76) > network.G2_CRITICAL
    units = [{1, 2}] * 6 + [{3}] * 30 + [{1}] + [{2}] + [set()] * 20
    pairs = network.cooccurrence(units)
    assert [(a, b, k) for a, b, k, _ in pairs] == [(1, 2, 6)]


def test_union_find_never_joins_a_dismissed_pair_even_transitively():
    uf = network.ConstrainedUnionFind(cannot=[("A", "C")])
    assert uf.union("A", "B")
    assert not uf.union("B", "C")      # would put A and C together
    assert uf.find("A") == uf.find("B") != uf.find("C")


def test_disappearance_and_concentration():
    assert network.disappearances([2, 3, 1, 0, 0, 0, 0, 4]) == (3, 7)
    assert network.disappearances([2, 3, 1, 1, 0, 0, 1, 1]) is None          # 2 is not long
    assert network.disappearances([1, 1, 0, 0, 0, 0, 0, 0]) is None          # never frequent
    assert network.disappearances([1, 1, 1, 0, 0, 0, 0, 0]) == (3, 8)        # to the end
    assert network.concentration([5, 0, 0, 0]) == 1.0 and network.concentration([1, 1, 1, 1]) == 0.0


def test_resonances_link_successive_appearances_only():
    chapters = [{"index": i, "words": 100} for i in range(6)]
    arcs = network.resonances(chapters, {7: {"kind": "simbolo", "origin": "author_written", "counts": [1, 0, 0, 2, 1, 0]}})
    assert [(a["from"], a["to"], a["chapters"], a["words"], a["intensity"]) for a in arcs] == [(0, 3, 3, 200, 1)]


# ── rules ───────────────────────────────────────────────────────────────────


def test_name_rules():
    assert equivalence.name_rule("Aureliano", "Aureliano Buendía") == "inclusion"
    assert equivalence.name_rule("Pepe", "José") == "hipocoristico"
    assert equivalence.name_rule("Lola", "Dolores") == "hipocoristico"
    assert equivalence.name_rule("Rosita", "Rosa") == "diminutivo"
    assert equivalence.name_rule("Juanito", "Juan") == "diminutivo"
    assert equivalence.name_rule("Rosa", "Ramón") is None
    assert equivalence.name_rule("Al", "Al Capone") is None        # too short to say


CAUSAL = [
    ("Rosa lloró porque Tomás se fue.", ("Tomás", "Rosa", "causa")),
    ("Tomás se fue, por eso Rosa lloró.", ("Tomás", "Rosa", "consecuencia")),
    ("Rosa vendió la casa para que Tomás volviera.", ("Rosa", "Tomás", "motivo")),
    ("Gracias a Tomás, Rosa no se ahogó.", None),                     # nothing before the connector
    ("Rosa cantó debido a la lluvia de Lima.", ("Lima", "Rosa", "causa")),
    ("Tomás no vino, así que Rosa cenó sola.", ("Tomás", "Rosa", "consecuencia")),
    ("Rosa y Tomás cenaron.", None),
]


def test_causal_connectors_give_direction():
    m = T.Matcher([("Rosa", "Rosa", None), ("Tomás", "Tomás", None), ("Lima", "Lima", None)])
    for sentence, want in CAUSAL:
        hits = m.find(sentence)
        got = equivalence.causal_links(sentence, T.sentences(sentence), hits)
        assert (got[0][:3] if got else None) == want, sentence


def test_apposition():
    s = "Llegó Aurelio, apodado el Coronel, con su perro."
    m = T.Matcher([("Aurelio", 1, None), ("el Coronel", 2, None)])
    assert [(a, b, s[x:y]) for a, b, x, y in equivalence.appositions(s, m)] == [(1, 2, "Aurelio, apodado el Coronel")]


# ── the stage, through the API ──────────────────────────────────────────────


def _findings(c, book, code):
    return [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == code]


def test_graph_stage_proposals_and_dismissals(app, c):
    book = new_book(c, "Grafo")["id"]
    text = ("Rosa y Tomás cenaron. " * 6) + "Rosa lloró porque Tomás se fue. Llegó Aurelio, apodado el Coronel, sin nadie. " \
        + ("Lima dormía. " * 6) + "Pepe miró el mar."
    write(c, "Uno", book, content=text)
    rosa, tomas = ent(c, book, "Rosa"), ent(c, book, "Tomás")
    ent(c, book, "Aurelio")
    ent(c, book, "el Coronel")
    ent(c, book, "Lima", "lugar")
    ent(c, book, "Pepe")
    ent(c, book, "José")
    analyze(c, book)
    rels = data(c.get(ANA, base(book) + "/relations"))["relations"]
    co = [r for r in rels if r["type"] == "coaparece"]
    assert [(r["sourceId"], r["targetId"], r["origin"], r["method"]) for r in co] == [(rosa["id"], tomas["id"], "generated_unconfirmed", "estadistica")]
    causa = [r for r in rels if r["type"] == "causa"]
    assert [(r["sourceId"], r["targetId"], r["label"]) for r in causa] == [(tomas["id"], rosa["id"], "porque")]
    pc = _findings(c, book, "posible_causa")
    assert pc and pc[0]["evidence"][0]["quote"] == "Rosa lloró porque Tomás se fue."
    aliases = {tuple(f["entityIds"]) for f in _findings(c, book, "posible_alias")}
    assert len(aliases) == 2                                           # Aurelio ~ el Coronel, Pepe ~ José
    assert _findings(c, book, "lugar_sin_base")[0]["entityIds"]       # Lima, 6 times, empty card
    # nothing was merged on its own
    assert len(data(c.get(ANA, base(book) + "/entities?kind=personaje"))["entities"]) == 6
    # dismissals stick
    for f in _findings(c, book, "posible_alias"):
        data(c.post(ANA, f"{base(book)}/findings/{f['id']}/dismiss"))
    data(c.post(ANA, f"{base(book)}/relations/{co[0]['id']}/dismiss"))
    write(c, "Dos", book, content="Otra página sin nombres.")
    analyze(c, book)
    assert _findings(c, book, "posible_alias") == []
    assert [r for r in data(c.get(ANA, base(book) + "/relations"))["relations"] if r["type"] == "coaparece"] == []


def test_an_engine_relation_the_author_edited_is_kept(app, c):
    book = new_book(c, "Soberanía del grafo")["id"]
    w = write(c, "Uno", book, content=("Rosa y Tomás cenaron. " * 6) + ("Llovía. " * 20) + "Fin.")
    ent(c, book, "Rosa")
    ent(c, book, "Tomás")
    analyze(c, book)
    co = next(r for r in data(c.get(ANA, base(book) + "/relations"))["relations"] if r["type"] == "coaparece")
    data(c.patch(ANA, f"{base(book)}/relations/{co['id']}", json={"label": "hermanos"}))
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": "Ya no cenan juntos."}))
    analyze(c, book)
    kept = next(r for r in data(c.get(ANA, base(book) + "/relations"))["relations"] if r["id"] == co["id"])
    assert kept["label"] == "hermanos" and kept["origin"] == "generated_confirmed"


def test_graph_and_resonances_endpoints(app, c):
    book = new_book(c, "Arcos")["id"]
    for i, txt in enumerate(["El pozo.", "Nada.", "Nada.", "El pozo otra vez.", "Rosa.", "Rosa y el pozo."]):
        write(c, f"C{i}", book, content=txt)
    ent(c, book, "el pozo", "simbolo")
    ent(c, book, "Rosa")
    analyze(c, book)
    g = data(c.get(ANA, base(book) + "/graph"))
    assert {n["name"] for n in g["nodes"]} == {"el pozo", "Rosa"} and len(g["chapters"]) == 6
    r = data(c.get(ANA, base(book) + "/resonances?kinds=simbolo"))
    assert r["arcs"] and all(a["kind"] == "simbolo" and a["chapters"] >= 2 for a in r["arcs"])
    assert data(c.get(ANA, base(book) + "/resonances?color=distancia"))["arcs"][0]["color"] in ("cerca", "media", "lejos")
    assert data(c.get(ANA, base(book) + "/resonances?origin=generated_unconfirmed"))["arcs"] == []
