"""Importing .docx, .pdf and .epub as the chapters of a book: the author's words arrive as they are."""
import io
import json
import zipfile

import pytest

from app import create_app
from services import studio_import

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def _p(text="", style=None, bold=False, italic=False, brk=None):
    ppr = f'<w:pPr><w:pStyle w:val="{style}"/></w:pPr>' if style else ""
    rpr = "<w:rPr>" + ("<w:b/>" if bold else "") + ("<w:i/>" if italic else "") + "</w:rPr>"
    lines = text.split("\n")
    body = "<w:br/>".join(f'<w:t xml:space="preserve">{t}</w:t>' for t in lines) if text else ""
    page = '<w:br w:type="page"/>' if brk else ""
    return f"<w:p>{ppr}<w:r>{rpr}{page}{body}</w:r></w:p>"


def docx(*paragraphs):
    styles = "".join(f'<w:style w:styleId="{i}"><w:name w:val="{n}"/></w:style>'
                     for i, n in (("Titulo", "Title"), ("Ttulo1", "heading 1"), ("Ttulo2", "heading 2")))
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as zf:
        zf.writestr("word/document.xml", f'<w:document xmlns:w="{W_NS}"><w:body>{"".join(paragraphs)}</w:body></w:document>')
        zf.writestr("word/styles.xml", f'<w:styles xmlns:w="{W_NS}">{styles}</w:styles>')
    return out.getvalue()


def epub(docs, toc):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as zf:
        zf.writestr("mimetype", "application/epub+zip")
        zf.writestr("META-INF/container.xml", '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">'
                    '<rootfiles><rootfile full-path="O/c.opf"/></rootfiles></container>')
        items = "".join(f'<item id="d{i}" href="{n}" media-type="application/xhtml+xml"/>' for i, n in enumerate(docs))
        refs = "".join(f'<itemref idref="d{i}"/>' for i in range(len(docs)))
        zf.writestr("O/c.opf", '<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
                    f'<dc:title>Mareas</dc:title></metadata><manifest>{items}<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>'
                    f'</manifest><spine>{refs}</spine></package>')
        zf.writestr("O/nav.xhtml", f'<html><body><nav epub:type="toc"><ol>{toc}</ol></nav></body></html>')
        for name, body in docs.items():
            zf.writestr(f"O/{name}", f"<html><body>{body}</body></html>")
    return out.getvalue()


POEMS = docx(
    _p("Cuaderno de agua", "Titulo"),
    _p("Marea", "Ttulo1"), _p("La  mar   no vuelve,"), _p("\tvuelve el ruido\ncon sal."), _p(), _p("Y callo.", italic=True),
    _p("Orilla", "Ttulo1"), _p("Una piedra."), _p("otra, más  lejos…"),
)


def test_docx_headings_make_chapters_and_the_text_is_untouched():
    doc = studio_import.parse("poemas.docx", POEMS)
    assert (doc["title"], doc["mode"]) == ("Cuaderno de agua", "titulos")
    assert [c["title"] for c in doc["chapters"]] == ["Marea", "Orilla"]
    assert doc["chapters"][0]["content"] == "La  mar   no vuelve,\n\tvuelve el ruido\ncon sal.\n\nY callo."
    rich = json.loads(doc["chapters"][0]["contentRich"])
    assert len(rich["content"]) == len(doc["chapters"][0]["content"].split("\n"))  # one line, one block
    assert rich["content"][-1]["content"][0]["marks"] == [{"type": "italic"}]
    assert doc["chapters"][1]["contentRich"] is None


def test_docx_without_headings_splits_by_pages_or_stays_whole():
    data = docx(_p("Nocturno"), _p(), _p("uno"), _p("Alba", brk=True), _p(), _p("dos"))
    doc = studio_import.parse("p.docx", data)
    assert doc["mode"] == "paginas"
    assert [(c["title"], c["content"]) for c in doc["chapters"]] == [("Nocturno", "uno"), ("Alba", "dos")]
    whole = studio_import.parse("p.docx", data, "uno")
    assert len(whole["chapters"]) == 1 and whole["chapters"][0]["content"] == "Nocturno\n\nuno\nAlba\n\ndos"


