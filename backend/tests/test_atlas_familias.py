"""Atlas narrativo · semantic families in the local engine (10 Dec 2026): the crossing by family (exact, morphological variant,
semantic field), exact quotes, the threshold against connectors, the views (Huella, Resonancias, Relaciones, Consultas), the
author's sovereignty (locked, author_fields, manuscript) and no dependency on Gemini or the network."""
import ast
import os
import socket
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.atlas import semantic as S  # noqa: E402
from tests.test_atlas_api import base, ent, err  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

CH = [
    ("Uno", "Mara llevaba el luto desde el invierno.\n\nEl duelo duraba y las lágrimas caían sobre el pan.\n\nEn la casa nadie hablaba."),
    ("Dos", "Hubo risas en el mercado. Nada más que pan y vino."),
    ("Tres", "La casa estaba vacía.\n\nLos lutos se acumulaban en la mesa; Tomás lloraba su duelo.\n\nUna tarde lluviosa. La lluvia no paraba."),
    ("Cuatro", "Un día cualquiera, con sol."),
    ("Cinco", "Mara vistió de luto otra vez; las lágrimas, el velorio, el dolor de todos.\n\nTomás miró la puerta del sombrero."),
]
LUTO = {"canonical": "luto", "label": "Luto", "variants": [], "field": ["duelo", "lágrimas", "velorio", "dolor", "casa", "de", "pero", "ab"]}
LLUVIA = {"canonical": "lluvia", "field": ["charco", "barro"]}


def book_of(c, name="Familias"):
    book = new_book(c, name)["id"]
    for t, x in reversed(CH):
        write(c, f"{t} {name}", book, content=x)
    return book


def put(c, book, families, status=200):
    res = c.put(ANA, base(book) + "/config", json={"families": families})
    assert res.status_code == status, res.get_json()
    return res.get_json()["data"] if status == 200 else res.get_json()


def fams(c, book):
    return {f["key"]: f for f in data(c.get(ANA, base(book) + "/families"))["families"]}


def chapter_texts(c, book):
    return {title: text for title, text in CH}


# ── the crossing ────────────────────────────────────────────────────────────


def test_crossing_by_family_types_and_traceable_quotes(c):
    book = book_of(c)
    cfg = put(c, book, [LUTO, LLUVIA])
    assert [f["key"] for f in cfg["families"]] == ["luto", "lluvia"] and cfg["families"][0]["origin"] == "author_written"
    luto = fams(c, book)["luto"]
    by = {(t["termino_texto"].lower(), t["tipo_coincidencia"]) for t in luto["terms"]}
    assert ("luto", "exacta") in by and ("lutos", "exacta") in by          # the plural is the same term
    assert {("duelo", "campo_semantico"), ("lágrimas", "campo_semantico"), ("velorio", "campo_semantico"), ("dolor", "campo_semantico")} <= by
    assert all(h["origin"] == "generated_unconfirmed" and h["method"] == "regla" for h in luto["hits"])
    for h in luto["hits"]:
        assert {"termino_texto", "familia", "termino_canonico", "tipo_coincidencia", "cita"} <= set(h)
        assert h["familia"] == "Luto" and h["termino_canonico"] == "luto"
        text = dict(CH)[h["title"].replace(" Familias", "")]
        assert text[h["start"]:h["end"]] == h["termino_texto"]              # the word, where it is
        assert text[h["citaStart"]:h["citaEnd"]] == h["cita"]               # the quote, exact
        assert h["citaStart"] <= h["start"] < h["end"] <= h["citaEnd"]
    # counts per chapter in reading order: 1 (luto, duelo, lágrimas), 0, 2 (lutos, duelo), 0, 4 (luto, lágrimas, velorio, dolor)
    assert luto["counts"] == [3, 0, 2, 0, 4] and luto["places"] == 9 and luto["proposes"] is True


