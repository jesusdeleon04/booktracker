"""Etapa C · the design of a book and what the assembled book carries: parts, depth and editorial pieces."""
import json
import os
import subprocess
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from models import StudioBook  # noqa: E402
from tests.test_book_structure import structure  # noqa: E402
from tests.test_book_tertulia import publish  # noqa: E402
from tests.test_libros import leaf, new_book, put, write  # noqa: E402
from tests.test_social import ANA, BEA, app, befriend, c, data  # noqa: E402,F401


def design(c, book, body, tok=ANA):
    return c.patch(tok, f"/api/studio/books/{book}/design", json=body)


def read(c, book):
    return data(c.get(ANA, f"/api/studio/books/{book}/read"))


def test_design_is_checked_partial_and_keeps_everything_else(app, c):
    book = new_book(c, "Diseño")["id"]
    data(put(c, book, {"baseVersion": 0, "extra": {"atlas": {"k": 1}}}))
    got = data(design(c, book, {"trim": "6x9", "size": 12, "justify": False, "backText": "  Al volver.  "}))["design"]
    assert got == {"trim": "6x9", "size": 12, "justify": False, "backText": "Al volver."}
    data(design(c, book, {"margins": "wide"}))
    assert read(c, book)["design"]["trim"] == "6x9" and read(c, book)["design"]["margins"] == "wide"
    with app.app_context():
        assert json.loads(StudioBook.query.filter_by(category_id=book).one().extra)["atlas"] == {"k": 1}
    # reset keeps the words, drops the choices; a null goes back to the default
    assert data(design(c, book, {"reset": True}))["design"] == {"backText": "Al volver."}
    assert data(design(c, book, {"backText": None}))["design"] == {}
    for bad in ({"trim": "a4"}, {"size": 40}, {"justify": "sí"}, {"fuente": "x"}, {"size": True}):
        assert design(c, book, bad).status_code == 400, bad
    assert design(c, book, {"trim": "a5"}, tok=BEA).status_code == 404
    # the sheet's own save does not undo the design
    data(design(c, book, {"trim": "5x8"}))
    s = data(c.get(ANA, f"/api/studio/books/{book}"))
    data(put(c, book, {"baseVersion": s["version"], "title": "Otro"}))
    assert read(c, book)["design"] == {"trim": "5x8"}


def test_the_read_book_carries_parts_depth_and_pieces(c):
    book = new_book(c, "Partes")["id"]
    w = [write(c, t, book) for t in ("Uno", "Dos", "Tres", "Cuatro")]
    tree = [
        {"kind": "matter", "matterKind": "credits", "zone": "front", "title": "Créditos", "body": "© Ana"},
        {"kind": "section", "title": "Invierno", "children": [leaf(w[0]), {"kind": "section", "title": "Noche", "children": [leaf(w[1])]}]},
        {"kind": "section", "title": "Oculta", "included": False, "children": [leaf(w[2])]},
        {"kind": "section", "title": "Verano", "children": [leaf(w[3])]},
        {"kind": "matter", "matterKind": "other", "zone": "back", "title": "Otras obras", "body": "Un libro."},
    ]
    data(structure(c, book, tree, 0))
    got = read(c, book)
    assert [(ch["title"], [(p["title"], p["number"], p["depth"]) for p in ch.get("parts", [])], ch.get("depth", 1)) for ch in got["chapters"]] == [
        ("Uno", [("Invierno", "I", 1)], 2),
        ("Dos", [("Noche", "", 2)], 3),
        ("Cuatro", [("Verano", "II", 1)], 2),
    ]
    assert got["front"]["items"][0]["kind"] == "credits" and got["back"]["items"][0]["kind"] == "other"


def test_published_copies_keep_the_parts(c):
    befriend(c, ANA, BEA)
    book = new_book(c, "Copia")["id"]
    w = write(c, "Uno", book)
    data(structure(c, book, [{"kind": "section", "title": "Invierno", "children": [leaf(w)]}], 0))
    pb = data(publish(c, ANA, book), 201)
    got = data(c.get(BEA, f"/api/book-publications/{pb['id']}/read"))
    assert got["chapters"][0]["parts"][0]["title"] == "Invierno"


def test_the_epub_carries_the_design_parts_and_pieces(c):
    import io
    import zipfile

    book = new_book(c, "Epub")["id"]
    w = write(c, "Uno", book)
    data(structure(c, book, [
        {"kind": "matter", "matterKind": "credits", "zone": "front", "body": "© Ana 2026"},
        {"kind": "section", "title": "Invierno", "children": [leaf(w)]},
        {"kind": "matter", "matterKind": "acknowledgements", "zone": "back", "body": "Gracias."},
    ], 0))
    data(design(c, book, {"bodyFont": "courier", "backText": "Al volver.", "aboutText": "Escribe de noche."}))
    r = c.get(ANA, f"/api/studio/books/{book}/file.epub")
    assert r.status_code == 200
    z = zipfile.ZipFile(io.BytesIO(r.data))
    names = z.namelist()
    text = "".join(z.read(n).decode("utf-8") for n in names if n.endswith((".xhtml", ".css", ".opf")))
    for piece in ("© Ana 2026", "Parte I", "Invierno", "Agradecimientos", "Gracias.", "Escribe de noche.", "Al volver.", "Courier Prime"):
        assert piece in text, piece
    assert any("CourierPrime_400Regular.ttf" in n for n in names)
    assert text.index("© Ana 2026") < text.index("Gracias.")


EPUBCHECK = os.environ.get("EPUBCHECK_JAR")  # the official validator (W3C): only where somebody has it


@pytest.mark.skipif(not EPUBCHECK, reason="define EPUBCHECK_JAR para validar con EPUBCheck")
@pytest.mark.parametrize("edition", ["clasica", "antigua", "moderna", "mecanografiada", "horaAzul"])
def test_epubcheck_finds_nothing_wrong(c, tmp_path, edition):
    book = new_book(c, "Válido & <raro> " + edition)["id"]
    body = "Un párrafo.\n\n* * *\n\nVerso uno\nverso dos"
    w = [data(c.post(ANA, "/api/studio/writings", json={"title": t, "content": body, "clientKey": f"v-{t}-{edition}", "bookId": book}), 201) for t in ("Uno", "Dos")]
    data(put(c, book, {"baseVersion": 0, "edition": edition, "subtitle": "Sub", "dedication": "Para ti", "epigraph": "Algo", "preface": "Prólogo."}))
    s = data(c.get(ANA, f"/api/studio/books/{book}"))
    data(structure(c, book, [
        {"kind": "matter", "matterKind": "credits", "zone": "front", "body": "© Ana"},
        {"kind": "section", "title": "Parte & <1>", "children": [leaf(w[0]), {"kind": "section", "title": "Noche", "children": [leaf(w[1])]}]},
        {"kind": "matter", "matterKind": "other", "zone": "back", "body": "Otro libro."},
    ], s["version"]))
    data(design(c, book, {"backText": "Detrás.", "aboutText": "Sobre."}))
    r = c.get(ANA, f"/api/studio/books/{book}/file.epub")
    assert r.status_code == 200
    path = tmp_path / "libro.epub"
    path.write_bytes(r.data)
    got = subprocess.run(["java", "-jar", EPUBCHECK, str(path)], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180)
    assert got.returncode == 0, (got.stdout + got.stderr)[-3000:]
