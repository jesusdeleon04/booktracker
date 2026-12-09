"""Atlas narrativo · Bloque C (C1 lineage, C2 causes, C3 time, C8 link before duplicating, C10 three kinds of basis).

Every test here fails without Bloque C. The last ones sweep every new finding for the laws: no quote, no finding; what the
author fixed does not change; a dismissed finding does not come back; derived kinship is never stored."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from tests.test_atlas_api import base, ent  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401


def book_of(c, name, chapters):
    book = new_book(c, name)["id"]
    ids = [write(c, f"{t} · {name}", book, content=x)["id"] for t, x in reversed(chapters)][::-1]
    return book, ids


def findings(c, book, code=None):
    fs = data(c.get(ANA, base(book) + "/findings"))["findings"]
    return [f for f in fs if code is None or f["code"] == code]


def kin_rel(c, book, a, b, key):
    return data(c.post(ANA, base(book) + "/kin", json={"sourceId": a, "targetId": b, "key": key}), 201)


# ── C1 · kinship with meaning ───────────────────────────────────────────────


def test_pure_kin_links_by_rule_with_their_direction():
    from services.atlas import kinship
    from services.atlas import text as T

    t = "Lena, hija de Aedo, cruzó el río. Tomás es el hermano de Lena. Aedo abrazó a su madre, Ruth. Ruth, viuda de Elías, calló."
    names = {"Lena": 1, "Aedo": 2, "Tomás": 3, "Ruth": 4, "Elías": 5}
    hits = sorted((m.start(), m.end(), names[n]) for n in names for m in __import__("re").finditer(n, t))
    got = {(x["src"], x["dst"], x["key"], x["rule"]) for x in kinship.kin_links(t, T.sentences(t), hits)}
    assert got == {(2, 1, "progenitor", "aposicion"), (3, 1, "hermano", "aposicion"), (4, 2, "progenitor", "posesivo"),
                   (4, 5, "pareja_viudo", "aposicion")}


def test_kin_from_the_text_is_a_proposal_with_its_quote_and_the_inverse_is_not_a_second_row(c):
    book, _ = book_of(c, "Linaje", [("Uno", "Lena, hija de Aedo, cruzó el río al amanecer."), ("Dos", "Tomás es el hermano de Lena.")])
    aedo, lena, tomas = ent(c, book, "Aedo"), ent(c, book, "Lena"), ent(c, book, "Tomás")
    analyze(c, book)
    tree = data(c.get(ANA, base(book) + "/kin"))
    eds = {(e["a"], e["b"]): e for e in tree["edges"]}
    pe = eds[(aedo["id"], lena["id"])]
    assert pe["key"] == "progenitor" and pe["label"] == "progenitor/a de" and pe["inverseLabel"] == "hijo/a de"
    assert pe["origin"] == "generated_unconfirmed" and pe["quotes"][0]["quote"] == "Lena, hija de Aedo, cruzó el río al amanecer."
    assert (lena["id"], aedo["id"]) not in eds and len(tree["edges"]) == 2
    gen = {p["id"]: p["generation"] for p in tree["people"]}
    assert gen[aedo["id"]] == 0 and gen[lena["id"]] == gen[tomas["id"]] == 1
    # the author already related the pair: the reading leaves it alone
    data(c.post(ANA, base(book) + f"/relations/{pe['id']}/dismiss"), 200)
    analyze(c, book)
    assert (aedo["id"], lena["id"]) not in {(e["a"], e["b"]) for e in data(c.get(ANA, base(book) + "/kin"))["edges"]}


def test_lineage_rules_become_findings_with_text_premises_and_rule(c):
    book, _ = book_of(c, "Reglas", [("Uno", "Aedo y Lena hablaron. Lena y Tomás callaron. Aedo, Tomás y Lena cenaron juntos.")])
    aedo, lena, tomas = ent(c, book, "Aedo", attrs={"nacimiento": "1900"}), ent(c, book, "Lena", attrs={"nacimiento": "1905"}), ent(c, book, "Tomás")
    kin_rel(c, book, aedo["id"], lena["id"], "progenitor")
    kin_rel(c, book, lena["id"], aedo["id"], "progenitor")           # Aedo, his own ancestor
    kin_rel(c, book, aedo["id"], tomas["id"], "progenitor")          # Lena and Tomás share a parent
    analyze(c, book)
    cyc = findings(c, book, "ciclo_genealogico")[0]
    assert cyc["severity"] == "error" and cyc["method"] == "regla"
    kinds = [e.get("kind") for e in cyc["evidence"]]
    assert kinds.count("texto") >= 1 and kinds.count("premisa") == 2 and kinds[-1] == "regla"
    assert all(e["origin"] == "author_written" for e in cyc["evidence"] if e.get("kind") == "premisa")
    assert findings(c, book, "edad_progenitor")[0]["message"] == "«Aedo» nació en 1900 y «Lena» en 1905: 5 años de diferencia."
    sib = findings(c, book, "hermanos_implicitos")[0]
    assert "medio hermanos" in sib["message"] and sib["severity"] == "sugerencia"
    data(c.post(ANA, base(book) + f"/findings/{sib['id']}/accept"), 200)  # «Hacerlos hermanos»
    assert any(e["key"] == "hermano" and e["origin"] == "author_written" for e in data(c.get(ANA, base(book) + "/kin"))["edges"])


def test_derived_kinship_is_computed_with_its_chain_and_never_stored(app, c):
    from atlas_models import AtlasRelation

    book, _ = book_of(c, "Derivados", [("Uno", "Ruth, Aedo, Lena, Tomás y Nilo.")])
    ruth, aedo, lena, tomas, nilo = (ent(c, book, n) for n in ("Ruth", "Aedo", "Lena", "Tomás", "Nilo"))
    kin_rel(c, book, ruth["id"], aedo["id"], "progenitor")
    kin_rel(c, book, aedo["id"], lena["id"], "progenitor")
    kin_rel(c, book, aedo["id"], tomas["id"], "hermano")
    kin_rel(c, book, tomas["id"], nilo["id"], "progenitor")
    with app.app_context():
        before = AtlasRelation.query.filter_by(book_id=book).count()
    d = data(c.get(ANA, base(book) + f"/kin/derived/{lena['id']}"))
    got = {(x["relation"], x["ofName"]): x for x in d["derived"]}
    assert set(got) >= {("nieto/a de", "Ruth"), ("sobrino/a de", "Tomás"), ("primo/a de", "Nilo")}
    assert [p["desc"] for p in got[("nieto/a de", "Ruth")]["chain"]] == ["«Aedo» progenitor/a de «Lena»", "«Ruth» progenitor/a de «Aedo»"]
    assert d["stored"] is False and got[("primo/a de", "Nilo")]["basis"] == "decision"
    with app.app_context():
        assert AtlasRelation.query.filter_by(book_id=book).count() == before


def test_kin_subtypes_live_in_the_menus_and_the_author_can_add_their_own(c):
    book, _ = book_of(c, "Menus", [("Uno", "Nada.")])
    cfg = data(c.get(ANA, base(book) + "/config"))
    keys = {t["key"]: t for t in cfg["builtinTypes"]}
    assert keys["progenitor"]["inverseLabel"] == "hijo/a de" and keys["pareja_viudo"]["state"] == "viudo"
    data(c.put(ANA, base(book) + "/config", json={"relationTypes": [{"label": "padrino de", "base": "parentesco", "role": "tutor", "directed": True,
                                                                          "inverseLabel": "ahijado/a de"}]}))
    a, b = ent(c, book, "Aedo"), ent(c, book, "Lena")
    r = kin_rel(c, book, a["id"], b["id"], "padrino_de")
    e = next(x for x in data(c.get(ANA, base(book) + "/kin"))["edges"] if x["id"] == r["id"])
    assert (e["label"], e["inverseLabel"], e["role"]) == ("padrino de", "ahijado/a de", "tutor")
    data(c.patch(ANA, base(book) + f"/kin/{r['id']}", json={"key": "progenitor"}))
    assert next(x for x in data(c.get(ANA, base(book) + "/kin"))["edges"] if x["id"] == r["id"])["key"] == "progenitor"


# ── C2 · causes ─────────────────────────────────────────────────────────────


def test_causes_between_two_sentences_in_a_row_and_the_why_view(c):
    book, _ = book_of(c, "Porque", [("Uno", "Aedo perdió el tren en Lisboa. Por eso Lena llegó tarde al faro.\n\nTomás lloró porque Lena llegó tarde.")])
    aedo, lena, tomas = ent(c, book, "Aedo"), ent(c, book, "Lena"), ent(c, book, "Tomás")
    analyze(c, book)
    w = data(c.get(ANA, base(book) + f"/why/{tomas['id']}"))
    eds = {(e["a"], e["b"]): e for e in w["edges"]}
    across = eds[(aedo["id"], lena["id"])]
    assert across["distance"] == 1 and across["basis"] == "texto" and across["confidence"] == 0.55
    assert across["quotes"][0]["quote"].startswith("Aedo perdió el tren en Lisboa. Por eso Lena")
    inside = eds[(lena["id"], tomas["id"])]
    assert inside["distance"] == 0 and inside["connector"] == "porque"
    assert w["roots"] == [aedo["id"]] and w["longest"] == [across["id"], inside["id"]]
    inf = w["inferred"][0]
    assert (inf["node"], inf["steps"], inf["confidence"], inf["kind"]) == (aedo["id"], 2, round(0.55 * 0.7, 3), "inferida")


def test_causal_cycles_unless_marked_as_a_loop_and_effect_before_cause(c):
    book, _ = book_of(c, "Ciclo", [("Uno", "Aedo, Lena y Tomás."), ("Dos", "Al día siguiente todo cambió."), ("Tres", "Tres días después volvió la calma.")])
    aedo, lena, tomas = ent(c, book, "Aedo"), ent(c, book, "Lena"), ent(c, book, "Tomás")
    rs = [data(c.post(ANA, base(book) + "/relations", json={"sourceId": x["id"], "targetId": y["id"], "type": "causa", "directed": True}), 201)
          for x, y in ((aedo, lena), (lena, tomas), (tomas, aedo))]
    analyze(c, book)
    cyc = findings(c, book, "causal_ciclo")[0]
    assert "«Aedo» → «Lena» → «Tomás» → «Aedo»" in cyc["message"] and cyc["evidence"][0]["kind"] == "texto"
    data(c.post(ANA, base(book) + "/why/loop", json={"relationIds": [r["id"] for r in rs], "group": "la espiral"}))
    assert not findings(c, book, "causal_ciclo")
    ms = sorted([m for m in data(c.get(ANA, base(book) + "/timeline"))["narrative"]], key=lambda m: m["position"] or 0)
    early, late = ms[0]["id"], ms[-1]["id"]
    data(c.post(ANA, base(book) + "/relations", json={"sourceId": late, "targetId": early, "type": "causa", "directed": True}), 201)
    analyze(c, book)
    f = findings(c, book, "efecto_antes_que_causa")[0]
    assert f["entityIds"] == sorted([early, late]) and f["evidence"][-1]["kind"] == "regla"


# ── C3 · time ───────────────────────────────────────────────────────────────


def test_more_time_marks_durations_and_disjunctions():
    from services.atlas import chronology

    assert chronology.time_expressions("Lena tenía doce años aquel invierno.")["age"] == 12
    assert chronology.time_expressions("Durante tres inviernos esperó.")["duration"] == (985, 1205)
    assert chronology.time_expressions("Hacía dos años que no llovía.")["before"] == (657, 804)
    x = chronology.time_expressions("Cada primavera el martes volvía.")
    assert (x["cycle"], x["season"], x["weekday"], x["repeat"]) == ("Cada primavera", "primavera", "martes", True)
    assert chronology.time_expressions("Llegó, no sé si antes o después de la tormenta.")["disjunction"] == "antes o después"
    r = chronology.solve([{"id": 1, "name": "Espera", "position": 0, "duration": (10, 20), "duration_match": "durante diez días"}], [])
    assert [c["rel"] for c in r["constraints"]] == ["dura"]


def test_constraints_derived_from_kinship_causes_and_ages_each_with_its_origin(c):
    book, _ = book_of(c, "Tiempo", [("Uno", "Lena tenía doce años cuando Aedo partió."), ("Dos", "Al día siguiente llovió sobre el puerto."),
                                     ("Tres", "Lena tenía quince años y miraba el mar."),
                                     ("Cuatro", "Nadie sabía si antes o después de la tormenta llegó el barco.")])
    aedo, lena = ent(c, book, "Aedo"), ent(c, book, "Lena")
    kin_rel(c, book, aedo["id"], lena["id"], "progenitor")
    na, nl = ent(c, book, "Nacimiento de Aedo", "hito"), ent(c, book, "Nacimiento de Lena", "hito")
    p, q = ent(c, book, "La partida", "hito"), ent(c, book, "El regreso", "hito")
    data(c.post(ANA, base(book) + "/relations", json={"sourceId": p["id"], "targetId": q["id"], "type": "causa", "directed": True}), 201)
    analyze(c, book)
    t = data(c.get(ANA, base(book) + "/timeline"))
    by = {c_["origen"]: c_ for c_ in t["constraints"] if c_.get("source") == "derivada"}
    assert (by["por parentesco"]["a"], by["por parentesco"]["b"]) == (na["id"], nl["id"])
    assert (by["por causa"]["a"], by["por causa"]["b"]) == (p["id"], q["id"])
    ages = by["por edades"]
    assert "12 años" in ages["desc"] and "15" in ages["desc"] and (ages["min_gap"], ages["max_gap"]) == (730, 1460)
    assert all(c_["basis"] == "regla" for c_ in by.values())
    assert {c_["origen"] for c_ in t["constraints"] if c_.get("orderId")} == {"por marca del texto"}
    assert t["disjunctions"] and t["disjunctions"][0]["match"] == "antes o después"
    assert findings(c, book, "disyuncion_temporal")[0]["evidence"][0]["quote"].startswith("Nadie sabía si antes o después")
    assert all("fix" in u for u in t["unanchored"])


# ── C8 · link before duplicating ────────────────────────────────────────────


def test_a_near_form_of_an_author_card_is_proposed_as_a_link_not_a_new_card(c):
    from services.atlas.reconcile import affine_key

    assert affine_key("la Ciudad") == affine_key("Ciudades") == affine_key("ciudad")
    assert affine_key("hermana") == affine_key("hermano") and affine_key("María") != affine_key("Mario")
    book, _ = book_of(c, "Afin", [("Uno", "Las Ciudades ardían. Las Ciudades caían. Las Ciudades callaban. La Ciudad del norte."),
                                   ("Dos", "Las Ciudades volvieron. Las Ciudades.")])
    mine = ent(c, book, "Ciudad", "simbolo")
    analyze(c, book)
    cards = data(c.get(ANA, base(book) + "/entities"))["entities"]
    assert not [e for e in cards if e["name"] == "Ciudades"]
    f = findings(c, book, "vincular_a_ficha")[0]
    assert f["entityIds"] == [mine["id"]] and f["acceptLabel"] == "Vincular" and f["evidence"][-1]["kind"] == "regla"
    data(c.post(ANA, base(book) + f"/findings/{f['id']}/accept"), 200)
    card = next(e for e in data(c.get(ANA, base(book) + "/entities"))["entities"] if e["id"] == mine["id"])
    assert "Ciudades" in [a["form"] for a in card["aliases"]]


# ── the laws, swept over every new finding (C10) ────────────────────────────


NEW_CODES = {"ciclo_genealogico", "parentesco_incompatible", "demasiados_progenitores", "parejas_solapadas", "hermanos_implicitos",
             "progenitor_implicito", "edad_progenitor", "causal_ciclo", "efecto_antes_que_causa", "hecho_sin_causa", "hecho_sin_consecuencia",
             "posible_bucle", "disyuncion_temporal", "vincular_a_ficha"}


def test_sovereignty_sweep_over_every_new_finding(app, c):
    from atlas_models import AtlasRelation

    book, _ = book_of(c, "Soberania", [("Uno", "Lena, hija de Aedo, cenó. Tomás, hijo de Lena, calló. Nilo, hijo de Aedo, rió."),
                                        ("Dos", "Nadie sabía si antes o después llegó el barco.")])
    aedo, lena, tomas, _nilo = ent(c, book, "Aedo"), ent(c, book, "Lena"), ent(c, book, "Tomás"), ent(c, book, "Nilo")
    mine = kin_rel(c, book, tomas["id"], aedo["id"], "progenitor")  # with the text, Aedo would be his own ancestor
    data(c.post(ANA, base(book) + f"/relations/{mine['id']}/lock"), 200)
    analyze(c, book)
    fs = [f for f in findings(c, book) if f["code"] in NEW_CODES]
    assert {"ciclo_genealogico", "hermanos_implicitos", "disyuncion_temporal"} <= {f["code"] for f in fs}
    for f in fs:
        assert any(e.get("quote") for e in f["evidence"]), f        # no quote, no finding
        assert f["method"] in ("regla", "heuristica", "estadistica")
        rule = [e for e in f["evidence"] if e.get("kind") == "regla"]
        assert rule and rule[0]["rule"] and 0 < rule[0]["confidence"] <= 1
    with app.app_context():
        from models import db

        r = db.session.get(AtlasRelation, mine["id"])
        assert (r.source_id, r.target_id, r.origin, r.locked) == (tomas["id"], aedo["id"], "author_written", True)  # what is fixed stays
    gone = next(f for f in fs if f["code"] == "hermanos_implicitos")
    data(c.post(ANA, base(book) + f"/findings/{gone['id']}/dismiss"), 200)
    analyze(c, book)
    assert not findings(c, book, "hermanos_implicitos")                  # dismissed does not come back
    d = data(c.get(ANA, base(book) + f"/kin/derived/{lena['id']}"))
    assert d["stored"] is False
    with app.app_context():
        assert not AtlasRelation.query.filter(AtlasRelation.book_id == book, AtlasRelation.label.like("%tío%")).count()


# ── the labelled corpus: measured, kept in docs and shown in the Atlas ───────


def test_the_corpus_measures_are_current_and_served(c):
    import json

    from services.atlas import corpus

    path = os.path.join(os.path.dirname(corpus.__file__), "corpus_c.json")
    with open(path, encoding="utf-8") as f:
        kept = json.load(f)
    now = corpus.evaluate()
    assert now == kept, "corpus_c.json no está al día: vuelve a generarlo"
    m = now["methods"]
    assert m["parentesco"]["precision"] >= 0.9 and m["parentesco"]["fn"] >= 1   # the cases it is known to miss stay missed
    assert m["tiempo"]["recall"] >= 0.8 and m["causa"]["fp"] >= 1                 # and the ones that fool it are counted
    assert data(c.get(ANA, "/api/atlas/corpus")) == kept


def test_the_drawer_of_the_writing_machine_counts_like_every_other_view(c):
    book, ids = book_of(c, "Cajon", [("Uno", "Lena volvió. Lena calló. La niña cantaba."), ("Dos", "Lena.")])
    lena = ent(c, book, "Lena")
    data(c.post(ANA, f"{base(book)}/entities/{lena['id']}/evidence", json={"writingId": ids[0], "start": 26, "end": 33}), 201)  # «La niña»
    data(c.post(ANA, f"{base(book)}/entities/{lena['id']}/evidence", json={"writingId": ids[0], "start": 0, "end": 4}), 201)    # over a mention
    drawer = data(c.get(ANA, f"/api/atlas/writings/{ids[0]}/drawer", query_string={"book": book}))
    row = next(e for e in drawer["entities"] if e["id"] == lena["id"])
    table = next(r for r in data(c.get(ANA, base(book) + "/table"))["rows"] if r["id"] == lena["id"])
    foot = next(r for r in data(c.get(ANA, base(book) + "/footprint"))["entities"] if r["id"] == lena["id"])
    card = next(e for e in data(c.get(ANA, base(book) + "/entities"))["entities"] if e["id"] == lena["id"])
    assert row["count"] == table["cells"][0] == foot["counts"][0] == 3 and row["mentions"] == 2
    assert card["presence"]["grounded"] == table["total"] == foot["total"] == 4