def test_threshold_leaves_out_connectors_lone_field_terms_and_short_words(c):
    book = book_of(c)
    put(c, book, [LUTO])
    luto = fams(c, book)["luto"]
    reasons = {i["term"]: i["reason"] for i in luto["ignored"]}
    assert reasons["de"] == "demasiado corto" and reasons["pero"] == "palabra vacía o conector" and reasons["ab"] == "demasiado corto"
    words = {h["termino_texto"].lower() for h in luto["hits"]}
    assert "casa" not in words and "de" not in words                       # «casa» alone in a paragraph: a lone field term
    assert luto["lone"] == 2                                                # cap. 1 and cap. 3: «casa» with nothing else of the family
    assert "dolor" in words                                                 # «dolor» next to luto, lágrimas and velorio counts


def test_a_field_term_that_fills_the_book_is_a_connector(c):
    book = new_book(c, "Conector")["id"]
    for i in range(14):
        write(c, f"C{i}", book, content=f"Cada día hay pan.\n\nEl campo y la casa{' con luto' if i == 3 else ''}.")
    put(c, book, [{"canonical": "luto", "field": ["pan", "campo"]}])
    luto = fams(c, book)["luto"]
    assert {d["term"] for d in luto["discarded"]} == {"campo", "pan"} and "conector" in luto["discarded"][0]["reason"]
    assert [h["termino_texto"] for h in luto["hits"]] == ["luto"]


def test_morphological_variants_by_stem_and_not_by_similar_words(c):
    book = book_of(c)
    put(c, book, [LLUVIA, {"canonical": "sombra", "variants": ["penumbra"], "exclude": []}])
    lluvia = fams(c, book)["lluvia"]
    kinds = {h["termino_texto"].lower(): (h["tipo_coincidencia"], h["declarada"]) for h in lluvia["hits"]}
    assert kinds["lluvia"] == ("exacta", True)
    assert kinds["lluviosa"] == ("variante_morfologica", False)            # same stem by rule: found, not declared
    assert S.stem("sombra") == S.stem("sombras") == S.stem("sombrío") != S.stem("sombrero")
    assert "sombrero" not in {h["termino_texto"] for h in fams(c, book)["sombra"]["hits"]}
    assert S.stem("casa") != S.stem("caso")                                 # a short stem is never matched by


def test_declared_variants_and_the_authors_exclusions(c):
    from services.atlas.semantic import FamilyMatcher

    fam = {"key": "puerta", "label": "Puerta", "canonical": "puerta", "variants": ["umbral"], "field": [], "exclude": ["puerto"]}
    hits = FamilyMatcher([fam]).find("La puerta, dos puertas, el umbral y el puerto.")
    got = [(h["type"], h["declared"]) for h in hits]
    assert got == [("exacta", True), ("exacta", True), ("variante_morfologica", True)]   # «puerto» left out by her
    nostem = FamilyMatcher([{**fam, "exclude": []}]).find("el puerto")
    assert nostem and nostem[0]["type"] == "variante_morfologica" and nostem[0]["declared"] is False


def test_a_trivial_canonical_term_is_reported_not_searched(c):
    book = book_of(c)
    put(c, book, [{"canonical": "de", "field": []}])
    f = fams(c, book)["de"]
    assert f["places"] == 0 and f["ignored"][0]["reason"] == "demasiado corto" and f["hits"] == []
    err(c.put(ANA, base(book) + "/config", json={"families": [{"canonical": ""}]}), 400)
    err(c.put(ANA, base(book) + "/config", json={"families": [{"canonical": "a"}, {"canonical": "a"}]}), 400)


# ── the views ───────────────────────────────────────────────────────────────


