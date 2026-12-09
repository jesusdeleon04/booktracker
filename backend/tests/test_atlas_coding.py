"""Atlas narrativo · Bloque A: coding the manuscript from the writing machine (anchors, never edits), anchored quotes that
move, go and come back through the history, milestones placed by a coded passage, the cross table Fichas × Capítulos, and
the book's own relation types and work stages mapped to the base vocabulary."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from tests.test_atlas_api import base, ent, err  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

TEXT = ["La mujer caminó hacia el faro. Fia no dijo nada.", "Tomás esperó en el puerto. La mujer volvió al faro.", "El faro siguió apagado."]


def book_of(c, name):
    book = new_book(c, name)["id"]
    ids = [write(c, f"C{i} {name}", book, content=t)["id"] for i, t in reversed(list(enumerate(TEXT)))][::-1]
    return book, ids


def anchor(c, book, eid, wid, start, end, status=201):
    res = c.post(ANA, f"{base(book)}/entities/{eid}/evidence", json={"writingId": wid, "start": start, "end": end})
    assert res.status_code == status, res.get_json()
    return res.get_json()["data"]


def test_coding_a_passage_anchors_it_and_the_text_is_untouched(c):
    book, ids = book_of(c, "Codificar")
    before = data(c.get(ANA, f"/api/studio/writings/{ids[0]}"))["content"]
    s = TEXT[0].index("La mujer")
    fia = ent(c, book, "Fia")
    ev = anchor(c, book, fia["id"], ids[0], s, s + len("La mujer"))
    assert ev["quote"] == "La mujer" and ev["origin"] == "author_written"
    assert data(c.get(ANA, f"/api/studio/writings/{ids[0]}"))["content"] == before
    quotes = data(c.get(ANA, f"{base(book)}/writings/{ids[0]}/quotes"))["quotes"]
    assert [(q["quote"], q["entity"]["name"]) for q in quotes] == [("La mujer", "Fia")]
    other = ent(c, book, "La caminante")
    moved = data(c.post(ANA, f"{base(book)}/evidence/{ev['id']}/move", json={"entityId": other["id"]}))
    assert moved["targetId"] == other["id"]
    change = data(c.get(ANA, base(book) + "/changes"))["changes"][0]
    assert change["target"] == "evidence" and change["action"] == "move"
    data(c.post(ANA, f"{base(book)}/changes/{change['id']}/undo"))
    assert data(c.get(ANA, f"{base(book)}/writings/{ids[0]}/quotes"))["quotes"][0]["entity"]["name"] == "Fia"
    data(c.post(ANA, f"{base(book)}/orphans/{ev['id']}/unlink"))
    assert data(c.get(ANA, f"{base(book)}/writings/{ids[0]}/quotes"))["quotes"] == []
    unlink = next(ch for ch in data(c.get(ANA, base(book) + "/changes"))["changes"] if ch["action"] == "unlink")
    data(c.post(ANA, f"{base(book)}/changes/{unlink['id']}/undo"))
    assert data(c.get(ANA, f"{base(book)}/writings/{ids[0]}/quotes"))["quotes"][0]["quote"] == "La mujer"
    err(c.post(ANA, f"{base(book)}/entities/{fia['id']}/evidence", json={"writingId": ids[0], "start": 5, "end": 9999}), 400)
    # the machine sends the words it saw; offsets a little off are corrected to the nearest occurrence, unsaved words refused
    near = data(c.post(ANA, f"{base(book)}/entities/{fia['id']}/evidence", json={"writingId": ids[0], "start": s + 3, "end": s + 11, "quote": "La mujer"}), 201)
    assert (near["start"], near["quote"]) == (s, "La mujer")
    err(c.post(ANA, f"{base(book)}/entities/{fia['id']}/evidence", json={"writingId": ids[0], "start": 0, "end": 5, "quote": "todavía no"}), 409)


def test_a_coded_milestone_takes_its_place_in_the_telling(c):
    book, ids = book_of(c, "Hito")
    h = ent(c, book, "Vuelve al faro", "hito")
    s = TEXT[1].index("La mujer volvió")
    anchor(c, book, h["id"], ids[1], s, len(TEXT[1]))
    first = ent(c, book, "Camina", "hito")
    anchor(c, book, first["id"], ids[0], 0, 10)
    t = data(c.get(ANA, base(book) + "/timeline"))
    told = [m["name"] for m in t["narrative"]]
    assert told == ["Camina", "Vuelve al faro"]
    m = next(x for x in t["narrative"] if x["id"] == h["id"])
    assert m["evidence"]["writingId"] == ids[1] and int(m["position"]) == 1


def test_the_cross_table_counts_mentions_and_anchored_quotes(c):
    book, ids = book_of(c, "Tabla")
    faro = ent(c, book, "faro", "simbolo")
    anchor(c, book, faro["id"], ids[2], 0, 7)
    t = data(c.get(ANA, base(book) + "/table"))
    row = next(r for r in t["rows"] if r["id"] == faro["id"])
    # the passage anchored over the mention «faro» is the same place: it counts once (Bloque integral: one count for every view)
    assert row["mentions"] == [1, 1, 1] and row["anchored"] == [0, 0, 1] and row["cells"] == [1, 1, 1] and row["total"] == 3
    assert [ch["number"] for ch in t["chapters"]] == [1, 2, 3] and "peso" in t["rule"]
    anchor(c, book, faro["id"], ids[2], TEXT[2].index("apagado"), len(TEXT[2]) - 1)            # a place of its own
    assert next(r for r in data(c.get(ANA, base(book) + "/table"))["rows"] if r["id"] == faro["id"])["cells"] == [1, 1, 2]
    cell = data(c.get(ANA, f"{base(book)}/table/cell?entity={faro['id']}&writing={ids[2]}"))
    assert len(cell["anchored"]) == 2 and cell["mentionCount"] == 1 and "faro" in cell["mentions"][0]["quote"]


def test_the_books_own_types_map_to_the_base_and_can_be_undone(c):
    book, _ = book_of(c, "Tipos")
    cfg = data(c.get(ANA, base(book) + "/config"))
    assert cfg["relationTypes"] == [] and "afecto" in cfg["base"]["relation_type"]
    cfg = data(c.put(ANA, base(book) + "/config", json={"relationTypes": [{"label": "Mentor de", "base": "afecto", "directed": True}],
                                                         "stages": [{"label": "Por revisar", "base": "activa"}]}))
    assert cfg["relationTypes"] == [{"key": "mentor_de", "label": "Mentor de", "base": "afecto", "hidden": False, "directed": True}]
    assert cfg["stages"][0]["key"] == "por_revisar"
    err(c.put(ANA, base(book) + "/config", json={"relationTypes": [{"label": "Rival", "base": "rivalidad"}]}), 400)
    a, b = ent(c, book, "Aedo"), ent(c, book, "Lena")
    r = data(c.post(ANA, base(book) + "/relations", json={"sourceId": a["id"], "targetId": b["id"], "type": "afecto", "directed": True}), 201)
    cfg = data(c.post(ANA, f"{base(book)}/relations/{r['id']}/tag", json={"key": "mentor_de"}))
    assert cfg["relationTags"] == {str(r["id"]): "mentor_de"}
    rel = next(x for x in data(c.get(ANA, base(book) + "/relations"))["relations"] if x["id"] == r["id"])
    assert rel["type"] == "afecto"                                          # the base type keeps the engines working
    edited = data(c.patch(ANA, f"{base(book)}/relations/{r['id']}", json={"label": "le enseñó a leer el mar", "sign": 1}))
    assert edited["origin"] == "author_written" and "label" in edited["authorFields"]
    hidden = data(c.put(ANA, base(book) + "/config", json={"relationTypes": [{"key": "mentor_de", "label": "Mentora de", "base": "afecto", "hidden": True}]}))
    assert hidden["relationTypes"][0]["hidden"] and hidden["relationTypes"][0]["label"] == "Mentora de"
    change = next(ch for ch in data(c.get(ANA, base(book) + "/changes"))["changes"] if ch["target"] == "config")
    data(c.post(ANA, f"{base(book)}/changes/{change['id']}/undo"))
    assert data(c.get(ANA, base(book) + "/config"))["relationTypes"][0]["label"] == "Mentor de"


def test_editing_and_merging_keep_what_the_author_wrote(c):
    book, _ = book_of(c, "Fusión")
    fia = ent(c, book, "Fia", notes="Viene del norte.")
    data(c.post(ANA, f"{base(book)}/entities/{fia['id']}/aliases", json={"form": "la del norte"}), 201)
    mujer = ent(c, book, "La mujer", notes="Camina de noche.")
    renamed = data(c.patch(ANA, f"{base(book)}/entities/{fia['id']}", json={"name": "Fia Ross", "stage": "semilla"}))
    assert renamed["name"] == "Fia Ross" and renamed["origin"] == "author_written" and renamed["locked"]
    merged = data(c.post(ANA, base(book) + "/entities/merge", json={"keepId": fia["id"], "mergeIds": [mujer["id"]]}))
    forms = sorted(a["form"] for a in merged["aliases"])
    assert forms == ["La mujer", "la del norte"] and merged["notes"] == "Viene del norte.\n\n— De «La mujer»: Camina de noche."   # nothing lost
    change = next(ch for ch in data(c.get(ANA, base(book) + "/changes"))["changes"] if ch["action"] == "merge")
    data(c.post(ANA, f"{base(book)}/changes/{change['id']}/undo"))
    assert data(c.get(ANA, f"{base(book)}/entities/{fia['id']}"))["notes"] == "Viene del norte."
    assert data(c.get(ANA, f"{base(book)}/entities/{mujer['id']}"))["notes"] == "Camina de noche."
    data(c.post(ANA, base(book) + "/entities/merge", json={"keepId": fia["id"], "mergeIds": [mujer["id"]]}))
    assert data(c.get(ANA, f"{base(book)}/entities/{fia['id']}/quotes"))["total"] == 2    # «La mujer» is looked for at once
