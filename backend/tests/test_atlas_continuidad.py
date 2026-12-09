"""Atlas narrativo · Parte 2.1: continuity rules the author writes, contrasted with the text as clues, never verdicts."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from tests.test_atlas_api import base, ent, err  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

CH = [
    ("Uno", "Aedo miró el anillo.\nFia guardó el anillo en la mano."),
    ("Dos", "Aedo leyó la carta en voz alta.\nNadie habló."),
    ("Tres", "Fia llevaba el anillo.\nEl anillo brillaba en la mesa."),
    ("Cuatro", "Lluvia."),
    ("Cinco", "Lluvia otra vez."),
    ("Seis", "Aedo leía despacio. Fia sonrió."),
]


def book_of(c, name):
    book = new_book(c, name)["id"]
    for t, x in reversed(CH):
        write(c, f"{t} {name}", book, content=x)
    return book


def rules(c, book, items, status=200):
    res = c.put(ANA, base(book) + "/config", json={"rules": items})
    assert res.status_code == status, res.get_json()
    return res.get_json()["data"] if status == 200 else res.get_json()


def found(c, book):
    return [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == "continuidad"]


def test_rules_are_contrasted_with_the_text_as_findings(c):
    book = book_of(c, "Reglas")
    aedo, fia, anillo = ent(c, book, "Aedo"), ent(c, book, "Fia"), ent(c, book, "anillo", "simbolo")
    cfg = rules(c, book, [
        {"id": "leer", "kind": "estado", "subject": aedo["id"], "words": ["leyó", "leía", "leer"], "to": 5, "note": "Aedo no sabe leer hasta el cap. 5"},
        {"id": "anillo", "kind": "junto_a", "subject": anillo["id"], "other": fia["id"], "from": 3},
        {"id": "aedo", "kind": "debe_aparecer", "subject": aedo["id"]},
    ])
    assert [r["id"] for r in cfg["rules"]] == ["leer", "anillo", "aedo"] and cfg["rules"][0]["active"]
    res = {r["rule"]["id"]: r for r in data(c.get(ANA, base(book) + "/continuity"))["results"]}
    leer = res["leer"]
    assert [t["quote"] for t in leer["tensions"]] == ["Aedo leyó la carta en voz alta."] and leer["method"] == "regla"
    assert leer["coincidences"] == 1                                       # cap. 1: Aedo without reading words; cap. 6 is out of range
    assert [t["quote"] for t in res["anillo"]["tensions"]] == ["El anillo brillaba en la mesa."]
    assert res["aedo"]["absences"] == [{"from": 3, "to": 5}]
    fs = found(c, book)
    assert len(fs) == 3 and all(f["method"] == "regla" for f in fs)
    leer_f = next(f for f in fs if "leyó" in f["evidence"][0]["quote"])
    assert "Tu regla «Aedo» no va con las palabras" in leer_f["message"] and "posible tensión" in leer_f["message"]
    assert "Aedo no sabe leer hasta el cap. 5" in leer_f["message"]
    assert any("ausencia prolongada" in f["message"] and f["severity"] == "dato" for f in fs)


def test_editing_or_deleting_a_rule_withdraws_its_findings_and_dismissals_stick(c):
    book = book_of(c, "Retirar")
    aedo, fia = ent(c, book, "Aedo"), ent(c, book, "Fia")
    rules(c, book, [{"id": "x", "kind": "exclusion", "subject": aedo["id"], "other": fia["id"]},
                    {"id": "y", "kind": "no_debe_aparecer", "subject": fia["id"], "from": 6, "to": 6}])
    fs = found(c, book)
    assert len(fs) == 2                                                    # «Aedo leía despacio. Fia sonrió.» twice
    data(c.post(ANA, f"{base(book)}/findings/{next(f['id'] for f in fs if 'aparece en el capítulo 6' in f['message'])}/dismiss"))
    analyze(c, book)
    assert len(found(c, book)) == 1                                        # the dismissed one stays away after a reading
    rules(c, book, [{"id": "y", "kind": "no_debe_aparecer", "subject": fia["id"], "from": 6, "to": 6}])
    assert found(c, book) == []                                            # rule x deleted: its finding went with it
    rules(c, book, [{"id": "y", "kind": "no_debe_aparecer", "subject": fia["id"], "from": 6, "to": 6, "active": False}])
    assert data(c.get(ANA, base(book) + "/continuity"))["results"] == []
    change = next(ch for ch in data(c.get(ANA, base(book) + "/changes"))["changes"] if ch["target"] == "config")
    assert change["actor"] == "autor"
    err(c.put(ANA, base(book) + "/config", json={"rules": [{"kind": "junto_a", "subject": aedo["id"]}]}), 400)
    err(c.put(ANA, base(book) + "/config", json={"rules": [{"kind": "estado", "subject": aedo["id"], "words": []}]}), 400)
    err(c.put(ANA, base(book) + "/config", json={"rules": [{"kind": "solo_en", "subject": aedo["id"], "from": 5, "to": 2}]}), 400)