def test_huella_and_resonancias_carry_the_family_with_its_words_and_quotes(c):
    book = book_of(c)
    put(c, book, [LUTO])
    foot = data(c.get(ANA, base(book) + "/footprint"))
    row = foot["families"][0]
    assert row["label"] == "Luto" and row["counts"] == [3, 0, 2, 0, 4] and row["total"] == 9 and row["origin"] == "generated_unconfirmed"
    assert {"termino_texto", "tipo_coincidencia", "count"} <= set(row["terms"][0]) and row["quotes"][0]["cita"]
    res = data(c.get(ANA, base(book) + "/resonances"))
    arcs = [a for a in res["arcs"] if a["kind"] == "familia"]
    assert arcs and all(a["entity"] is None and a["familyKey"] == "luto" and a["origin"] == "generated_unconfirmed" for a in arcs)
    arc = next(a for a in arcs if (a["from"], a["to"]) == (0, 2))
    assert arc["fromQuote"]["cita"] and arc["toQuote"]["termino_texto"] and arc["terms"]
    assert data(c.get(ANA, base(book) + "/resonances", query_string={"kinds": "personaje"}))["arcs"] == []  # a filter that is not hers
    assert not [a for a in data(c.get(ANA, base(book) + "/resonances", query_string={"origin": "mine"}))["arcs"] if a["kind"] == "familia"]


def test_a_family_shared_by_two_cards_proposes_a_relation_as_unconfirmed_and_accepting_confirms_it(c):
    book = book_of(c)
    tema, velo = ent(c, book, "El duelo", "tema"), ent(c, book, "El velo", "simbolo")
    put(c, book, [{**LUTO, "entities": [tema["id"], velo["id"]]}])
    analyze(c, book)
    fs = [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == "familia_relacion"
          and set(f["entityIds"]) == {tema["id"], velo["id"]}]       # (the cards the reading proposes get their own, below)
    assert len(fs) == 1 and fs[0]["method"] == "regla" and fs[0]["area"] == "relaciones" and sorted(fs[0]["entityIds"]) == sorted([tema["id"], velo["id"]])
    f = fs[0]
    assert "«Luto»" in f["message"] and f["acceptLabel"] == "Crear el vínculo"
    assert f["evidence"] and all(e["cita"] if "cita" in e else e["quote"] for e in f["evidence"])
    assert all({"termino_texto", "tipo_coincidencia", "familia"} <= set(e) for e in f["evidence"])
    rels = data(c.get(ANA, base(book) + "/relations"))["relations"]
    mine = [r for r in rels if r["label"].startswith("familia «") and {r["sourceId"], r["targetId"]} == {tema["id"], velo["id"]}]
    assert len(mine) == 1 and mine[0]["origin"] == "generated_unconfirmed" and mine[0]["type"] == "coaparece"
    out = data(c.post(ANA, f"{base(book)}/findings/{f['id']}/accept"))
    assert "creada" in out["result"]["done"] or "confirmada" in out["result"]["done"]
    rels = data(c.get(ANA, base(book) + "/relations"))["relations"]
    assert [r["origin"] for r in rels if r["id"] == mine[0]["id"]] == ["generated_confirmed"]
    cfg = data(c.get(ANA, base(book) + "/config"))
    assert cfg["families"][0]["entities"] == [tema["id"], velo["id"]] and cfg["families"][0]["origin"] == "author_written"  # hers, untouched


def test_a_card_named_where_another_cards_family_speaks_is_proposed_and_a_dismissal_sticks(c):
    book = book_of(c)
    tema, mara, tomas = ent(c, book, "El duelo", "tema"), ent(c, book, "Mara"), ent(c, book, "Tomás")
    put(c, book, [{**LUTO, "entities": [tema["id"]]}])
    analyze(c, book)
    fs = {f["entityIds"][0]: f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == "familia_relacion"}
    assert set(fs) == {min(mara["id"], tema["id"]), min(tomas["id"], tema["id"])}
    f = next(x for x in fs.values() if mara["id"] in x["entityIds"])
    assert "«Mara»" in f["message"] and "párrafos donde habla la familia" in f["message"]
    data(c.post(ANA, f"{base(book)}/findings/{f['id']}/dismiss"))
    analyze(c, book)
    left = [x for x in data(c.get(ANA, base(book) + "/findings"))["findings"] if x["code"] == "familia_relacion"]
    assert all(mara["id"] not in x["entityIds"] for x in left)


