"""Atlas narrativo · Fase 5: dual chronology — contradictions explained, the author never set aside alone,
transitive reduction, layers and lanes, flashbacks and relative time in the text."""
import itertools
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.atlas import chronology as C  # noqa: E402
from tests.test_atlas_api import base, ent  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401


def ms(*names):
    return [{"id": i + 1, "name": n, "position": (i + 1) / 10} for i, n in enumerate(names)]


def con(cid, a, b, rel="antes", source="autor", **kw):
    return {"id": cid, "a": a, "b": b, "rel": rel, "source": source, **kw}


def test_a_contradiction_is_explained_with_its_quotes():
    r = C.solve(ms("Boda", "Viaje", "Regreso"), [con("o1", 1, 2, quote="«antes de la boda no viajó»"),
                                                  con("o2", 2, 3), con("r1", 3, 1, source="regla", quote="Al día siguiente…")])
    assert len(r["contradictions"]) == 1
    k = r["contradictions"][0]
    assert k["authorOnly"] is False and k["setAside"] == ["r1"]          # the rule gives way, not the author
    assert {c["id"] for c in k["constraints"]} == {"o1", "o2", "r1"}
    assert any(c["quote"] == "Al día siguiente…" for c in k["constraints"])
    states = {c["id"]: c["state"] for c in r["constraints"]}
    assert states["o1"] == states["o2"] == "activa" and states["r1"] == "apartada"


def test_the_author_is_never_set_aside_alone():
    r = C.solve(ms("A", "B"), [con("o1", 1, 2), con("o2", 2, 1)])
    k = r["contradictions"][0]
    assert k["authorOnly"] is True and sorted(k["setAside"]) == ["o1", "o2"]
    rnd = random.Random(5)
    for _ in range(150):
        n = rnd.randint(2, 6)
        cons = []
        for i, (a, b) in enumerate(p for p in itertools.permutations(range(1, n + 1), 2) if rnd.random() < 0.3):
            cons.append(con(f"c{i}", a, b, rnd.choice(["antes", "simultaneo", "durante", "solapa"]), rnd.choice(["autor", "regla", "motor"])))
        r = C.solve(ms(*[f"H{i}" for i in range(n)]), cons)
        for k in r["contradictions"]:
            set_aside = [c for c in r["constraints"] if c["id"] in k["setAside"]]
            if any(c["source"] == "autor" for c in set_aside):
                assert k["authorOnly"] and all(c["source"] == "autor" for c in set_aside)


def test_the_hypothesis_gives_way_without_a_finding():
    r = C.solve(ms("A", "B", "C"), [con("o1", 3, 1)])
    assert r["contradictions"] == []
    assert r["story"]["layers"] == [[3], [1], [2]]


def test_an_intentional_loop_is_not_a_contradiction():
    r = C.solve(ms("A", "B"), [con("o1", 1, 2, cycle_group="eterno"), con("o2", 2, 1, cycle_group="eterno")], hypothesis=False)
    assert r["contradictions"] == [] and r["loops"] == [{"group": "eterno", "constraints": ["o2", "o1"]}] or \
        r["loops"][0]["group"] == "eterno"


def _closure(nodes, succ):
    reach = {n: set() for n in nodes}
    for n in nodes:
        stack = list(succ.get(n, ()))
        while stack:
            m = stack.pop()
            if m not in reach[n]:
                reach[n].add(m)
                stack += list(succ.get(m, ()))
    return reach


def test_transitive_reduction_is_the_definition():
    rnd = random.Random(9)
    for _ in range(200):
        n = rnd.randint(1, 9)
        nodes = list(range(n))
        succ = {a: {b for b in range(a + 1, n) if rnd.random() < 0.4} for a in nodes}
        hasse = C.transitive_reduction(nodes, succ)
        full = _closure(nodes, succ)
        assert _closure(nodes, hasse) == full                                   # same order
        for a in nodes:
            for b in hasse[a]:
                assert b in succ[a]
                rest = {x: set(v) for x, v in hasse.items()}
                rest[a].discard(b)
                assert b not in _closure(nodes, rest)[a]                        # every edge is needed


def test_layers_and_lanes():
    r = C.solve(ms("A", "B", "C", "D"), [con("o1", 1, 2), con("o2", 1, 3), con("o3", 2, 4), con("o4", 3, 4),
                                         con("o5", 2, 3, "incomparable")], hypothesis=False)
    st = r["story"]
    assert st["layer"] == {1: 0, 2: 1, 3: 1, 4: 2}
    assert st["lane"][2] != st["lane"][3]
    assert sorted(map(tuple, st["hasse"])) == [(1, 2), (1, 3), (2, 4), (3, 4)]
    assert "disyunciones" in r["note"]


def test_simultaneous_milestones_share_a_layer():
    r = C.solve(ms("A", "B", "C"), [con("o1", 1, 2), con("o2", 2, 3, "simultaneo")], hypothesis=False)
    assert r["story"]["layer"][2] == r["story"]["layer"][3] and r["story"]["same"] == [[2, 3]]


def test_time_expressions_in_text():
    t = C.time_expressions("Al día siguiente salieron.")
    assert t["after"] == (1, 1) and not t["flashback"]
    t = C.time_expressions("Tres meses después volvió.")
    assert t["after"][0] <= 90 <= t["after"][1]
    t = C.time_expressions("Años atrás, Tomás había vendido la casa.")
    assert t["flashback"]
    t = C.time_expressions("Dos años antes se habían conocido.")
    assert t["before"] and t["flashback"]
    assert C.time_expressions("Se casaron en 1931.")["year"] == "1931"


def test_timeline_endpoint_reads_the_book(app, c):
    book = new_book(c, "Cronología")["id"]
    w = write(c, "Uno", book, content="La boda fue en mayo. Al día siguiente empezó el viaje. Años atrás, la herencia había cambiado todo.")
    boda, viaje, herencia = ent(c, book, "boda", "hito"), ent(c, book, "viaje", "hito"), ent(c, book, "herencia", "hito")
    analyze(c, book)
    t = data(c.get(ANA, base(book) + "/timeline"))
    assert [m["id"] for m in t["narrative"]] == [boda["id"], viaje["id"], herencia["id"]]
    assert t["narrative"][0]["evidence"]["writingId"] == w["id"]
    # Bloque 2: the order the sentence states is stored (unconfirmed, method regla, the sentence in note), not recomputed
    stored = data(c.get(ANA, base(book) + "/order"))["order"]
    rule = next(o for o in stored if (o["aId"], o["bId"]) == (boda["id"], viaje["id"]))
    assert rule["origin"] == "generated_unconfirmed" and rule["method"] == "regla" and rule["note"].startswith("Al día siguiente")
    assert t["narrative"] and all(m["origin"] == "author_written" for m in t["narrative"])   # no milestone twice in a sentence
    flash = next(m for m in t["narrative"] if m["id"] == herencia["id"])
    assert flash["flashback"] is True
    assert t["story"]["layer"][str(boda["id"])] < t["story"]["layer"][str(viaje["id"])]
    # an author's constraint against the rule: the rule gives way and a finding explains it
    data(c.post(ANA, base(book) + "/order", json={"aId": viaje["id"], "bId": boda["id"], "rel": "antes"}), 201)
    analyze(c, book)
    t = data(c.get(ANA, base(book) + "/timeline"))
    assert t["story"]["layer"][str(viaje["id"])] < t["story"]["layer"][str(boda["id"])]
    found = [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == "contradiccion_temporal"]
    assert len(found) == 1 and found[0]["severity"] == "sugerencia" and "Al día siguiente" in found[0]["evidence"][0]["quote"]
