"""Atlas narrativo · Bloque 1: a book of poems is no longer empty after «Leer libro».

Before: no proper names in verse → no cards → no mentions → Relaciones without nodes and Resonancias without arcs.
Now: recurring images become symbol proposals (unconfirmed, method estadistica, with the verse), short books use a
declared G² of 3,84 and consecutive chapters count for Resonancias, both payloads explain themselves, and the poems
are measured by rule in GET /poetry."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.atlas import motifs  # noqa: E402
from tests.test_atlas_api import base, ent  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

POEMS = [
    ("Marea", "La noche baja al mar\ncon su luna de sal.\nEl mar no duerme.\n\nLa luna mira el agua\ny el agua guarda la noche."),
    ("Faro", "Un faro sobre la roca\ncuenta las olas del mar.\nNadie vuelve.\n\nLa sal en la ventana,\nla noche en la escalera."),
    ("Insomnio", "No hay luna esta noche.\nEl reloj camina solo.\nLa casa respira despacio."),
    ("Puerto", "Los barcos duermen en el puerto,\nla luna en el agua quieta.\nEl mar recuerda.\n\nUna gaviota, una sal,\nuna noche sin nombre."),
    ("Final", "Vuelvo al mar como quien vuelve\na una casa sin puertas.\nLa luna me espera."),
]


def poetry_book(c, name="Poemario"):
    book = new_book(c, name)["id"]
    for i, (t, txt) in enumerate(POEMS):
        write(c, f"{t} {name}", book, content=txt, kind="poema")
    return book


def test_recurring_motifs_rule():
    poems = [{"writing_id": i, "text": t} for i, (_n, t) in enumerate(POEMS)]
    got = motifs.recurring_motifs(poems)
    assert set(got) == {"mar", "luna", "noche", "sal", "agua"}
    assert got["mar"]["poems"] == 4 and got["mar"]["quote"] == "La noche baja al mar"
    assert "casa" not in got                      # in two poems but only twice
    assert "mar" not in motifs.recurring_motifs(poems, known={"mar"})
    plural = motifs.recurring_motifs([{"writing_id": 1, "text": "la ola"}, {"writing_id": 2, "text": "las olas\nlas olas"}])
    assert plural["ola"]["count"] == 3


def test_a_book_of_poems_fills_the_atlas(c):
    book = poetry_book(c)
    run = analyze(c, book)
    assert run["stats"]["motivos"]["created"] == 5 and run["stats"]["mentions"] > 0
    syms = data(c.get(ANA, base(book) + "/entities?kind=simbolo"))["entities"]
    assert sorted(e["name"] for e in syms) == ["agua", "luna", "mar", "noche", "sal"]
    assert all(e["origin"] == "generated_unconfirmed" and e["method"] == "estadistica" for e in syms)
    mar = next(e for e in syms if e["name"] == "mar")
    assert "mar" in mar["attrs"]["primera"]["quote"] and mar["attrs"]["regla"]   # the first verse in reading order
    g = data(c.get(ANA, base(book) + "/graph"))
    assert len(g["nodes"]) == 5 and g["diagnostic"]["mentioned"] == 5
    assert any(e["type"] == "coaparece" and "≥ 3.84" in e["label"] for e in g["edges"])   # declared short-book threshold
    r = data(c.get(ANA, base(book) + "/resonances"))
    assert r["arcs"] and r["diagnostic"]["minGap"] == 1 and r["diagnostic"]["pairs"] >= len(r["arcs"])
    p = data(c.get(ANA, base(book) + "/poetry"))
    assert p["isPoetry"] and len(p["poems"]) == 5 and all(x["method"] == "regla" and x["verses"] > 0 for x in p["poems"])


def test_motifs_respect_the_author(c):
    book = poetry_book(c, "Soberano")
    ent(c, book, "mar", "tema")                     # the author already named it
    analyze(c, book)
    names = [e["name"] for e in data(c.get(ANA, base(book) + "/entities"))["entities"]]
    assert names.count("mar") == 1
    luna = next(e for e in data(c.get(ANA, base(book) + "/entities?kind=simbolo"))["entities"] if e["name"] == "luna")
    data(c.post(ANA, f"{base(book)}/entities/{luna['id']}/dismiss"))
    noche = next(e for e in data(c.get(ANA, base(book) + "/entities?kind=simbolo"))["entities"] if e["name"] == "noche")
    data(c.patch(ANA, f"{base(book)}/entities/{noche['id']}", json={"notes": "la noche de mi abuela"}))
    analyze(c, book)
    names = [e["name"] for e in data(c.get(ANA, base(book) + "/entities"))["entities"]]
    assert "luna" not in names                      # dismissed: does not come back
    kept = data(c.get(ANA, f"{base(book)}/entities/{noche['id']}"))
    assert kept["notes"] == "la noche de mi abuela" and kept["origin"] == "generated_confirmed"


def test_an_empty_book_explains_itself(c):
    book = new_book(c, "Vacío")["id"]
    write(c, "Uno", book, content="Texto sin nada que repetir.")
    analyze(c, book)
    g = data(c.get(ANA, base(book) + "/graph"))
    r = data(c.get(ANA, base(book) + "/resonances"))
    assert g["nodes"] == [] and g["diagnostic"]["entities"] == 0
    assert r["arcs"] == [] and r["diagnostic"]["mentioned"] == 0 and r["diagnostic"]["chapters"] == 1
    assert data(c.get(ANA, base(book) + "/poetry"))["isPoetry"] is False