def test_huella_finding_when_the_family_speaks_where_the_card_is_not_named(c):
    book = book_of(c)
    tema = ent(c, book, "El duelo", "tema")
    put(c, book, [{**LUTO, "entities": [tema["id"]]}])
    analyze(c, book)
    fs = [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == "familia_huella"]
    assert len(fs) == 1 and fs[0]["area"] == "huella" and fs[0]["severity"] == "dato" and "«El duelo»" in fs[0]["message"]
    assert fs[0]["entityIds"] == [tema["id"]] and fs[0]["acceptLabel"] == "Dar por visto"


def test_consultas_take_a_family_as_an_operand_with_its_passages(c):
    book = book_of(c)
    mara = ent(c, book, "Mara")
    put(c, book, [LUTO])
    analyze(c, book)
    out = data(c.post(ANA, base(book) + "/query", json={"op": "co", "a": "f:luto", "b": mara["id"], "scope": "parrafo"}))
    assert out["a"] == "familia «Luto»" and out["counts"]["both"] == 2 and out["method"] == "regla"
    assert "luto" in out["passages"][0]["quote"] and out["passages"][0]["quote"].startswith("Mara llevaba")
    expr = data(c.post(ANA, base(book) + "/query", json={"op": "expr", "scope": "capitulo", "terms": [{"id": "f:luto"}, {"id": mara["id"], "join": "NO"}]}))
    assert expr["counts"]["hits"] == 1                                       # chapter 3: the family without Mara
    err(c.post(ANA, base(book) + "/query", json={"op": "co", "a": "f:no_existe", "b": mara["id"]}), 404)


# ── sovereignty ─────────────────────────────────────────────────────────────


def test_locked_cards_author_fields_and_the_manuscript_are_not_touched(c, app):
    from atlas_models import AtlasEntity
    from models import Writing

    book = book_of(c)
    tema = ent(c, book, "El duelo", "tema", notes="mío", attrs={"formulacion": "lo que queda"})
    data(c.patch(ANA, f"{base(book)}/entities/{tema['id']}", json={"notes": "mío, fijado"}))
    mara = ent(c, book, "Mara")
    own = data(c.post(ANA, base(book) + "/relations", json={"sourceId": mara["id"], "targetId": tema["id"], "type": "afecto"}), 201)
    with app.app_context():
        before_text = sorted((w.id, w.content) for w in Writing.query.filter_by(category_id=book).all())
        before = {e.id: (e.name, e.notes, e.attrs, e.locked, tuple(e.author_fields or []), e.origin, e.version)
                  for e in AtlasEntity.query.filter_by(book_id=book).all()}
    put(c, book, [{**LUTO, "entities": [tema["id"], mara["id"]]}])
    analyze(c, book)
    analyze(c, book)
    with app.app_context():
        assert sorted((w.id, w.content) for w in Writing.query.filter_by(category_id=book).all()) == before_text
        after = {e.id: (e.name, e.notes, e.attrs, e.locked, tuple(e.author_fields or []), e.origin, e.version)
                 for e in AtlasEntity.query.filter_by(book_id=book).all() if e.id in before}  # (the reading may add its own cards)
    assert after == before and after[tema["id"]][3] is True
    rels = data(c.get(ANA, base(book) + "/relations"))["relations"]
    assert [r["id"] for r in rels if "familia" in r["label"] and {r["sourceId"], r["targetId"]} == {tema["id"], mara["id"]}] == [] and [r for r in rels if r["id"] == own["id"]][0]["origin"] == "author_written"
    assert not [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"]
                if f["code"] == "familia_relacion" and set(f["entityIds"]) == {tema["id"], mara["id"]}]   # she already related them


