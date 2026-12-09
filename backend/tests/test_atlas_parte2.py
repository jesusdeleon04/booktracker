"""Atlas narrativo · Parte 2.2 and 2.3: a finer cross between silent cards and unnamed figures (with the breakdown of its
signals), the same count everywhere for every variant of a name, useful findings first, and a clean chronology."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from tests.test_atlas_api import base, ent, generated  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401


def book_of(c, name, chapters):
    book = new_book(c, name)["id"]
    ids = [write(c, f"{t} · {name}", book, content=x)["id"] for t, x in reversed(chapters)][::-1]
    return book, ids


MUJER = [
    ("Uno", "La mujer caminó hacia el faro con Aedo.\nAedo la miró."),
    ("Dos", "La mujer volvió al faro junto a Aedo.\nLlovía."),
    ("Tres", "La mujer se durmió junto al fuego del faro; Aedo velaba."),
]


def test_a_silent_card_is_weighed_by_company_context_and_states(c):
    book, _ = book_of(c, "Señales", MUJER)
    aedo = ent(c, book, "Aedo")
    fia = ent(c, book, "Fia", notes="Guarda el faro. Duerme poco.")                       # no «mujer» in the notes
    tom = ent(c, book, "Tomás")                                                             # silent, but nothing links him
    data(c.post(ANA, base(book) + "/relations", json={"sourceId": fia["id"], "targetId": aedo["id"], "type": "afecto"}), 201)
    analyze(c, book)
    fs = [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == "posible_misma_entidad"]
    assert [f["entityIds"] for f in fs] == [[fia["id"]]]                                    # Tomás: masculine and no strong signal
    breakdown = {b["signal"]: b for b in fs[0]["evidence"][0]["senales"]}
    assert breakdown["compañía"]["points"] == 2 and "«Aedo»" in breakdown["compañía"]["detail"]
    assert "«faro»" in breakdown["contexto"]["detail"] and breakdown["genero"]["points"] == 1
    assert "puntos" in fs[0]["message"] and fs[0]["evidence"][0]["quote"]
    assert tom["id"] not in fs[0]["entityIds"]


def test_every_view_counts_every_variant_of_a_name_the_same(c):
    book, ids = book_of(c, "Variantes", [("Uno", "ÁNGELA llegó. Ángela y las Ángelas del puerto."), ("Dos", "La niña cantaba. angela, dijo.")])
    angela = ent(c, book, "Ángela")
    data(c.post(ANA, f"{base(book)}/entities/{angela['id']}/aliases", json={"form": "la niña"}), 201)
    data(c.post(ANA, f"{base(book)}/entities/{angela['id']}/evidence", json={"writingId": ids[1], "start": 0, "end": 7}), 201)   # over «La niña»
    card = next(e for e in data(c.get(ANA, base(book) + "/entities"))["entities"] if e["id"] == angela["id"])
    p = card["presence"]
    assert p["mentions"] == 5 and p["grounded"] == 5 and p["writings"] == 2                 # caps, accents, plural, alias; the quote counts once
    foot = next(r for r in data(c.get(ANA, base(book) + "/footprint"))["entities"] if r["id"] == angela["id"])
    table = next(r for r in data(c.get(ANA, base(book) + "/table"))["rows"] if r["id"] == angela["id"])
    assert foot["counts"] == table["cells"] == [3, 2] and foot["total"] == table["total"] == p["grounded"]


def test_useful_findings_first_and_loose_connectors_last(app, c):
    book, _ = book_of(c, "Orden", [("Uno", "Aedo cayó porque la cosa ardía. Aedo volvió. Aedo calló. Fia vino porque Aedo llamó. Fia, Fia y Fia.")])
    aedo, fia = ent(c, book, "Aedo"), ent(c, book, "Fia")
    cosa = generated(app, book, kind="simbolo", name="cosa", stage="activa")
    analyze(c, book)
    fs = data(c.get(ANA, base(book) + "/findings"))["findings"]
    causes = [f for f in fs if f["code"] == "posible_causa"]
    loose = [f for f in causes if cosa in f["entityIds"]]
    firm = [f for f in causes if cosa not in f["entityIds"]]
    assert loose and loose[0]["severity"] == "dato" and "Conector suelto" in loose[0]["message"]
    assert firm and firm[0]["severity"] == "sugerencia"
    order = [f["severity"] for f in fs]
    assert order == sorted(order, key=lambda s: {"error": 0, "aviso": 1, "sugerencia": 2, "dato": 3}[s])
    assert fs.index(loose[0]) > fs.index(firm[0])


def test_the_chronology_stays_clean_after_coding_and_reading(c):
    book, ids = book_of(c, "Limpia", [("Uno", "Al día siguiente Lena volvió."), ("Dos", "Tres meses después llegó el barco. Fia lloró.")])
    analyze(c, book)
    coded = ent(c, book, "Fia llora", "hito")
    s = "Tres meses después llegó el barco. ".__len__()
    data(c.post(ANA, f"{base(book)}/entities/{coded['id']}/evidence", json={"writingId": ids[1], "start": s, "end": s + 10}), 201)
    pinned = data(c.post(ANA, base(book) + "/entities", json={"name": "El final", "kind": "hito", "attrs": {"relato": 99}}), 201)
    for _ in range(2):
        analyze(c, book)
    t = data(c.get(ANA, base(book) + "/timeline"))
    names = [m["name"] for m in t["narrative"]]
    assert len(names) == len(set(names)) == 4
    assert names.index("Fia llora") == 2 and names[-1] == "El final"
    assert data(c.get(ANA, f"{base(book)}/entities/{pinned['id']}"))["attrs"] == {"relato": 99}
