"""Etapa 1 del editor: page breaks ([[salto]]) and scene breaks carried to every format."""
import io
import os
import sys
import zipfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services.epub_builder import _paragraphs, scene_html  # noqa: E402
from services.studio_blocks import count_words, parse_blocks, strip_media  # noqa: E402
from tests.test_libros import new_book, write  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

NL = chr(10)


def test_a_page_break_is_a_block_and_not_a_word():
    text = NL.join(["[[salto]]", "Uno dos.", "[[salto]]", "", "[[salto]]", "Tres.", "[[salto]]"])
    assert parse_blocks(text) == [{"type": "text", "text": "Uno dos."}, {"type": "break", "text": ""}, {"type": "text", "text": "Tres."}]
    assert "[[" not in strip_media(text)
    assert count_words(text) == 3


def test_scene_breaks_follow_the_design():
    text = NL.join(["Antes.", "", "* * *", "", "Después."])
    assert '<hr class="scene-break scene-rule"/>' in _paragraphs(text, scene_html("rule", "x"))
    assert '<p class="scene-break" role="separator">* * *</p>' in _paragraphs(text, scene_html("asterism", "x"))
    assert "role=\"separator\">❦</p>" in _paragraphs(text, scene_html(None, "❦"))
    assert "<p>* * *</p>" in _paragraphs(text)  # without a book (dedication, back text) it stays as typed


def test_the_epub_breaks_the_page_and_draws_the_scene_break(c):
    book = new_book(c, "Saltos")["id"]
    w = write(c, "Uno", book)
    content = NL.join(["Antes.", "", "* * *", "", "Medio.", "[[salto]]", "Después."])
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": content, "baseVersion": w["version"]}))
    data(c.patch(ANA, f"/api/studio/books/{book}/design", json={"separator": "asterism"}))
    r = c.get(ANA, f"/api/studio/books/{book}/file.epub")
    assert r.status_code == 200
    z = zipfile.ZipFile(io.BytesIO(r.data))
    chapter = next(z.read(n).decode("utf-8") for n in z.namelist() if n.startswith("OEBPS/text/ch") or "/ch0" in n)
    assert '<div class="page-break"></div>' in chapter
    assert 'class="scene-break"' in chapter and "[[salto]]" not in chapter
    assert chapter.index("Medio.") < chapter.index("page-break") < chapter.index("Después.")
    css = next(z.read(n).decode("utf-8") for n in z.namelist() if n.endswith("style.css"))
    assert ".page-break" in css and ".scene-break" in css


def test_a_published_copy_keeps_the_page_break(c):
    from tests.test_book_tertulia import publish
    from tests.test_social import BEA, befriend
    befriend(c, ANA, BEA)
    book = new_book(c, "Copia")["id"]
    w = write(c, "Uno", book)
    data(c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": NL.join(["Antes.", "[[salto]]", "Luego."]), "baseVersion": w["version"]}))
    pb = data(publish(c, ANA, book), 201)
    read = data(c.get(BEA, f"/api/book-publications/{pb['id']}/read"))
    blocks = [b for ch in read["chapters"] for b in ch["blocks"]]
    assert [b["type"] for b in blocks] == ["text", "break", "text"]
    assert c.get(BEA, f"/api/book-publications/{pb['id']}/file.epub").status_code in (200, 403)


def test_daily_goal_and_start_of_day_are_the_authors_own(c):
    book = new_book(c, "Metas")["id"]
    write(c, "Uno", book)
    meta = data(c.patch(ANA, f"/api/studio/books/{book}/meta", json={"dailyGoal": 500, "today": {"date": "2026-12-07", "start": 1200}}))["meta"]
    assert meta["dailyGoal"] == 500 and meta["today"] == {"date": "2026-12-07", "start": 1200}
    for bad in ({"dailyGoal": True}, {"today": {"date": "ayer", "start": 1}}, {"today": {"date": "2026-12-07", "start": -1}}):
        got = data(c.patch(ANA, f"/api/studio/books/{book}/meta", json=bad))["meta"]
        assert got.get("dailyGoal") in (None, 500) and got.get("today") in (None, {"date": "2026-12-07", "start": 1200}), bad
    assert data(c.patch(ANA, f"/api/studio/books/{book}/meta", json={"dailyGoal": None}))["meta"].get("dailyGoal") is None


def test_the_sheet_gives_characters_per_chapter(c):
    book = new_book(c, "Letras")["id"]
    w = write(c, "Uno", book)
    sheet = data(c.get(ANA, f"/api/studio/books/{book}"))
    rows = sheet.get("chapters") or []
    assert any(r["writingId"] == w["id"] and r["chars"] == len("Texto de Uno.") for r in rows)


def test_the_formatted_sheet_is_kept_next_to_the_text(c):
    book = new_book(c, "Formato")["id"]
    w = write(c, "Uno", book)
    rich = '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Hola","marks":[{"type":"bold"}]}]}]}'
    url = f"/api/studio/writings/{w['id']}"
    data(c.patch(ANA, url, json={"content": "Hola", "contentRich": rich, "baseVersion": w["version"]}))
    got = data(c.get(ANA, url))
    assert got["content"] == "Hola" and got["contentRich"] == rich
    # only the format changing is a new version too: another tab must not overwrite it silently
    assert c.patch(ANA, url, json={"contentRich": None, "baseVersion": w["version"]}).status_code == 409
    for bad in ("no es json", '{"type":"x"}', "[1]", 5):
        assert c.patch(ANA, url, json={"contentRich": bad}).status_code == 400, bad
    data(c.post(ANA, f"{url}/snapshots", json={}), 201)
    snap = data(c.get(ANA, f"{url}/snapshots"))["snapshots"][0]
    assert data(c.get(ANA, f"/api/studio/snapshots/{snap['id']}"))["contentRich"] == rich
    # a text change from elsewhere (book-wide replace) keeps the stored format for the editor to reconcile
    data(c.patch(ANA, url, json={"content": "Adiós"}))
    assert data(c.get(ANA, url))["contentRich"] == rich
    data(c.patch(ANA, url, json={"contentRich": None}))
    assert data(c.get(ANA, url))["contentRich"] is None
