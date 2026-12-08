"""Atlas narrativo · Bloque 2: a narrative book after «Leer libro».

Before: every proposed name was «Sin asignar · buzón» with no reason; Cronología was empty («RELATO» and «HISTORIA»
without milestones) because nothing proposed milestones and the order the text states was never stored; Resonancias
had bars without chapters and arcs that explained nothing.
Now: each name carries a suggested kind with its signals, method, confidence and a quote; sentences with a mark of
time become unconfirmed milestones and the order they state is stored in atlas_order (sentence in `note`); bars say
their chapter and what they measure; an arc can be asked for its rule and the real quotes at each end."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.atlas import kinds  # noqa: E402
from services.atlas import text as T  # noqa: E402
from tests.test_atlas_api import base, err  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

CHAPTERS = [
    ("El Consejo", "En la Segunda Era, el Consejo se reunía en la torre del Instituto. Sienne Vael llegó tarde y dijo que la Red había "
     "caído. Orvane Ceth la miró sin responder. Nadie en el Consejo quería hablar de Anathár.\n\nSienne Vael recordó la Casa de su "
     "madre. La Memoria del Instituto guardaba cada nombre."),
    ("La Red", "Al día siguiente, Orvane Ceth bajó a los archivos del Instituto. La Red seguía muda. Preguntó Sienne Vael por la Armonía "
     "Aplicada y Orvane Ceth respondió que era una herejía de la Segunda Era.\n\nEn Anathár, las campanas sonaban solas. La Memoria no "
     "explicaba nada."),
    ("Anathár", "Tres meses después, Sienne Vael cruzó el puerto de Anathár. La ciudad olía a sal. Sienne Vael pensó en la Casa.\n\n"
     "Un guardia del Consejo la detuvo y Sienne Vael mostró el sello del Instituto."),
    ("La Casa", "Años antes, la Casa había ardido. Orvane Ceth la sacó del fuego y la llevó al Instituto.\n\nLa Memoria de aquella noche "
     "era la única que Sienne Vael no podía borrar. La Armonía Aplicada prometía borrarla."),
    ("La Armonía", "En 1312 de la Segunda Era, el Consejo prohibió la Armonía Aplicada. Orvane Ceth votó en contra. Sienne Vael lo supo "
     "en Anathár.\n\nLa Red volvió a sonar aquella noche."),
]


def novel(c, name="Novela"):
    book = new_book(c, name)["id"]
    ids = [write(c, f"{t}", book, content=txt)["id"] for t, txt in reversed(CHAPTERS)]   # the newest writing reads first
    return book, ids[::-1]


def entities(c, book, **q):
    qs = "&".join(f"{k}={v}" for k, v in q.items())
    return {e["name"]: e for e in data(c.get(ANA, base(book) + "/entities" + (f"?{qs}" if qs else "")))["entities"]}


# ── pure rules ──────────────────────────────────────────────────────────────


def test_kind_signals_are_counted_not_guessed():
    text = "Sienne Vael dijo que no. Luego Sienne Vael llegó. Vivía en Anathár y volvió a Anathár. La Memoria del Instituto."
    sig, first = kinds.context_signals(text, "Sienne Vael")
    assert sig["habla"] == 1 and sig["accion"] == 1 and "dijo" in first["habla"][2]
    assert kinds.classify("Sienne Vael", sig)["kind"] == "personaje"
    sig, _ = kinds.context_signals(text, "Anathár")
    assert sig["lugar"] == 2 and kinds.classify("Anathár", sig)["kind"] == "lugar"
    assert kinds.classify("Segunda Era", {})["kind"] == "hito" and kinds.classify("Segunda Era", {})["method"] == "regla"
    assert kinds.classify("Instituto", {"articulo": 2})["rasgo"] == "institución"
    assert kinds.classify("Memoria", {"articulo": 3})["kind"] == "concepto"
    weak = kinds.classify("Zorba", {"accion": 1})
    assert weak["kind"] is None and weak["confianza"] == "baja" and "elige tú" in weak["motivo"]


def test_a_name_that_opens_sentences_is_found_without_its_opener():
    got = T.name_candidates("Sienne Vael llegó. Sienne Vael dijo algo. Vino Macondo. Luego Macondo ardió.", min_count=1)
    assert "sienne vael" in got and "vino macondo" not in got and "luego macondo" not in got and got["macondo"][1] == 2


# ── through the API ─────────────────────────────────────────────────────────


def test_proposals_carry_a_kind_a_reason_and_a_quote(c):
    book, _ = novel(c)
    run = analyze(c, book)
    assert run["stats"]["names"]["typed"] >= 6
    es = entities(c, book, stage="buzon")
    expect = {"Sienne Vael": "personaje", "Orvane Ceth": "personaje", "Anathár": "lugar", "Instituto": "lugar", "Consejo": "lugar",
              "Memoria": "concepto", "Segunda Era": "hito"}
    for name, kind in expect.items():
        e = es[name]
        assert e["kind"] == kind and e["origin"] == "generated_unconfirmed" and e["method"] == "heuristica", name
        t = e["attrs"]["tipo"]
        assert t["motivo"] and t["confianza"] in ("alta", "media") and t["method"] in ("regla", "heuristica"), name
    assert "dijo" in es["Sienne Vael"]["attrs"]["tipo"]["cita"] or "Sienne Vael" in es["Sienne Vael"]["attrs"]["tipo"]["cita"]
    assert es["Sienne Vael"]["presence"]["writings"] == 5 and es["Sienne Vael"]["presence"]["of"] == 5
    assert es["Instituto"]["attrs"]["escritos"] == 4 and es["Instituto"]["attrs"]["deEscritos"] == 5
    # Confirmar keeps the suggested kind and takes the card out of the inbox; Descartar is remembered whatever the kind
    acc = data(c.post(ANA, f"{base(book)}/entities/{es['Sienne Vael']['id']}/accept"))
    assert acc["kind"] == "personaje" and acc["stage"] == "activa" and acc["origin"] == "generated_confirmed"
    data(c.post(ANA, f"{base(book)}/entities/{es['Memoria']['id']}/dismiss"))
    moved = data(c.post(ANA, f"{base(book)}/entities/{es['Anathár']['id']}/move", json={"kind": "simbolo"}))
    assert moved["kind"] == "simbolo" and moved["origin"] == "generated_confirmed"
    analyze(c, book)
    again = entities(c, book)
    assert "Memoria" not in again and again["Anathár"]["kind"] == "simbolo" and again["Sienne Vael"]["stage"] == "activa"


def test_reading_fills_the_chronology_and_stores_the_order(c):
    book, _ = novel(c, "Cronos")
    run = analyze(c, book)
    st = run["stats"]["cronologia"]
    assert st["hitos"]["created"] == 4 and st["orden"]["created"] >= 2
    t = data(c.get(ANA, base(book) + "/timeline"))
    names = [m["name"] for m in t["narrative"]]
    assert "La Red · Al día siguiente" in names and "Anathár · Tres meses después" in names and "La Casa · Años antes" in names
    assert all(m["evidence"]["quote"] for m in t["narrative"] if m["origin"] == "generated_unconfirmed")
    assert t["diagnostic"]["marks"] == 4 and t["diagnostic"]["stored"] >= 2 and t["story"]["layers"]
    order = data(c.get(ANA, base(book) + "/order"))["order"]
    by = {m["id"]: m["name"] for m in t["narrative"]}
    pairs = {(by[o["aId"]], by[o["bId"]]): o for o in order}
    after = pairs[("La Red · Al día siguiente", "Anathár · Tres meses después")]
    assert after["method"] == "regla" and after["note"].startswith("Tres meses después") and after["minGap"] <= 90 <= after["maxGap"]
    before = pairs[("La Casa · Años antes", "Anathár · Tres meses después")]
    assert before["minGap"] == 365 and before["maxGap"] is None
    # lanes by character: the characters named in each milestone's sentence
    assert any(p["name"] == "Sienne Vael" for p in t["lanes"]["people"])


def test_the_author_keeps_what_they_touch_in_the_chronology(c):
    book, _ = novel(c, "Soberanía temporal")
    analyze(c, book)
    t = data(c.get(ANA, base(book) + "/timeline"))
    ids = {m["name"]: m["id"] for m in t["narrative"]}
    red, anathar, casa = ids["La Red · Al día siguiente"], ids["Anathár · Tres meses después"], ids["La Casa · Años antes"]
    data(c.patch(ANA, f"{base(book)}/entities/{red}", json={"name": "Orvane baja a los archivos"}))
    order = data(c.get(ANA, base(book) + "/order"))["order"]
    rule = next(o for o in order if (o["aId"], o["bId"]) == (casa, anathar))
    data(c.post(ANA, f"{base(book)}/order/{rule['id']}/dismiss"))
    mine = data(c.post(ANA, base(book) + "/order", json={"aId": anathar, "bId": red, "rel": "antes"}), 201)   # against the text
    analyze(c, book)
    kept = data(c.get(ANA, f"{base(book)}/entities/{red}"))
    assert kept["name"] == "Orvane baja a los archivos" and kept["origin"] == "generated_confirmed"
    order = data(c.get(ANA, base(book) + "/order"))["order"]
    assert not any((o["aId"], o["bId"]) == (casa, anathar) for o in order)          # dismissed: does not come back
    assert any(o["id"] == mine["id"] and o["origin"] == "author_written" for o in order)
    found = [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == "contradiccion_temporal"]
    assert len(found) == 1 and "Tres meses después" in found[0]["evidence"][0]["quote"]
    # the author creates, edits and deletes a milestone and an order from the view
    h = data(c.post(ANA, base(book) + "/entities", json={"name": "La fundación", "kind": "hito", "attrs": {"fecha": "1200"}}), 201)
    o = data(c.post(ANA, base(book) + "/order", json={"aId": h["id"], "bId": casa, "rel": "antes"}), 201)
    o = data(c.patch(ANA, f"{base(book)}/order/{o['id']}", json={"rel": "durante"}))
    assert o["rel"] == "durante" and "rel" in o["authorFields"]
    data(c.delete(ANA, f"{base(book)}/order/{o['id']}"))
    data(c.delete(ANA, f"{base(book)}/entities/{h['id']}"))
    assert h["id"] not in [m["id"] for m in data(c.get(ANA, base(book) + "/timeline"))["narrative"]]


def test_an_empty_chronology_says_what_was_measured(c):
    book = new_book(c, "Sin tiempo")["id"]
    write(c, "Uno", book, content="Ana miró el mar. Ana dijo que sí.")
    analyze(c, book)
    t = data(c.get(ANA, base(book) + "/timeline"))
    assert t["narrative"] == [] and t["diagnostic"]["marks"] == 0 and t["diagnostic"]["chapters"] == 1 and "al día siguiente" in t["diagnostic"]["rule"]


def test_resonances_say_their_chapters_and_explain_an_arc(c):
    book, ids = novel(c, "Ecos")
    analyze(c, book)
    r = data(c.get(ANA, base(book) + "/resonances"))
    assert [ch["number"] for ch in r["chapters"]] == list(range(1, 6)) and all("cards" in ch and "arcs" in ch for ch in r["chapters"])
    assert r["legend"]["bar"] == "palabras del capítulo" and r["legend"]["maxWords"] == max(ch["words"] for ch in r["chapters"])
    arc = next(a for a in r["arcs"] if a["entity"])
    d = data(c.get(ANA, f"{base(book)}/resonances/arc?entity={arc['entity']}&from={arc['from']}&to={arc['to']}"))
    assert d["from"]["number"] == arc["from"] + 1 and d["to"]["number"] == arc["to"] + 1
    assert d["from"]["quotes"] and d["to"]["quotes"] and all(q["quote"] for q in d["from"]["quotes"] + d["to"]["quotes"])
    assert d["entity"]["name"] in d["criterion"] and d["intensity"] == min(d["from"]["count"], d["to"]["count"]) and d["method"] == "regla"
    err(c.get(ANA, f"{base(book)}/resonances/arc?entity={arc['entity']}&from=3&to=1"), 404)
    err(c.get(ANA, f"{base(book)}/resonances/arc?entity=x"), 400)