def test_editing_the_family_withdraws_what_it_proposed_and_is_undoable(c):
    book = book_of(c)
    a, b = ent(c, book, "El duelo", "tema"), ent(c, book, "El velo", "simbolo")
    put(c, book, [{**LUTO, "entities": [a["id"], b["id"]]}])
    codes = lambda: [f["code"] for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"].startswith("familia_")]  # noqa: E731
    assert "familia_relacion" in codes()                                     # proposed as soon as she saves it
    put(c, book, [])
    assert codes() == [] and not [r for r in data(c.get(ANA, base(book) + "/relations"))["relations"] if r["label"].startswith("familia")]
    changes = data(c.get(ANA, base(book) + "/changes"))["changes"]
    last = next(x for x in changes if x["target"] == "config")
    data(c.post(ANA, f"{base(book)}/changes/{last['id']}/undo"))
    assert data(c.get(ANA, base(book) + "/config"))["families"][0]["key"] == "luto"


def test_a_group_of_cards_brings_its_members_to_the_family(c):
    book = book_of(c)
    a, b = ent(c, book, "El duelo", "tema"), ent(c, book, "El velo", "simbolo")
    cfg = c.put(ANA, base(book) + "/config", json={"groups": [{"label": "Pena", "type": "fichas", "members": [a["id"], b["id"]]}],
                                                    "families": [{**LUTO, "groups": ["pena", "no_hay"]}]}).get_json()["data"]
    assert cfg["families"][0]["groups"] == ["pena"]
    fs = [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == "familia_relacion"]
    assert len(fs) == 1


def test_suggest_a_draft_from_a_card_never_saves_it(c):
    book = new_book(c, "Borrador")["id"]
    for i in range(4):
        write(c, f"L{i}", book, content=f"Entró el luto en la sala; el velorio y el crespón negro.\n\n" + "\n\n".join(f"Otro asunto {i}{k}: el mercado, el pan y la plaza." for k in range(4)))
    tema = ent(c, book, "luto", "tema")
    analyze(c, book)
    out = data(c.post(ANA, base(book) + "/families/suggest", json={"entityId": tema["id"]}))
    d = out["draft"]
    assert d["canonical"] == "luto" and d["entities"] == [tema["id"]] and out["origin"] == "generated_unconfirmed" and out["saved"] is False
    assert {"velorio", "crespón"} <= set(d["field"]) and all(e["cita"] for e in out["evidence"])
    assert data(c.get(ANA, base(book) + "/config"))["families"] == []


# ── no Gemini, no network ───────────────────────────────────────────────────


def _imports(path):
    tree = ast.parse(open(path, encoding="utf-8").read())
    out = set()
    for n in ast.walk(tree):
        if isinstance(n, ast.Import):
            out |= {a.name for a in n.names}
        elif isinstance(n, ast.ImportFrom):
            out |= {(n.module or "") + "." + a.name for a in n.names} | {n.module or ""}
    return out


def test_the_family_engine_does_not_depend_on_gemini_or_the_network(c, monkeypatch):
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    for rel in ("services/atlas_families.py", "services/atlas/semantic.py"):
        mods = _imports(os.path.join(root, rel))
        assert not [m for m in mods if any(x in m.lower() for x in ("gemini", "google", "requests", "urllib", "httpx", "socket", "http.client", "openai"))], (rel, mods)
    assert os.environ.get("GEMINI_API_KEY", "") == ""

    def no_net(*a, **k):
        raise AssertionError("the family engine tried to reach the network")

    monkeypatch.setattr(socket.socket, "connect", no_net)
    monkeypatch.setattr(socket, "create_connection", no_net)
    book = book_of(c)
    tema, velo = ent(c, book, "El duelo", "tema"), ent(c, book, "El velo", "simbolo")
    put(c, book, [{**LUTO, "entities": [tema["id"], velo["id"]]}])
    analyze(c, book)
    assert fams(c, book)["luto"]["places"] == 9
    data(c.get(ANA, base(book) + "/footprint"))
    data(c.get(ANA, base(book) + "/resonances"))
    data(c.post(ANA, base(book) + "/families/suggest", json={"entityId": tema["id"]}))
