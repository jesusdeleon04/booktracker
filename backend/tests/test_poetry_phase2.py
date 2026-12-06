"""
Poetry, phase 2: Gutenberg books, the local index, estimated forms, the new
Wikisources and the rule "free in Colombia". Offline: sources are recorded
fragments of real public-domain pages (tests/fixtures).
"""
import csv
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts"))

import pytest  # noqa: E402

import config  # noqa: E402
from services.poetry import catalog, curated, forms, gutenberg, gutenberg_parser, index, rights  # noqa: E402

FIXTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fixtures")


def fixture(name):
    with open(os.path.join(FIXTURES, name), encoding="utf-8") as fh:
        return fh.read()


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setattr(rights, "today_year", lambda: 2026)
    monkeypatch.setattr(config, "DATA_DIR", tempfile.mkdtemp())  # a fresh index per test
    monkeypatch.setattr(gutenberg, "_catalog", None)
    gutenberg._books.clear()


@pytest.fixture()
def client():
    from app import create_app

    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "p2.db")).test_client()


# ── separating poems ────────────────────────────────────────────────────────


def test_div_lines_keep_titles_stanzas_and_indent():
    poems, _ = gutenberg_parser.parse_html(fixture("gutenberg_lines.html"))
    assert [p["title"] for p in poems] == ["ERA UN AIRE SUAVE", "DIVAGACIÓN", "SONATINA"]
    sonatina = poems[2]["lines"]
    assert sonatina[0].startswith(" ") and "princesa está triste" in sonatina[0]
    assert "" in sonatina and "[Pg" not in "".join(sonatina)


def test_estrofa_markup_with_roman_numbered_poems():
    poems, _ = gutenberg_parser.parse_html(fixture("gutenberg_estrofas.html"))
    assert [p["title"] for p in poems] == ["ORILLAS DEL SAR · I", "ORILLAS DEL SAR · II"]
    assert any(l.startswith("  Aunque no alcancen") for l in poems[1]["lines"])


def test_titles_set_inside_the_verse_block():
    poems, _ = gutenberg_parser.parse_html(fixture("gutenberg_machado.html"))
    assert poems[-1]["title"] == "EN EL ENTIERRO DE UN AMIGO"
    assert poems[0]["lines"][0] == "He andado muchos caminos," and "" in poems[0]["lines"]


@pytest.mark.parametrize("name,parse", [("gutenberg_paragraphs.html", gutenberg_parser.parse_html),
                                        ("gutenberg_plain.txt", gutenberg_parser.parse_text)])
def test_unmarked_books_and_plain_text_drop_numbers_header_and_licence(name, parse):
    poems, _ = parse(fixture(name))
    lines = [l for p in poems for l in p["lines"]]
    assert "Atención pido al silencio" in lines
    assert not any(l.strip().isdigit() or "gutenberg" in l.lower() or "licence" in l for l in lines)


def test_poems_inside_tables_cantos_in_plain_paragraphs_and_narrow_prose():
    fable = """<body><table><tr><td><div class="stanza"><div class="vind2">Allá, en tiempo de entonces,</div>
    <div class="verse">y en tierras muy remotas,</div></div></td></tr></table>
    <table><tr><td>Índice ..... 3</td></tr></table></body>"""
    assert gutenberg_parser.parse_html(fable)[0][0]["lines"] == ["  Allá, en tiempo de entonces,", "y en tierras muy remotas,"]
    cantos = ("<body><p>I - Cantor y Gaucho.</p><p>Aquí me pongo a cantar<br>al compás de la vigüela,</p>"
              "<p>II</p><p>Ninguno me hable de penas<br>porque yo penando vivo,</p></body>")
    assert [p["title"] for p in gutenberg_parser.parse_html(cantos)[0]] == ["I - Cantor y Gaucho", "II · Ninguno me hable de penas"]
    prose = "<body><p>la mitad del viaje de la<br>vida me encontré en una selva de<br>sombras, por haberme apartado del<br>camino que llevaba a la</p></body>"
    assert gutenberg_parser.parse_html(prose)[0] == []


