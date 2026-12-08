"""Atlas narrativo · Bloque 3: accepting a finding does what it says, the personal «a» and one-word names, a card added
by hand is looked for in the text, milestones can be placed by hand, marks of time anchor sensibly, prose gets motifs
and themes, and «Yo soy un hombre sincero» has 8 syllables (tests/test_metrics_cases.py)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.atlas import kinds  # noqa: E402
from services.atlas import prose  # noqa: E402
from services.atlas import text as T  # noqa: E402
from tests.test_atlas_api import base, ent, err, generated  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401


def finding(app, book, code, ids, message="", evidence=None):
    from atlas_models import AtlasFinding
    from models import StudioCategory, db
    from services.atlas import reconcile

    with app.app_context():
        owner = db.session.get(StudioCategory, book).user_id
        f = AtlasFinding(user_id=owner, book_id=book, code=code, severity="sugerencia", method="regla", area="x", message=message,
                         entity_ids=ids, evidence=evidence or [], fingerprint=reconcile.fingerprint(code, *ids), status="nuevo")
        db.session.add(f)
        db.session.commit()
        return f.id


def accept(c, book, fid, body=None, status=200):
    res = c.post(ANA, f"{base(book)}/findings/{fid}/accept", json=body or {})
    assert res.status_code == status, res.get_json()
    return res.get_json()["data"] if status == 200 else res.get_json()


# ── 1. «Aceptar» does what the finding proposes ─────────────────────────────


def test_accepting_an_alias_merges_and_can_be_undone(app, c):
    book = new_book(c, "Alias")["id"]
    lena = ent(c, book, "Lena Ruiz")
    prop = generated(app, book, kind="personaje", name="Lenita", stage="buzon")
    fid = finding(app, book, "posible_alias", [lena["id"], prop])
    shown = data(c.get(ANA, base(book) + "/findings"))["findings"][0]
    assert shown["acceptLabel"] == "Fusionar" and "deshacer" in shown["acceptEffect"]
    out = accept(c, book, fid)
    assert "Lenita" in out["result"]["done"] and out["result"]["entityId"] == lena["id"]   # the author's card stays
    kept = data(c.get(ANA, f"{base(book)}/entities/{lena['id']}"))
    assert [a["form"] for a in kept["aliases"]] == ["Lenita"]
    err(c.get(ANA, f"{base(book)}/entities/{prop}"), 404)
    change = next(ch for ch in data(c.get(ANA, base(book) + "/changes"))["changes"] if ch["action"] == "merge")
    data(c.post(ANA, f"{base(book)}/changes/{change['id']}/undo"))
    assert data(c.get(ANA, f"{base(book)}/entities/{prop}"))["name"] == "Lenita"


def test_two_cards_of_the_author_are_never_merged_on_their_own(app, c):
    book = new_book(c, "Mías")["id"]
    a, b = ent(c, book, "Ana"), ent(c, book, "Anita")
    fid = finding(app, book, "posible_alias", [a["id"], b["id"]])
    out = accept(c, book, fid, status=409)
    assert "fusiónalas tú" in out["error"]
    assert len(data(c.get(ANA, base(book) + "/findings"))["findings"]) == 1          # the finding stays


def test_accepting_relations_causes_and_seeds(app, c):
    book = new_book(c, "Consecuencias")["id"]
    a, b = ent(c, book, "Lena"), ent(c, book, "Tomás")
    fid = finding(app, book, "posible_relacion", [a["id"], b["id"]])
    rel = accept(c, book, fid, {"type": "afecto"})["result"]
    r = next(x for x in data(c.get(ANA, base(book) + "/relations"))["relations"] if x["id"] == rel["relationId"])
    assert r["type"] == "afecto" and r["origin"] == "generated_confirmed"
    cause = generated(app, book, what="relation", source_id=a["id"], target_id=b["id"], type="causa")
    fid = finding(app, book, "posible_causa", [a["id"], b["id"]], message="Por «porque»: «Lena» → «Tomás» (causa).")
    assert accept(c, book, fid)["result"]["relationId"] == cause
    assert next(x for x in data(c.get(ANA, base(book) + "/relations"))["relations"] if x["id"] == cause)["origin"] == "generated_confirmed"
    seed = ent(c, book, "La carta", "simbolo", stage="semilla")
    fid = finding(app, book, "semilla_mencionada", [seed["id"]])
    assert data(c.get(ANA, base(book) + "/findings"))["findings"][0]["acceptLabel"] == "Activar la semilla"
    accept(c, book, fid)
    assert data(c.get(ANA, f"{base(book)}/entities/{seed['id']}"))["stage"] == "activa"
    fid = finding(app, book, "desaparece", [a["id"]])
    assert data(c.get(ANA, base(book) + "/findings"))["findings"][0]["acceptLabel"] == "Dar por visto"
    assert accept(c, book, fid)["result"]["done"] == "Dado por visto."


# ── 2. names: the personal «a», one-word names, a card added by hand ────────


def test_personal_a_is_not_a_place_and_one_word_openers_are_names():
    text = "Lena buscó a Tomás. Vio a Tomás en el puerto. Se fue a Brava. Llegó a Brava al alba."
    sig, _ = kinds.context_signals(text, "Tomás")
    assert sig["persona_a"] == 2 and "lugar" not in sig and kinds.classify("Tomás", sig)["kind"] == "personaje"
    assert kinds.context_signals(text, "Brava")[0]["lugar"] == 2
    got = T.name_candidates("Lena llegó tarde. Lena buscó el barco. Pronto llegó el frío. Todo cambió. Luego Lena calló.", min_count=1)
    assert got["lena"][1] == 3 and "pronto" not in got and "todo" not in got and "luego" not in got


def test_a_card_added_by_hand_is_looked_for_in_the_text(c):
    book = new_book(c, "Brava")["id"]
    write(c, "Uno", book, content="Tomás volvió a Brava. En Brava, Tomás esperó el barco.")
    write(c, "Dos", book, content="Nadie en Brava recordaba a Tomás. El faro de Brava seguía apagado.")
    tomas = ent(c, book, "Tomás")
    assert tomas["scan"]["mentions"] == 3 and tomas["scan"]["writings"] == 2
    brava = ent(c, book, "Brava", "lugar")
    s = brava["scan"]
    assert s["mentions"] == 4 and s["method"] == "regla" and s["quotes"][0]["quote"]
    assert [x["name"] for x in s["links"]] == ["Tomás"] and s["links"][0]["sentences"] == 3
    f = next(x for x in data(c.get(ANA, base(book) + "/findings"))["findings"] if x["code"] == "vinculo_nuevo")
    assert f["method"] == "regla" and f["evidence"] and f["acceptLabel"] == "Crear el vínculo"
    accept(c, book, f["id"], {"type": "ocurre_en"})
    assert any(r["type"] == "ocurre_en" for r in data(c.get(ANA, base(book) + "/relations"))["relations"])
    note = data(c.post(ANA, base(book) + "/inbox", json={"text": "Brava"}), 201)                    # a quick note (inbox untouched)
    scan = data(c.post(ANA, f"{base(book)}/entities/{note['id']}/scan"))
    assert note["kind"] == "sin_asignar" and scan["suggestion"]["kind"] == "lugar"                  # shown, not applied
    assert "Brava" not in [x["name"] for x in scan["links"]]                                        # same name: not a link
    data(c.post(ANA, f"{base(book)}/entities/{brava['id']}/scan"))                                  # scanning again adds nothing
    pairs = [tuple(sorted(x["entityIds"])) for x in data(c.get(ANA, base(book) + "/findings"))["findings"] if x["code"] == "vinculo_nuevo"]
    assert len(pairs) == len(set(pairs)) and tuple(sorted((brava["id"], tomas["id"]))) not in pairs   # accepted: gone


# ── 3. the chronology: placing by hand, anchors ─────────────────────────────


CHRONO = [
    ("Uno", "Lena llegó a Brava en invierno. Al día siguiente buscó el barco."),
    ("Dos", "Tres meses después, el barco volvió vacío."),
    ("Tres", "Nadie habló del barco."),
    ("Cuatro", "Nadie habló de nada."),
    ("Cinco", "Mientras tanto, Tomás cruzaba el desierto."),
    ("Seis", "Años antes, Tomás había jurado no volver."),
]


def chrono_book(c, name):
    book = new_book(c, name)["id"]
    for t, txt in reversed(CHRONO):
        write(c, t, book, content=txt)
    analyze(c, book)
    return book


def test_marks_anchor_to_their_scene_or_say_they_have_none(c):
    book = chrono_book(c, "Anclas")
    t = data(c.get(ANA, base(book) + "/timeline"))
    names = {m["id"]: m["name"] for m in t["narrative"]}
    loose = {x["name"]: x for x in t["unanchored"]}
    assert "Cinco · Mientras tanto" in loose and "3 capítulos" in loose["Cinco · Mientras tanto"]["reason"]
    rules = [(names[c_["a"]], c_["rel"], names[c_["b"]]) for c_ in t["constraints"] if c_.get("orderId")]
    assert ("Uno · Al día siguiente", "antes", "Dos · Tres meses después") in rules
    assert not any(r == "simultaneo" for _a, r, _b in rules)                                         # no anchor invented
    assert ("Seis · Años antes", "antes", "Cinco · Mientras tanto") in rules                         # the narrative present


def test_a_milestone_can_be_placed_in_the_telling_and_in_the_story(c):
    book = chrono_book(c, "Colocar")
    t = data(c.get(ANA, base(book) + "/timeline"))
    ids = {m["name"]: m["id"] for m in t["narrative"]}
    h = data(c.post(ANA, base(book) + "/entities", json={"name": "La fundación", "kind": "hito"}), 201)
    def told():
        return [m["name"] for m in data(c.get(ANA, base(book) + "/timeline"))["narrative"]]
    data(c.post(ANA, f"{base(book)}/entities/{h['id']}/place", json={"axis": "relato", "where": "inicio"}))
    assert told()[0] == "La fundación"
    data(c.post(ANA, f"{base(book)}/entities/{h['id']}/place", json={"axis": "relato", "where": "final"}))
    assert told()[-1] == "La fundación"
    data(c.post(ANA, f"{base(book)}/entities/{h['id']}/place", json={"axis": "relato", "where": "despues", "ref": ids["Uno · Al día siguiente"]}))
    assert told()[1] == "La fundación"
    data(c.post(ANA, f"{base(book)}/entities/{h['id']}/place", json={"axis": "relato", "where": "posicion", "n": 3}))
    assert told()[2] == "La fundación"
    out = data(c.post(ANA, f"{base(book)}/entities/{h['id']}/place", json={"axis": "historia", "where": "antes", "ref": ids["Seis · Años antes"]}))
    o = out["orders"][0]
    assert o["origin"] == "author_written" and o["locked"] and (o["aId"], o["bId"], o["rel"]) == (h["id"], ids["Seis · Años antes"], "antes")
    out = data(c.post(ANA, f"{base(book)}/entities/{h['id']}/place", json={"axis": "historia", "where": "inicio"}))
    t = data(c.get(ANA, base(book) + "/timeline"))
    assert t["story"]["layers"][0] == [h["id"]]
    err(c.post(ANA, f"{base(book)}/entities/{h['id']}/place", json={"axis": "historia", "where": "posicion", "n": 2}), 400)
    lena = ent(c, book, "Lena")
    err(c.post(ANA, f"{base(book)}/entities/{lena['id']}/place", json={"axis": "relato", "where": "inicio"}), 400)


# ── 4. prose gets motifs and themes ─────────────────────────────────────────


PROSE = [
    ("Uno", "El faro se apagó aquella noche. Ana miró el faro desde la playa. La muerte rondaba el puerto."),
    ("Dos", "Nadie subía al faro. En la tumba de su padre, Ana dejó una carta."),
    ("Tres", "El faro volvió a encenderse. El luto de Ana duró un año; la muerte no se nombraba. La tumba quedó sola; nadie habló de la muerte."),
]


def test_prose_motifs_and_themes_are_proposed_with_a_quote(c):
    found = prose.prose_motifs([{"writing_id": i, "text": t} for i, (_n, t) in enumerate(PROSE)])
    assert "faro" in found and found["faro"]["poems"] == 3 and "Ana" not in str(list(found))
    book = new_book(c, "Faro")["id"]
    for t, txt in reversed(PROSE):
        write(c, t, book, content=txt)
    run = analyze(c, book)
    assert run["stats"]["motivos_prosa"]["created"] >= 1 and run["stats"]["temas"]["created"] == 1
    es = {e["name"]: e for e in data(c.get(ANA, base(book) + "/entities"))["entities"]}
    faro = es["faro"]
    assert faro["kind"] == "simbolo" and faro["method"] == "estadistica" and faro["origin"] == "generated_unconfirmed"
    assert "faro" in faro["attrs"]["primera"]["quote"] and "no es un nombre" in faro["attrs"]["regla"]
    tema = next(e for e in es.values() if e["kind"] == "tema")
    assert tema["method"] == "estadistica" and "un recuento, no una lectura" in tema["attrs"]["regla"] and tema["attrs"]["primera"]["quote"]
    fp = data(c.get(ANA, base(book) + "/footprint"))
    row = next(r for r in fp["entities"] if r["name"] == "faro")
    assert sum(1 for x in row["counts"] if x) == 3
