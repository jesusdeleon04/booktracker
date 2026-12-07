"""Etapa 3 · the formatted sheet carried to the exports."""
import io
import json
import subprocess
import os
import sys
import zipfile

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.rich_blocks import formatted_blocks, line_paragraphs  # noqa: E402
from services.studio_blocks import parse_blocks  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, BEA, app, befriend, c, data  # noqa: E402,F401

NL = chr(10)
TOKEN = "a" * 32


def t(text, *marks):
    node = {"type": "text", "text": text}
    if marks:
        node["marks"] = list(marks)
    return node


def p(*runs, **attrs):
    node = {"type": "paragraph", "content": list(runs)}
    if attrs:
        node["attrs"] = attrs
    return node


BOLD = {"type": "bold"}
RED = {"type": "textStyle", "attrs": {"color": "rgb(138, 45, 34)", "fontFamily": '"Courier Prime"', "fontSize": "28px"}}
DOC = {"type": "doc", "content": [
    {"type": "heading", "attrs": {"level": 2}, "content": [t("Parte")]},
    p(t("El "), t("mar", BOLD, RED), t(" quieto."), textAlign="center"),
    {"type": "bulletList", "content": [{"type": "listItem", "content": [p(t("uno"))]}, {"type": "listItem", "content": [p(t("dos"))]}]},
    {"type": "callout", "content": [p(t("aviso"))]},
    p(),
    {"type": "pageBreak"},
    {"type": "blockquote", "content": [p(t("cita"))]},
]}
TEXT = NL.join(["Parte", "El mar quieto.", "• uno", "• dos", "aviso", "", "[[salto]]", "cita"])


def test_one_paragraph_per_line_and_the_blocks_stay_the_same():
    paras = line_paragraphs(TEXT, json.dumps(DOC))
    assert len(paras) == len(TEXT.split(NL))
    assert paras[0]["k"] == "h2" and paras[1]["a"] == "center"
    assert paras[1]["r"][1] == ["mar", {"b": True, "c": "#8a2d22", "f": "courier", "z": 28}]
    assert paras[2]["li"] == "ul" and paras[4]["box"] and paras[7]["q"]
    blocks = formatted_blocks(TEXT, json.dumps(DOC))
    assert [{k: v for k, v in b.items() if k != "rich"} for b in blocks] == parse_blocks(TEXT)
    for b in blocks:
        if b["type"] == "text":
            assert len(b["rich"]) == len(b["text"].split(NL))


def test_a_change_made_to_the_text_elsewhere_keeps_the_shape():
    paras = line_paragraphs(TEXT.replace("mar", "océano") + NL + "nuevo", json.dumps(DOC))
    assert paras[1]["r"][1][0] == "océano" and paras[1]["r"][1][1]["b"]
    assert paras[-1] == {"k": "p", "r": [["nuevo", {}]]}


def test_broken_or_hostile_documents_fall_back_to_the_text():
    for rich in (None, "", "{mal", "[1]", '{"type":"doc","content":[1,{"type":"paragraph","content":5}]}'):
        blocks = formatted_blocks("a" + NL + "b", rich) if rich != '{"type":"doc","content":[1,{"type":"paragraph","content":5}]}' else parse_blocks("a")
        assert blocks[0]["text"].startswith("a")
    bad = {"type": "doc", "content": [p(t("x", {"type": "textStyle", "attrs": {"color": 'red" onload="x', "fontSize": "900px"}}))]}
    assert line_paragraphs("x", json.dumps(bad)) is None  # nothing valid in it: plain text
    plain = {"type": "doc", "content": [p(t("x"))]}
    assert formatted_blocks("x", json.dumps(plain)) == parse_blocks("x")