def test_header_facts_and_copyrighted_books():
    facts = gutenberg_parser.header_facts("Title: X\nOriginal publication: Madrid: Revista, 1928\n")
    assert facts == {"year": 1928, "translator": None}
    with pytest.raises(gutenberg_parser.Restricted):
        gutenberg_parser.header_facts("This is a COPYRIGHTED Project Gutenberg eBook")


# ── which books get in ──────────────────────────────────────────────────────


def test_catalog_rules_keep_doubtful_books_out():
    import build_gutenberg_catalog as build

    wikidata = build.load_wikidata(os.path.join(FIXTURES, "wikidata_pg_authors.csv"))
    with open(os.path.join(FIXTURES, "pg_catalog_sample.csv"), encoding="utf-8", newline="") as fh:
        verdicts = {int(r["Text#"]): build.judge(r, wikidata) for r in csv.DictReader(fh)}
    assert verdicts[72665][0][3] == "Q41408" and verdicts[68525][0][2] == "Antonio Machado"
    assert verdicts[47650][0] is not None  # an illustrator doesn't matter: images are dropped
    assert verdicts[57303][0][7] == "Manuel Aranda y Sanjuan"  # a translator who died in 1900
    assert 57303 in build.NOT_VERSE and 57303 not in gutenberg.catalog()  # but it is a prose translation
    assert verdicts[68131] == (None, "editor o prologuista protegido o sin fechas")
    assert verdicts[16201] == (None, "sin fecha de muerte")
    assert build.free_in_colombia(1945) and not build.free_in_colombia(1946)


def test_every_shipped_book_is_free_in_colombia():
    books = gutenberg.catalog()
    assert len(books) > 1000 and sum(1 for b in books.values() if b["lang"] == "es") >= 25
    for b in books.values():
        facts = dict(author_death=b["death"], translator_name=b["translator"], translator_death=b["translatorDeath"],
                     is_translation=bool(b["translator"]), source_declares_pd=True)
        assert rights.classify(jurisdiction="co", **facts)["allowsFullText"], b["id"]


# ── API ─────────────────────────────────────────────────────────────────────

BOOK = {"id": 999, "title": "Libro de prueba", "author": "Autora Antigua", "qid": "Q1", "birth": 1840, "death": 1885,
        "lang": "es", "translator": None, "translatorDeath": None, "countries": ["Colombia"]}
RECENT = {**BOOK, "id": 998, "title": "Otro", "author": "Autor Reciente", "death": 1936}
POEMS = [{"title": "Uno", "section": None, "lines": ["Verso primero del libro", "y el segundo verso"]},
         {"title": "Dos", "section": None, "lines": ["Otra cosa distinta", "para cerrar"]}]


@pytest.fixture()
def shelf(monkeypatch):
    monkeypatch.setattr(gutenberg, "_catalog", {999: BOOK, 998: RECENT})
    monkeypatch.setattr(gutenberg, "_download", lambda book_id: (POEMS, {"year": None, "translator": None}))


def test_book_navigation_and_attribution(client, shelf):
    book = client.get("/api/poetry/books/999").get_json()["data"]
    assert [p["title"] for p in book["poems"]] == ["Uno", "Dos"]
    first = client.get(f"/api/poetry/poems/{book['poems'][0]['id']}").get_json()["data"]
    assert first["lines"] and first["book"]["prev"] is None and first["book"]["next"] == book["poems"][1]["id"]
    assert first["source"]["name"] == "Project Gutenberg" and "gutenberg.org/ebooks/999" in first["attribution"]
    assert "Project Gutenberg License" in first["source"]["note"]
    assert client.get("/api/poetry/books/123").status_code == 404


