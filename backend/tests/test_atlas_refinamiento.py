"""Atlas narrativo · Refinamiento, ajuste 2: a hypothesis of what a symbol does, by template with measured data and literal
quotes (no free prose), kept as a generated suggestion apart from the author's own meaning."""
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


FARO = [("Uno", "Lena miró el faro apagado y lloró en silencio.\n\nAedo cenaba."),
        ("Dos", "El faro seguía apagado. Lena subió al faro de noche.\n\nNadie más."),
        ("Tres", "Lena soñó con el faro apagado y despertó temblando.")]


def hyp(c, book):
    return [f for f in data(c.get(ANA, base(book) + "/findings"))["findings"] if f["code"] == "hipotesis_simbolo"]


def test_a_symbol_gets_a_hypothesis_by_template_with_its_data_and_literal_quotes(app, c):
    book, _ = book_of(c, "Faro", FARO)
    lena = ent(c, book, "Lena")
    faro = ent(c, book, "faro", "simbolo")
    analyze(c, book)
    f = hyp(c, book)[0]
    assert f["entityIds"] == [faro["id"]] and f["method"] == "estadistica" and f["severity"] == "sugerencia"
    assert f["message"].startswith("Hipótesis por plantilla, sin confirmar: «faro» aparece 4 veces en 3 escritos (3 párrafos).")
    assert "Suele ir con «Lena» (3 de 3 párrafos)." in f["message"] and "«apagado» (3)" in f["message"]
    assert "Lectura por plantilla: su función podría estar ligada a «Lena» y a «apagado»" in f["message"]
    quotes = [e["quote"] for e in f["evidence"] if e.get("kind") == "texto"]
    texts = [x for _t, x in FARO]
    assert quotes and all(any(q in t for t in texts) for q in quotes)               # literal passages of the manuscript
    rule = f["evidence"][-1]
    assert rule["kind"] == "regla" and rule["datos"]["con"][0]["id"] == lena["id"] and 0 < rule["confidence"] <= 0.8


def test_without_basis_the_atlas_keeps_quiet(c):
    book, _ = book_of(c, "Poco", [("Uno", "El faro."), ("Dos", "Nada más.")])
    ent(c, book, "faro", "simbolo")
    analyze(c, book)
    assert hyp(c, book) == []


def test_accepting_keeps_the_reading_as_a_suggestion_never_as_the_authors_meaning(c):
    book, _ = book_of(c, "Acepta", FARO)
    ent(c, book, "Lena")
    faro = ent(c, book, "faro", "simbolo")
    analyze(c, book)
    data(c.post(ANA, base(book) + f"/findings/{hyp(c, book)[0]['id']}/accept"), 200)
    e = data(c.get(ANA, f"{base(book)}/entities/{faro['id']}"))
    sug = e["attrs"]["significadoSugerido"]
    assert sug["origin"] == "generated_unconfirmed" and sug["texto"].startswith("Lectura por plantilla") and "significado" not in e["attrs"]
    # the author's own meaning: once written, the symbol has no more hypotheses and nothing of the engine touches it
    data(c.patch(ANA, f"{base(book)}/entities/{faro['id']}", json={"attrs": {**e["attrs"], "significado": "La espera de Lena."}}))
    analyze(c, book)
    assert hyp(c, book) == []
    assert data(c.get(ANA, f"{base(book)}/entities/{faro['id']}"))["attrs"]["significado"] == "La espera de Lena."


def test_a_dismissed_hypothesis_does_not_come_back(c):
    book, _ = book_of(c, "Descarta", FARO)
    ent(c, book, "Lena")
    ent(c, book, "faro", "simbolo")
    analyze(c, book)
    data(c.post(ANA, base(book) + f"/findings/{hyp(c, book)[0]['id']}/dismiss"), 200)
    analyze(c, book)
    assert hyp(c, book) == []