def test_docx_chapter_names_without_styles():
    doc = studio_import.parse("n.docx", docx(_p("Capítulo 1"), _p("Era tarde."), _p("Capítulo 2"), _p("Seguía lloviendo.")))
    assert [(c["title"], c["content"]) for c in doc["chapters"]] == [("Capítulo 1", "Era tarde."), ("Capítulo 2", "Seguía lloviendo.")]


def test_epub_follows_its_contents_and_keeps_verses():
    data = epub(
        {"portada.xhtml": "<p>Mareas</p>",
         "a.xhtml": '<h1>Primero</h1>\n  <p>Dijo <em>no</em>,\n   y se fue.</p>\n  <p>&#160;&#160;Volvió.</p>',
         "b.xhtml": '<h2 id="x">Uno</h2><p>verso uno<br/>verso dos</p><p>verso tres<br/>verso cuatro</p><h2 id="y">Dos</h2><p>fin</p>'},
        '<li><a href="a.xhtml">Primero</a></li><li><a href="b.xhtml#x">Uno</a></li><li><a href="b.xhtml#y">Dos</a></li>')
    doc = studio_import.parse("m.epub", data)
    assert [c["title"] for c in doc["chapters"]] == ["Preliminares", "Primero", "Uno", "Dos"]
    assert not doc["chapters"][0]["listed"]
    assert doc["chapters"][1]["content"] == "Dijo no, y se fue.\n\xa0\xa0Volvió."
    assert doc["chapters"][2]["content"] == "verso uno\nverso dos\n\nverso tres\nverso cuatro"


@pytest.mark.parametrize("name, data", [("a.doc", b"\xd0\xcf\x11\xe0"), ("a.txt", b"hola"), ("a.docx", b"PK\x03\x04roto"),
                                        ("a.pdf", b"%PDF-1.4 roto"), ("a.pdf", b"")])
def test_files_that_cannot_be_read_say_so(name, data):
    with pytest.raises(studio_import.ImportProblem):
        studio_import.parse(name, data)


def _send(client, url, data=POEMS, **form):
    return client.post(url, data={"file": (io.BytesIO(data), "poemas.docx"), **form}, content_type="multipart/form-data")


def test_preview_writes_nothing_and_import_makes_the_book():
    client = create_app().test_client()
    before = client.get("/api/studio").get_json()["data"]["totals"]["writings"]
    preview = _send(client, "/api/studio/import/preview").get_json()["data"]
    assert [c["title"] for c in preview["chapters"]] == ["Marea", "Orilla"] and preview["name"] == "Cuaderno de agua"
    assert client.get("/api/studio").get_json()["data"]["totals"]["writings"] == before

    made = _send(client, "/api/studio/import", name=preview["name"])
    assert made.status_code == 201
    book = made.get_json()["data"]["bookId"]
    read = client.get(f"/api/studio/books/{book}/read").get_json()["data"]
    assert [c["title"] for c in read["chapters"]] == ["Marea", "Orilla"]
    assert _send(client, "/api/studio/import", name=preview["name"]).status_code == 409

    # into a book that exists: after what is already there, only what was ticked
    assert _send(client, "/api/studio/import", bookId=str(book), include="[1]").get_json()["data"]["created"] == 1
    sheet = client.get(f"/api/studio/books/{book}").get_json()["data"]
    assert [c["title"] for c in sheet["chapters"]] == ["Marea", "Orilla", "Orilla"]
    assert _send(client, "/api/studio/import", bookId="999999").status_code == 404


def test_parts_become_sections_and_the_books_epub_comes_back():
    client = create_app().test_client()
    data = docx(_p("La primera parte", "Ttulo1"), _p("Uno", "Ttulo2"), _p("texto uno"), _p("Dos", "Ttulo2"), _p("texto dos"))
    book = _send(client, "/api/studio/import", data, name="Con partes").get_json()["data"]["bookId"]
    items = client.get(f"/api/studio/books/{book}").get_json()["data"]["items"]
    assert [(n["kind"], n["title"], [c["title"] for c in n["children"]]) for n in items] == [("section", "La primera parte", ["Uno", "Dos"])]
    out = client.get(f"/api/studio/books/{book}/file.epub")
    again = studio_import.parse("vuelta.epub", out.data)
    texts = [c["content"] for c in again["chapters"] if c["listed"]]
    assert "texto uno" in texts and "texto dos" in texts