def test_free_in_the_us_is_not_enough(client, shelf):
    book = client.get("/api/poetry/books/998?j=mx").get_json()["data"]  # †1936: protected in Mexico until 2036
    assert book["rights"]["status"] == "protected" and all(p["firstLine"] is None for p in book["poems"])
    poem = client.get(f"/api/poetry/poems/{book['poems'][0]['id']}?j=mx").get_json()["data"]
    assert poem["lines"] is None and "Verso primero" not in json.dumps(poem, ensure_ascii=False)
    assert client.get(f"/api/poetry/poems/{book['poems'][0]['id']}?j=co").get_json()["data"]["lines"]


def test_colombia_gates_every_new_source(client, monkeypatch):
    # Venezuela (60 years) would allow an author who died in 1960; Colombia would not.
    late = {**BOOK, "death": 1960}
    monkeypatch.setattr(gutenberg, "_catalog", {999: late})
    monkeypatch.setattr(gutenberg, "_download", lambda book_id: (POEMS, {"year": None, "translator": None}))
    assert client.get("/api/poetry/books/999?j=ve").get_json()["data"]["rights"]["allowsFullText"] is False


def test_the_index_never_stores_text_that_is_not_free_everywhere(client, shelf):
    client.get("/api/poetry/books/998")  # free in Colombia, not in Mexico
    items = client.get("/api/poetry/search?source=index&q=autor").get_json()["data"]["items"]
    assert [i["title"] for i in items] and all(i["preview"] is None for i in items)
    conn = index._connect()
    assert conn.execute("SELECT COUNT(*) FROM poems WHERE text IS NOT NULL OR first_line IS NOT NULL").fetchone()[0] == 0
    conn.close()


def test_the_index_searches_offline_with_filters(client, shelf):
    client.get("/api/poetry/books/999")

    def search(query):
        return client.get(f"/api/poetry/search?source=index&{query}").get_json()["data"]

    assert {i["title"] for i in search("q=segundo")["items"]} == {"Uno"}
    assert search("country=Colombia&era=xix")["total"] == 2
    assert search("country=Chile")["total"] == 0 and search("era=xx")["total"] == 0
    assert search("lang=fr")["total"] == 0 and search("form=soneto")["total"] == 0


def test_the_same_poem_from_two_sources_appears_once():
    lines = ["Volverán las oscuras golondrinas", "en tu balcón sus nidos a colgar"]
    author = {"name": "Gustavo Adolfo Bécquer", "qid": "Q203715", "birthYear": 1836, "deathYear": 1870}
    rows = [index.entry(pid="ws.es.a", source="wikisource", source_name="Wikisource", lang="es", title="Rima LIII",
                        lines=lines, author=author, universal=True),
            index.entry(pid="pg.es.b", source="gutenberg", source_name="Project Gutenberg", lang="es", title="LIII",
                        lines=["VOLVERÁN las oscuras golondrinas,", "otra puntuación"], author={**author, "name": "G. A. Bécquer"},
                        universal=True)]
    index.add(rows)
    found = catalog.search_index("golondrinas")
    assert found["total"] == 1 and len(found["items"]) == 1


# ── Wikisource in the new languages ─────────────────────────────────────────


def _portuguese(monkeypatch, death, writes):
    from services import http_client

    monkeypatch.setattr(http_client, "get_json", lambda *a, **k: json.loads(fixture("wikisource_pt.json")))
    monkeypatch.setattr(catalog.wikisource, "page_qids", lambda lang, titles: {t: "Q9" for t in titles})
    monkeypatch.setattr(catalog, "_people", lambda qids, errors=None: {"Q9": {
        "qid": "Q9", "key": None, "name": "Fernando Pessoa", "birthYear": 1888, "deathYear": death, "image": None,
        "description": "", "writesIn": writes}})
    title = json.loads(fixture("wikisource_pt.json"))["parse"]["title"]
    return catalog.make_id("wikisource", "pt", title)


