"""Atlas narrativo · Bloque 5: figures without a name and the author's silent cards, logical conditions of an arc, a graph
without noise, and a chronology that keeps the author's milestones through every reading."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.atlas import roles  # noqa: E402
from tests.test_atlas_api import base, ent, generated  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

MUJER = [
    ("Uno", "La mujer caminó hacia el faro.\nLa puerta se abrió sola.\n—Vete —dijo la mujer."),
    ("Dos", "La mujer volvió al puerto.\nLa lluvia caía sobre el muelle."),
    ("Tres", "La mujer se durmió junto al fuego.\nNadie la buscó."),
]


def book_of(c, name, chapters):
    book = new_book(c, name)["id"]
    for t, x in reversed(chapters):
        write(c, f"{t} · {name}", book, content=x)
    return book


def findings(c, book, code):
    return [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == code]


def test_roles_are_agents_not_things():
    found = roles.find_roles([{"writing_id": i, "chapter": i + 1, "text": t} for i, (_n, t) in enumerate(MUJER)])
    assert list(found) == ["la mujer"] and found["la mujer"]["agent"] == 4 and found["la mujer"]["speech"] == 1
    assert "la puerta" not in found and "la lluvia" not in found


def test_a_silent_card_of_the_author_may_be_the_unnamed_figure(c):
    book = book_of(c, "Fia", MUJER)
    fia = ent(c, book, "Fia", notes="Una mujer que viene del norte.")
    ent(c, book, "Aedo")                                                   # masculine, no notes: not a candidate
    assert fia["scan"]["mentions"] == 0
    analyze(c, book)
    fs = findings(c, book, "posible_misma_entidad")
    assert len(fs) == 1 and fs[0]["entityIds"] == [fia["id"]] and fs[0]["method"] == "heuristica"
    assert "«la mujer» actúa 4 veces como sujeto" in fs[0]["message"] and "tus notas de «Fia» dicen «mujer»" in fs[0]["message"]
    assert fs[0]["acceptLabel"] == "Vincular" and len(fs[0]["evidence"]) == 3 and fs[0]["evidence"][0]["quote"]
    out = data(c.post(ANA, f"{base(book)}/findings/{fs[0]['id']}/accept"))
    assert "otro nombre de «Fia»" in out["result"]["done"]
    kept = data(c.get(ANA, f"{base(book)}/entities/{fia['id']}"))
    assert [a["form"] for a in kept["aliases"]] == ["la mujer"] and kept["origin"] == "author_written"
    assert data(c.get(ANA, f"{base(book)}/entities/{fia['id']}/quotes"))["total"] == 4    # looked for at once
    assert findings(c, book, "vinculo_nuevo") == []                                      # the same words are not a link
    analyze(c, book)
    assert findings(c, book, "posible_misma_entidad") == []                              # linked: not asked again


def test_with_no_candidate_the_figure_is_proposed_and_a_dismissal_sticks(c):
    book = book_of(c, "Sin ficha", MUJER)
    analyze(c, book)
    es = {e["name"]: e for e in data(c.get(ANA, base(book) + "/entities"))["entities"]}
    mujer = es["la mujer"]
    assert mujer["kind"] == "personaje" and mujer["origin"] == "generated_unconfirmed" and mujer["attrs"]["rol"]
    assert "Figura sin nombre" in mujer["attrs"]["tipo"]["motivo"] and mujer["presence"]["mentions"] >= 4
    data(c.post(ANA, f"{base(book)}/entities/{mujer['id']}/dismiss"))
    analyze(c, book)
    assert "la mujer" not in [e["name"] for e in data(c.get(ANA, base(book) + "/entities"))["entities"]]
    book2 = book_of(c, "Descartar", MUJER)
    ent(c, book2, "Fia", notes="la mujer del faro")
    analyze(c, book2)
    f = findings(c, book2, "posible_misma_entidad")[0]
    data(c.post(ANA, f"{base(book2)}/findings/{f['id']}/dismiss"))
    analyze(c, book2)
    assert findings(c, book2, "posible_misma_entidad") == []


ARC = [
    ("Uno", "Aedo y Lena cruzaron el río.\nAedo soñó con el mar aquella noche.\n—Aedo, despierta —dijo Lena."),
    ("Dos", "El pueblo dormía."),
    ("Tres", "Aedo volvió a ver a Lena en la plaza; Aedo soñaba despierto.\nLena callaba."),
]


def test_an_arc_says_what_joins_its_two_ends(c):
    book = book_of(c, "Arco", ARC)
    aedo, lena = ent(c, book, "Aedo"), ent(c, book, "Lena")
    d = data(c.get(ANA, f"{base(book)}/resonances/arc?entity={aedo['id']}&from=0&to=2"))
    rules = [x["rule"] for x in d["logic"]]
    assert "co-presencia en escena en los dos tramos" in rules and "mismo estado en los dos tramos: sueño" in rules
    co = next(x for x in d["logic"] if x["rule"].startswith("co-presencia"))
    assert "Lena" in co["detail"] and all(co["quotes"])
    assert [x["name"] for x in d["intervene"]["both"]] == ["Lena"] and d["logicMethod"] == "regla" and "léxico declarado" in d["logicNote"]


def test_the_graph_leaves_noise_out_and_says_so(app, c):
    book = book_of(c, "Ruido", ARC)
    ent(c, book, "Aedo")
    mine = ent(c, book, "momento", "tema")                                # the author's, generic or not: stays
    noise = generated(app, book, kind="simbolo", name="tiempo", stage="activa")
    long = generated(app, book, kind="sin_asignar", name="la casa estaba vacía y muy fría", stage="buzon")
    g = data(c.get(ANA, base(book) + "/graph"))
    ids = {n["id"] for n in g["nodes"]}
    omitted = {o["id"]: o["reason"] for o in g["diagnostic"]["omitted"]}
    assert mine["id"] in ids and noise not in ids and long not in ids
    assert omitted[noise] == "sustantivo cotidiano" and omitted[long] == "frase larga" and "Lo tuyo y lo confirmado no se omite" in g["diagnostic"]["noiseRule"]


def test_the_authors_milestones_live_through_every_reading(c):
    book = book_of(c, "Futuro", [("Uno", "Al día siguiente Lena volvió."), ("Dos", "Tres meses después llegó el barco.")])
    analyze(c, book)
    future = data(c.post(ANA, base(book) + "/entities", json={"name": "La boda que vendrá", "kind": "hito", "attrs": {"fecha": "2031", "relato": 9}}), 201)
    data(c.post(ANA, f"{base(book)}/entities/{future['id']}/lock"))
    first = data(c.get(ANA, base(book) + "/timeline"))
    analyze(c, book)
    analyze(c, book)
    t = data(c.get(ANA, base(book) + "/timeline"))
    names = [m["name"] for m in t["narrative"]]
    assert names == [m["name"] for m in first["narrative"]] and len(names) == len(set(names))      # no duplicates, same order
    assert names[-1] == "La boda que vendrá"                                                       # its pinned place
    kept = data(c.get(ANA, f"{base(book)}/entities/{future['id']}"))
    assert kept["attrs"] == {"fecha": "2031", "relato": 9} and kept["locked"] and kept["origin"] == "author_written"