def test_epub_and_published_copy_carry_the_format(c):
    befriend(c, ANA, BEA)
    book = new_book(c, "Formato")["id"]
    w = write(c, "Uno", book)
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": TEXT, "contentRich": json.dumps(DOC), "baseVersion": w["version"]}))
    r = c.get(ANA, f"/api/studio/books/{book}/file.epub")
    assert r.status_code == 200
    z = zipfile.ZipFile(io.BytesIO(r.data))
    chapter = next(z.read(n).decode("utf-8") for n in z.namelist() if "/ch0" in n)
    for piece in ('<h2 class="sheet-head">Parte</h2>', "<strong>mar</strong>", "color: #8a2d22", "font-size: 1.47em",
                  "<ul><li>", '<div class="boxed">', "<blockquote>", "al-center"):
        assert piece in chapter, piece
    assert "• uno" not in chapter
    assert any("CourierPrime_400Regular.ttf" in n for n in z.namelist())
    from xml.etree import ElementTree
    for n in z.namelist():
        if n.endswith(".xhtml"):
            ElementTree.fromstring(z.read(n))  # well-formed, or an e-reader refuses the book
    from tests.test_book_tertulia import publish
    pb = data(publish(c, ANA, book), 201)
    read = data(c.get(BEA, f"/api/book-publications/{pb['id']}/read"))
    assert read["chapters"][0]["blocks"][0]["rich"][0]["k"] == "h2"


def test_columns_header_and_footer_are_checked_design_choices(c):
    book = new_book(c, "Columnas")["id"]
    url = f"/api/studio/books/{book}/design"
    got = data(c.patch(ANA, url, json={"columns": 2, "headerText": " Mi cabecera ", "footerText": "Mi pie"}))["design"]
    assert got == {"columns": 2, "headerText": "Mi cabecera", "footerText": "Mi pie"}
    for bad in ({"columns": 3}, {"columns": True}, {"columns": "2"}, {"headerText": 5}):
        assert c.patch(ANA, url, json=bad).status_code == 400, bad
    assert data(c.patch(ANA, url, json={"columns": None, "headerText": ""}))["design"] == {"footerText": "Mi pie"}


@pytest.mark.skipif(not os.environ.get("EPUBCHECK_JAR"), reason="define EPUBCHECK_JAR para validar con EPUBCheck")
def test_epubcheck_accepts_a_formatted_book(c, tmp_path):
    book = new_book(c, "Validar")["id"]
    w = write(c, "Uno", book)
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": TEXT, "contentRich": json.dumps(DOC), "baseVersion": w["version"]}))
    path = tmp_path / "formato.epub"
    path.write_bytes(c.get(ANA, f"/api/studio/books/{book}/file.epub").data)
    got = subprocess.run(["java", "-jar", os.environ["EPUBCHECK_JAR"], str(path)], capture_output=True, text=True, errors="replace")
    assert got.returncode == 0, got.stdout + got.stderr


def test_work_type_notebook_diary_dates_and_printed_sources(c):
    befriend(c, ANA, BEA)
    book = new_book(c, "Diario")["id"]
    write(c, "Lunes", book)
    sheet = data(c.get(ANA, f"/api/studio/books/{book}"))
    data(c.put(ANA, f"/api/studio/books/{book}", json={"baseVersion": sheet["version"], "title": "Diario", "kind": "diario", "chapters": [{"writingId": r["writingId"]} for r in sheet["chapters"]]}))
    data(c.patch(ANA, f"/api/studio/books/{book}/design", json={"numbering": "none"}))
    assert c.patch(ANA, f"/api/studio/books/{book}/design", json={"numbering": "letras"}).status_code == 400
    meta = data(c.patch(ANA, f"/api/studio/books/{book}/meta", json={"notes": "secreta", "ideas": ["una", " "], "sources": ["Rilke, Cartas"], "printSources": True}))["meta"]
    assert meta["ideas"] == ["una"] and meta["notes"] == "secreta"
    got = data(c.get(ANA, f"/api/studio/books/{book}/read"))
    assert " de " in got["chapters"][0]["date"]
    assert got["back"]["items"][-1] == {"id": "fuentes", "kind": "custom", "title": "Fuentes", "text": "Rilke, Cartas"}
    z = zipfile.ZipFile(io.BytesIO(c.get(ANA, f"/api/studio/books/{book}/file.epub").data))
    text = "".join(z.read(n).decode("utf-8") for n in z.namelist() if n.endswith(".xhtml"))
    assert 'class="entry-date"' in text and "Rilke, Cartas" in text and "secreta" not in text
    from tests.test_book_tertulia import publish
    pb = data(publish(c, ANA, book), 201)
    shared = c.get(BEA, f"/api/book-publications/{pb['id']}/read").get_data(as_text=True)
    assert "secreta" not in shared and "Rilke" in shared and '"date"' in shared