def test_a_recorded_portuguese_page(client, monkeypatch):
    pid = _portuguese(monkeypatch, 1935, ["pt", "en"])
    data = client.get(f"/api/poetry/poems/{pid}?j=co").get_json()["data"]
    assert data["lines"][0].startswith("O mar jaz") and data["langName"] == "portugués"
    assert client.get(f"/api/poetry/poems/{pid}?j=mx").get_json()["data"]["lines"] is None


def test_new_wikis_need_the_language_confirmed_and_colombia(client, monkeypatch):
    pid = _portuguese(monkeypatch, 1935, [])  # we don't know the author wrote in Portuguese
    assert client.get(f"/api/poetry/poems/{pid}?j=co").get_json()["data"]["lines"] is None
    pid = _portuguese(monkeypatch, 1960, ["pt"])  # free in Venezuela, not in Colombia
    assert client.get(f"/api/poetry/poems/{pid}?j=ve").get_json()["data"]["lines"] is None


def test_a_work_s_title_page_is_not_offered_as_a_poem(monkeypatch):
    asked = {}

    def query(lang, params, ttl=0):
        asked.update(params)

        def page(title, category):
            return {"title": title, "index": len(title), "categories": [{"title": "Categoria:" + category}],
                    "links": [{"title": "Autor:Alguien"}]}

        return {"query": {"pages": [page("Mar y cel", "Mar y cel"), page("La mar", "Poesia amorosa")]}}

    monkeypatch.setattr(catalog.wikisource, "_query", query)
    hits, _, _ = catalog.wikisource.search("ca", "mar")
    assert "categories" in asked["prop"] and [h["pageTitle"] for h in hits] == ["La mar"]


# ── forms (estimates) ───────────────────────────────────────────────────────

SONNET = """En tanto que de rosa y azucena
se muestra la color en vuestro gesto,
y que vuestro mirar ardiente, honesto,
enciende al corazón y lo refrena;

y en tanto que el cabello, que en la vena
del oro se escogió, con vuelo presto
por el hermoso cuello blanco, enhiesto,
el viento mueve, esparce y desordena:

coged de vuestra alegre primavera
el dulce fruto antes que el tiempo airado
cubra de nieve la hermosa cumbre.

Marchitará la rosa el viento helado,
todo lo mudará la edad ligera
por no hacer mudanza en su costumbre.""".split("\n")

ROMANCE = """Que por mayo era, por mayo,
cuando hace la calor,
cuando los trigos encañan
y están los campos en flor,
cuando canta la calandria
y responde el ruiseñor,
cuando los enamorados
van a servir al amor""".split("\n")


def test_spanish_syllables():
    assert forms.syllables("En tanto que de rosa y azucena") == 11
    assert forms.syllables("Que por mayo era, por mayo,") == 8
    assert forms.syllables("y responde el ruiseñor") == 8


def test_forms_are_estimated_from_shape_and_metre():
    assert forms.detect(SONNET) == "soneto"
    assert forms.detect(ROMANCE) == "romance"
    assert forms.detect(ROMANCE[:3]) is None  # three octosyllables are not a haiku
    assert forms.detect(["Un viejo estanque.", "Se zambulle una rana,", "ruido del agua."]) == "haiku"
    assert forms.detect(["uno", "dos"]) is None


# ── editorial data ──────────────────────────────────────────────────────────


def test_anthologies_point_to_known_poets(client, monkeypatch):
    for a in curated.ANTHOLOGIES:
        assert a["poets"] and all(k in curated.POETS for k in a["poets"])
    monkeypatch.setattr(catalog, "_people", lambda qids, errors=None: {})
    data = client.get("/api/poetry/anthologies/modernismo").get_json()["data"]
    assert data["title"] == "Poetas del modernismo" and data["poets"]
    assert any("Darío" in b["author"]["name"] for b in data["books"])
    assert client.get("/api/poetry/anthologies/nada").status_code == 404
