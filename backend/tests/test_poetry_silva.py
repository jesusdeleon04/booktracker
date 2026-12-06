"""José Asunción Silva on es.wikisource: the three reasons his poems did not show or open.

No network: the Wikisource API is replaced by small real-shaped samples.
"""
from services.poetry import wikisource

AUTHOR = "Autor:José Asunción Silva"


def test_an_authors_surname_is_not_a_verse_category():
    # "Silva" is also a metric form: the novel's category must not make it look like verse
    assert not wikisource._looks_like_verse("es", "De sobremesa", ["ES-D", "Obras de José Asunción Silva"], False)
    assert wikisource._looks_like_verse("es", "A veces", ["Poesías de José Asunción Silva"], False)
    assert wikisource._looks_like_verse("es", "Silvas de X", ["Silvas"], False)


VERSE_PRE = """<div id="headertemplate">…</div><div style="text-align:justify"><p><br /></p>
<div class="verse"><pre>A veces, cuando en alta noche tranquila,
sobre las teclas vuela tu mano blanca,

¡Cómo tendíais las alas, ensueños vanos!
</pre></div></div>"""

VERSE_BR = """<div class="mw-parser-output"><div id="ws-data" style="display:none"></div><div style="text-align:justify"><p><br /></p><p>Una noche, <br />
una noche toda llena de perfumes, <br />
una noche, <br />
en que ardían las luciérnagas, <br />
a mi lado, lentamente, <br />
contra mí ceñida, <br />
toda, muda y pálida <br />
por la senda caminabas.
</p></div></div>"""

PROSE = """<div class="mw-parser-output"><div style="text-align:justify"><p>Un párrafo largo de prosa, sin saltos de línea,
que cuenta cosas y sigue contando.</p><p>Otro párrafo<br />con un solo salto.</p></div></div>"""


def test_verse_inside_pre_keeps_lines_and_stanzas():
    assert wikisource.extract_poem(VERSE_PRE) == [
        "A veces, cuando en alta noche tranquila,",
        "sobre las teclas vuela tu mano blanca,",
        "",
        "¡Cómo tendíais las alas, ensueños vanos!",
    ]


def test_verse_typed_as_a_paragraph_with_line_breaks():
    lines = wikisource.extract_poem(VERSE_BR)
    assert lines[0] == "Una noche,"
    assert lines[-1] == "por la senda caminabas."
    assert len(lines) == 8


def test_prose_is_never_taken_for_a_poem():
    assert wikisource.extract_poem(PROSE) == []


def _page(title, cats=(), links=(), index=1):
    return {"title": title, "index": index, "categories": [{"title": f"Categoría:{c}"} for c in cats],
            "links": [{"title": l} for l in links]}


def test_author_list_comes_from_the_poetry_category(monkeypatch):
    seen = []

    def fake_query(lang, params, ttl=0):
        seen.append(params["gsrsearch"])
        if "incategory" in params["gsrsearch"]:
            assert params["gsrsearch"] == 'incategory:"Poesías de José Asunción Silva"'
            return {"query": {"pages": [_page("A veces", ["Poesías de José Asunción Silva"], index=1),
                                        _page("Nocturno (Silva)", ["Poesías de José Asunción Silva"], index=2)]}}
        return {"query": {"pages": [_page("De sobremesa", ["Obras de José Asunción Silva"], [AUTHOR]),
                                    _page("Nocturno", ["Wikisource:Páginas de desambiguación"], [AUTHOR], index=2)]}}

    monkeypatch.setattr(wikisource, "_query", fake_query)
    hits, _, _ = wikisource.search("es", author_page=AUTHOR, limit=10)
    assert [h["pageTitle"] for h in hits] == ["A veces", "Nocturno (Silva)"]
    assert all(h["authorPages"] == [AUTHOR] for h in hits)
    assert len(seen) == 2


def test_authors_without_the_category_still_use_their_links(monkeypatch):
    def fake_query(lang, params, ttl=0):
        if "incategory" in params["gsrsearch"]:
            return {"query": {"pages": []}}
        return {"query": {"pages": [_page("Rima I", ["Rimas de Bécquer"], ["Autor:Gustavo Adolfo Bécquer"])]}}

    monkeypatch.setattr(wikisource, "_query", fake_query)
    hits, _, _ = wikisource.search("es", author_page="Autor:Gustavo Adolfo Bécquer", limit=10)
    assert [h["pageTitle"] for h in hits] == ["Rima I"]


STANZAS = """<div class="mw-parser-output"><div style="text-align:justify"><p><br />
Cuando al quererlo la suerte<br />
se mezclan a nuestras vidas,<br />
de la ausencia o de la muerte,<br />
las penas desconocidas,
</p><p><br />
y, envueltos en el misterio<br />
van, con rapidez que asombra,<br />
amigos al cementerio,<br />
ilusiones a la sombra,
</p></div></div>"""


def test_verse_with_one_paragraph_per_stanza():
    lines = wikisource.extract_poem(STANZAS)
    assert lines[0] == "Cuando al quererlo la suerte"
    assert "" in lines and lines[-1] == "ilusiones a la sombra,"
    assert len(lines) == 9
