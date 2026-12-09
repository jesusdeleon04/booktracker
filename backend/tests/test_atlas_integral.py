"""Atlas narrativo · Bloque integral (Parte 1): several codes on one passage, the author's groups, logical queries with
strength, enraizamiento and densidad, and one count for every view."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from tests.test_atlas_api import base, ent, err  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

TEXTS = [
    ("Uno", "Aedo y Lena cruzaron el río.\nLena miró el faro.\nAedo durmió solo."),
    ("Dos", "Lena volvió al puerto. Muy lejos, bajo la lluvia, Aedo cantaba.\nAedo y Lena cenaron."),
    ("Tres", "Lena escribió la carta.\nNadie más."),
]


def book_of(c, name):
    book = new_book(c, name)["id"]
    ids = [write(c, f"{t} {name}", book, content=x)["id"] for t, x in reversed(TEXTS)][::-1]
    return book, ids


def q(c, book, **body):
    return data(c.post(ANA, base(book) + "/query", json=body))


def test_one_passage_can_carry_several_codes_and_a_memo(c):
    book, ids = book_of(c, "Solapado")
    aedo, fia = ent(c, book, "Aedo"), ent(c, book, "Fia")
    hito = ent(c, book, "El cruce", "hito")
    memo = ent(c, book, "Ojo: el río aquí es frontera", "nota")
    s, e = 0, len("Aedo y Lena cruzaron el río.")
    for x in (aedo, fia, hito, memo):
        data(c.post(ANA, f"{base(book)}/entities/{x['id']}/evidence", json={"writingId": ids[0], "start": s, "end": e}), 201)
    data(c.post(ANA, f"{base(book)}/entities/{aedo['id']}/evidence", json={"writingId": ids[0], "start": 7, "end": 11}), 201)   # overlapping
    quotes = data(c.get(ANA, f"{base(book)}/writings/{ids[0]}/quotes"))["quotes"]
    same = [x["entity"]["name"] for x in quotes if (x["start"], x["end"]) == (s, e)]
    assert sorted(same) == sorted(["Aedo", "Fia", "El cruce", "Ojo: el río aquí es frontera"]) and len(quotes) == 5
    assert data(c.get(ANA, f"/api/studio/writings/{ids[0]}"))["content"] == TEXTS[0][1]          # the text is not duplicated or touched
    t = data(c.get(ANA, base(book) + "/timeline"))
    assert next(m for m in t["narrative"] if m["id"] == hito["id"])["evidence"]["writingId"] == ids[0]


def test_groups_of_cards_and_writings_live_in_the_books_menus(c):
    book, ids = book_of(c, "Grupos")
    aedo, lena = ent(c, book, "Aedo"), ent(c, book, "Lena")
    cfg = data(c.put(ANA, base(book) + "/config", json={"groups": [
        {"label": "Los del río", "type": "fichas", "members": [aedo["id"], lena["id"], 999999]},
        {"label": "Primera parte", "type": "escritos", "members": ids[:2]}]}))
    assert cfg["groups"][0] == {"key": "los_del_rio", "label": "Los del río", "type": "fichas", "members": [aedo["id"], lena["id"]], "hidden": False}
    assert cfg["groups"][1]["members"] == ids[:2]
    err(c.put(ANA, base(book) + "/config", json={"groups": [{"label": "X", "type": "lugares"}]}), 400)


def test_queries_co_prox_seq_aus_and_expressions(c):
    book, ids = book_of(c, "Consultas")
    aedo, lena = ent(c, book, "Aedo"), ent(c, book, "Lena")
    co = q(c, book, op="co", a=aedo["id"], b=lena["id"], scope="parrafo")
    # Aedo: 4 paragraphs, Lena: 5, both: 3 → 3 / (4 + 5 − 3)
    assert co["counts"] == {"a": 4, "b": 5, "both": 3, "hits": 3} and co["strength"] == 0.5 and co["method"] == "regla"
    assert [p["quote"] for p in co["passages"]] == ["Aedo y Lena cruzaron el río.",
                                                   "Lena volvió al puerto. Muy lejos, bajo la lluvia, Aedo cantaba.", "Aedo y Lena cenaron."]
    near = q(c, book, op="prox", a=aedo["id"], b=lena["id"], distance=1)    # «Aedo y Lena»: one word between
    assert near["counts"]["hits"] == 2 and all(p["strength"] == 0.5 for p in near["passages"])
    far = q(c, book, op="prox", a=aedo["id"], b=lena["id"], distance=3)
    assert far["counts"]["hits"] == 4 and far["strength"] == 1.0          # every place of Aedo has Lena within 3 words
    seq = q(c, book, op="seq", a=lena["id"], b=aedo["id"], scope="capitulo")
    assert seq["counts"]["hits"] == 1 and seq["passages"][0]["chapter"] == 2
    aus = q(c, book, op="aus", a=lena["id"], b=aedo["id"], scope="capitulo")
    assert aus["counts"]["hits"] == 1 and aus["passages"][0]["chapter"] == 3 and aus["strength"] == round(1 / 3, 3)
    ex = q(c, book, op="expr", scope="parrafo", terms=[{"id": lena["id"]}, {"join": "NO", "id": aedo["id"]}])
    assert ex["counts"]["hits"] == 2 and "NO «Aedo»" in ex["expression"]
    any_ = q(c, book, op="expr", scope="capitulo", terms=[{"id": aedo["id"]}, {"join": "O", "id": lena["id"]}])
    assert any_["counts"]["hits"] == 3
    data(c.put(ANA, base(book) + "/config", json={"groups": [{"label": "Pareja", "type": "fichas", "members": [aedo["id"], lena["id"]]},
                                                            {"label": "Final", "type": "escritos", "members": [ids[2]]}]}))
    g = q(c, book, op="co", a="g:pareja", b=lena["id"], scope="capitulo", writings="g:final")
    assert g["counts"]["both"] == 1 and g["a"] == "grupo «Pareja»"
    err(c.post(ANA, base(book) + "/query", json={"op": "co", "a": aedo["id"], "b": lena["id"], "scope": "pagina"}), 400)


def test_grounded_and_density_are_the_same_count_in_every_view(c):
    book, ids = book_of(c, "Cuentas")
    aedo, lena = ent(c, book, "Aedo"), ent(c, book, "Lena")
    data(c.post(ANA, f"{base(book)}/entities/{aedo['id']}/evidence", json={"writingId": ids[2], "start": 0, "end": 4}), 201)   # «Lena»: Aedo's own place
    data(c.post(ANA, f"{base(book)}/entities/{aedo['id']}/evidence", json={"writingId": ids[0], "start": 0, "end": 4}), 201)   # over a mention
    data(c.post(ANA, base(book) + "/relations", json={"sourceId": aedo["id"], "targetId": lena["id"], "type": "afecto"}), 201)
    card = next(e for e in data(c.get(ANA, base(book) + "/entities"))["entities"] if e["id"] == aedo["id"])
    p = card["presence"]
    assert (p["mentions"], p["anchored"], p["grounded"], p["writings"], p["density"]) == (4, 2, 5, 3, 1)
    foot = next(r for r in data(c.get(ANA, base(book) + "/footprint"))["entities"] if r["id"] == aedo["id"])
    table = next(r for r in data(c.get(ANA, base(book) + "/table"))["rows"] if r["id"] == aedo["id"])
    assert foot["total"] == table["total"] == p["grounded"] and foot["counts"] == table["cells"]
    analyze(c, book)
    card = next(e for e in data(c.get(ANA, base(book) + "/entities"))["entities"] if e["id"] == aedo["id"])
    assert card["presence"]["grounded"] == 5 and card["presence"]["densityAll"] >= 1
