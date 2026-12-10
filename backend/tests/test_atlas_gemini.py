"""Atlas narrativo · el análisis opcional con Gemini (símbolos y resonancias), con el cliente falso: nunca la API real."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from services import atlas_gemini  # noqa: E402
from tests.test_atlas_api import base, ent  # noqa: E402
from tests.test_atlas_bloque5 import ARC, book_of  # noqa: E402
from tests.test_atlas_reading import analyze  # noqa: E402
from tests.test_social import ANA, app, c, data  # noqa: E402,F401

FAKE_KEY = "test-key-not-real"


class Resp:
    def __init__(self, payload):
        self.text = json.dumps(payload) if not isinstance(payload, str) else payload


class FakeClient:
    """Stands in for google.genai.Client: answers (or raises) from a script, and records every call."""

    def __init__(self, script):
        self.script, self.calls = list(script), []
        self.models = self

    def generate_content(self, model, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        step = self.script.pop(0) if len(self.script) > 1 else self.script[0]
        if isinstance(step, Exception):
            raise step
        if callable(step):                     # an answer that depends on the chapter in the request
            step = step(json.loads(contents))
        return Resp(step)


class Err429(Exception):
    code = 429


@pytest.fixture
def gem(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_KEY)
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.delenv("ATLAS_GEMINI", raising=False)
    sleeps = []
    monkeypatch.setattr(atlas_gemini, "_sleep", sleeps.append)

    def install(*script):
        fake = FakeClient(script)
        monkeypatch.setattr(atlas_gemini, "_client", lambda key: fake)
        fake.sleeps = sleeps
        return fake

    return install


CH1 = ARC[0][1]
CH3 = ARC[2][1]
Q1 = "Aedo soñó con el mar aquella noche."        # literal, chapter 1
Q1B = "—Aedo, despierta —dijo Lena."               # literal, chapter 1: far from the first mention
Q3 = "Aedo volvió a ver a Lena en la plaza"        # literal, chapter 3
QUOTE_OF = {1: Q1, 3: Q3}


def per_chapter(make):
    """An answer built from the chapter each request carries (the fake repeats its last step for every call)."""
    return lambda req: make(req["capitulo"]["numero"])


def symbol_book(c, name="Símbolos"):
    book = book_of(c, name, ARC)
    sym = ent(c, book, "Aedo", "simbolo", notes="Mis notas: el que sueña.", attrs={"significado": "el sueño"})
    ent(c, book, "Lena")
    return book, sym




def good_symbol(n):
    q = QUOTE_OF[n]
    return {"evidencia_suficiente": True, "funcion_simbolica": "Marca el paso entre vigilia y sueño.",
            "evolucion": [{"tramo": "?", "cambio": "Aparece soñando.", "cita": q}],
            "conexiones": [{"ficha": "Lena", "motivo": "Comparten escena.", "cita": q}], "citas": [q]}


def post_symbol(c, book, sym, **body):
    return data(c.post(ANA, f"{base(book)}/entities/{sym['id']}/gemini", json=body or None))


def snapshot(c, book, sym):
    e = data(c.get(ANA, f"{base(book)}/entities/{sym['id']}"))
    return {k: e[k] for k in ("notes", "attrs", "origin", "locked", "authorFields", "version")}


def writing_ids(app, book):
    from models import Writing

    with app.app_context():
        return {w.title.split(" · ")[0]: w.id for w in Writing.query.filter_by(category_id=book).all()}


# ── without a key, switched off, rate-limited or broken: the Atlas keeps working ──


def test_no_key_is_a_status_and_nothing_is_sent(c, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "")
    book, sym = symbol_book(c)
    out = post_symbol(c, book, sym)
    assert out["status"] == "sin_clave" and out["available"] is False and out["result"] is None
    assert data(c.get(ANA, f"{base(book)}/entities/{sym['id']}"))["name"] == "Aedo"   # the local engine is untouched


def test_switched_off_even_with_a_key(c, gem, monkeypatch):
    fake = gem({})
    monkeypatch.setenv("ATLAS_GEMINI", "0")
    book, sym = symbol_book(c)
    # the route itself answers the controlled «analysis_disabled» notice (503) and never reaches the client
    res = c.post(ANA, f"{base(book)}/entities/{sym['id']}/gemini", json={})
    assert res.status_code == 503 and res.get_json()["code"] == "analysis_disabled" and fake.calls == []


def test_a_429_is_retried_with_growing_backoff_then_falls_back(c, gem):
    fake = gem(Err429("429 RESOURCE_EXHAUSTED"))
    book, sym = symbol_book(c)
    out = post_symbol(c, book, sym)
    assert out["status"] == "limite" and out["result"] is None and "caché" in out["message"]
    assert len(fake.calls) == atlas_gemini.RETRIES + 1 and fake.sleeps == [2.0, 4.0, 8.0]


def test_a_429_that_clears_gives_the_draft(c, gem):
    book, sym = symbol_book(c)
    fake = gem(Err429("429"), per_chapter(good_symbol))
    out = post_symbol(c, book, sym)
    assert out["status"] == "ok" and len(fake.calls) == 3 and fake.sleeps == [2.0]   # 1 retry + one request per chapter


def test_other_errors_and_malformed_answers_fall_back(c, gem):
    book, sym = symbol_book(c)
    gem(RuntimeError("red caída"))
    assert post_symbol(c, book, sym)["status"] == "error"
    gem("esto no es JSON")
    assert post_symbol(c, book, sym)["status"] == "respuesta"
    gem({"funcion_simbolica": "falta lo demás"})                      # valid JSON, wrong schema
    assert post_symbol(c, book, sym)["status"] == "respuesta"


def test_a_failure_halfway_keeps_what_was_read_and_says_it_is_partial(c, gem):
    book, sym = symbol_book(c)
    fake = gem(good_symbol(1), Err429("429"))
    out = post_symbol(c, book, sym)
    assert out["status"] == "ok" and out["partial"] is True and "parcial" in out["message"]
    assert [x["number"] for x in out["chapters"]] == [1] and len(fake.calls) == 1 + atlas_gemini.RETRIES + 1


# ── whole chapters, one request each ────────────────────────────────────────


def test_the_whole_chapter_is_sent_with_one_request_per_chapter(c, gem):
    book, sym = symbol_book(c)
    fake = gem(per_chapter(good_symbol))
    out = post_symbol(c, book, sym)
    assert out["status"] == "ok" and len(fake.calls) == 2 and out["calls"] == 2             # chapters 1 and 3: Dos has no Aedo
    sent = [json.loads(call["contents"])["capitulo"] for call in fake.calls]
    assert [s["numero"] for s in sent] == [1, 3]
    assert sent[0]["texto"] == CH1 and sent[1]["texto"] == CH3                                # the text, whole, not a 160-char snippet
    assert Q1B in sent[0]["texto"] and "citas" not in json.loads(fake.calls[0]["contents"])  # nothing capped or pre-chosen


def test_a_long_chapter_is_not_truncated_and_far_quotes_are_found(c, gem):
    long_text = CH1 + "\n" + ("Pasaron los días sin que nada cambiara en el pueblo. " * 400) + "\nAl final Aedo miró el mar y calló."
    book = book_of(c, "Largo", [("Uno", long_text)])
    sym = ent(c, book, "Aedo", "simbolo")
    far = "Al final Aedo miró el mar y calló."
    fake = gem({"evidencia_suficiente": True, "funcion_simbolica": "Cierra el capítulo.", "evolucion": [], "conexiones": [], "citas": [far]})
    out = post_symbol(c, book, sym)
    assert json.loads(fake.calls[0]["contents"])["capitulo"]["texto"] == long_text and len(long_text) > 20_000
    assert out["status"] == "ok" and out["result"]["citas"][0]["quote"] == far


def test_a_quote_comes_back_as_the_exact_fragment_of_the_chapter(c, gem):
    book, sym = symbol_book(c)
    answer = good_symbol(1)
    answer["citas"] = ["«aedo  SOÑÓ con el mar»"]                    # case, spacing and guillemets differ
    gem(lambda req: answer if req["capitulo"]["numero"] == 1 else {**answer, "evidencia_suficiente": False})
    out = post_symbol(c, book, sym)
    assert out["result"]["citas"][0]["quote"] == "Aedo soñó con el mar"


# ── analizar_simbolo ────────────────────────────────────────────────────────


def test_the_symbol_draft_is_unconfirmed_literal_and_saves_nothing(c, gem):
    book, sym = symbol_book(c)
    fake = gem(per_chapter(good_symbol))
    before = snapshot(c, book, sym)
    out = post_symbol(c, book, sym)
    assert out["status"] == "ok" and out["origin"] == "generated_unconfirmed" and out["method"] == "modelo" and out["discarded"] == 0
    r = out["result"]
    assert r["funcionSimbolica"] and [t["quote"] for t in r["evolucion"]] == [Q1, Q3] and r["conexiones"][0]["ficha"] == "Lena"
    assert r["evolucion"][0]["tramo"].startswith("Capítulo 1") and r["citas"][0]["chapter"].startswith("Capítulo 1")
    assert snapshot(c, book, sym) == before                           # sovereignty: notes, attrs, lock, fields, version
    cfg = fake.calls[0]["config"]
    assert fake.calls[0]["model"] == "gemini-3.5-flash-lite" and cfg.temperature <= 0.2
    assert cfg.response_mime_type == "application/json" and cfg.response_schema is atlas_gemini.AnalisisSimbolo
    assert "prosa" in cfg.system_instruction and "Mis notas: el que sueña." in fake.calls[0]["contents"]


def test_the_model_comes_from_the_environment(c, gem, monkeypatch):
    book, sym = symbol_book(c)
    fake = gem(per_chapter(good_symbol))
    monkeypatch.setenv("GEMINI_MODEL", "gemini-2.5-flash")
    assert post_symbol(c, book, sym)["model"] == "gemini-2.5-flash" and fake.calls[0]["model"] == "gemini-2.5-flash"


def test_quotes_that_are_not_literal_are_dropped_and_counted(c, gem):
    book, sym = symbol_book(c)

    def answer(n):
        a = good_symbol(n)
        if n == 1:
            a["conexiones"][0]["cita"] = "Una frase que el modelo se ha inventado por completo."
            a["citas"].append("Otra cita inventada que no está en el libro.")
        return a

    gem(per_chapter(answer))
    out = post_symbol(c, book, sym)
    assert out["status"] == "ok" and out["discarded"] == 2
    assert [x["quote"] for x in out["result"]["citas"]] == [Q1, Q3] and len(out["result"]["conexiones"]) == 1


def test_a_quote_from_another_chapter_does_not_count_for_this_one(c, gem):
    book, sym = symbol_book(c)
    gem(per_chapter(lambda n: good_symbol(3 if n == 1 else n)))       # chapter 1's answer quotes chapter 3
    out = post_symbol(c, book, sym)
    assert out["discarded"] == 3 and [x["quote"] for x in out["result"]["citas"]] == [Q3]


def test_no_literal_quote_left_means_no_result(c, gem):
    book, sym = symbol_book(c)
    answer = {**good_symbol(1), "evolucion": [], "conexiones": [], "citas": ["Nada de esto está en el texto del autor."]}
    gem(answer)
    assert post_symbol(c, book, sym)["status"] == "sin_evidencia"
    gem({**answer, "evidencia_suficiente": False})
    assert post_symbol(c, book, sym, force=True)["status"] == "sin_evidencia"


def test_a_locked_card_with_author_fields_is_never_touched(c, gem):
    book, sym = symbol_book(c)
    data(c.patch(ANA, f"{base(book)}/entities/{sym['id']}", json={"notes": "Mis notas editadas."}))
    data(c.post(ANA, f"{base(book)}/entities/{sym['id']}/lock"))
    before = snapshot(c, book, sym)
    assert before["locked"] is True and "notes" in before["authorFields"]
    gem(per_chapter(good_symbol))
    assert post_symbol(c, book, sym)["status"] == "ok"
    assert snapshot(c, book, sym) == before


def test_only_symbol_and_character_cards_and_only_this_books_cards(c, gem):
    book, sym = symbol_book(c)
    lugar = ent(c, book, "Puerto", "lugar")
    gem(per_chapter(good_symbol))
    assert c.post(ANA, f"{base(book)}/entities/{lugar['id']}/gemini").status_code == 400
    other, _ = symbol_book(c, "Otro libro")
    assert c.post(ANA, f"{base(other)}/entities/{sym['id']}/gemini").status_code == 404


def test_a_symbol_with_no_text_has_nothing_to_analyze(c, gem):
    book = book_of(c, "Vacío", [("Uno", "Nada de nada.")])
    sym = ent(c, book, "Faro", "simbolo")
    fake = gem({})
    assert post_symbol(c, book, sym)["status"] == "sin_evidencia" and fake.calls == []


def test_the_author_can_choose_the_chapters(c, gem, app):
    book, sym = symbol_book(c)
    ids = writing_ids(app, book)
    fake = gem(per_chapter(good_symbol))
    out = post_symbol(c, book, sym, chapters=[ids["Uno"]])
    assert [json.loads(x["contents"])["capitulo"]["numero"] for x in fake.calls] == [1] and out["chapters"][0]["number"] == 1
    assert c.post(ANA, f"{base(book)}/entities/{sym['id']}/gemini", json={"chapters": "todos"}).status_code == 400


# ── local SQLite cache ──────────────────────────────────────────────────────


def test_an_unchanged_chapter_is_answered_from_the_cache_without_calling_the_api(c, gem):
    from services import atlas_gemini_cache as cache

    book, sym = symbol_book(c)
    fake = gem(per_chapter(good_symbol))
    first = post_symbol(c, book, sym)
    assert first["calls"] == 2 and first["fromCache"] is False and cache.count() == 2
    second = post_symbol(c, book, sym)
    assert len(fake.calls) == 2 and second["calls"] == 0 and second["fromCache"] is True and second["cachedChapters"] == 2
    assert second["result"] == first["result"] and all(x["cached"] for x in second["chapters"])


def test_editing_a_chapter_invalidates_only_that_chapter(c, gem, app):
    book, sym = symbol_book(c)
    fake = gem(per_chapter(good_symbol))
    post_symbol(c, book, sym)
    wid = writing_ids(app, book)["Tres"]
    assert c.patch(ANA, f"/api/studio/writings/{wid}", json={"content": CH3 + "\nUna línea nueva."}).status_code == 200
    out = post_symbol(c, book, sym)
    assert len(fake.calls) == 3 and out["calls"] == 1 and out["cachedChapters"] == 1              # chapter 3 only
    assert "Una línea nueva." in json.loads(fake.calls[2]["contents"])["capitulo"]["texto"]


def test_a_change_in_the_context_or_the_model_is_a_new_key(c, gem, monkeypatch):
    book, sym = symbol_book(c)
    fake = gem(per_chapter(good_symbol))
    post_symbol(c, book, sym)
    data(c.patch(ANA, f"{base(book)}/entities/{sym['id']}", json={"notes": "Otras notas del autor."}))   # context hash changes
    assert post_symbol(c, book, sym)["calls"] == 2 and len(fake.calls) == 4
    monkeypatch.setenv("GEMINI_MODEL", "gemini-2.5-flash")                                          # model changes
    assert post_symbol(c, book, sym)["calls"] == 2 and len(fake.calls) == 6
    assert post_symbol(c, book, sym)["calls"] == 0                                                   # and now it is cached too


def test_reanalizar_forces_a_new_reading_and_refreshes_the_cache(c, gem):
    book, sym = symbol_book(c)
    fake = gem(per_chapter(good_symbol))
    post_symbol(c, book, sym)
    out = post_symbol(c, book, sym, force=True)
    assert out["calls"] == 2 and out["fromCache"] is False and len(fake.calls) == 4
    assert post_symbol(c, book, sym)["calls"] == 0


def test_the_cache_is_a_local_file_keyed_by_chapter_type_model_text_and_context(tmp_path, monkeypatch):
    import sqlite3
    from services import atlas_gemini_cache as cache

    f = tmp_path / "own.db"
    monkeypatch.setenv("ATLAS_GEMINI_CACHE", str(f))
    t, ctx = cache.sha("texto"), cache.sha({"a": 1})
    assert t == __import__("hashlib").sha256("texto".encode()).hexdigest() and cache.sha({"b": 2, "a": 1}) == cache.sha({"a": 1, "b": 2})
    cache.put(7, "personaje", "3", "m1", t, ctx, {"x": 1})
    assert cache.get(7, "personaje", "3", "m1", t, ctx) == {"x": 1}
    for other in ((8, "personaje", "3", "m1", t, ctx), (7, "simbolo", "3", "m1", t, ctx), (7, "personaje", "4", "m1", t, ctx),
                  (7, "personaje", "3", "m2", t, ctx), (7, "personaje", "3", "m1", cache.sha("otro"), ctx),
                  (7, "personaje", "3", "m1", t, cache.sha("otro"))):
        assert cache.get(*other) is None
    cols = [r[1] for r in sqlite3.connect(f).execute("PRAGMA table_info(gemini_cache)")]
    assert cols == ["writing_id", "kind", "subject", "model", "text_sha", "context_sha", "payload", "created_at"]


def test_the_cache_file_is_gitignored():
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    import subprocess

    out = subprocess.run(["git", "check-ignore", "backend/data/atlas_gemini_cache.db"], cwd=root, capture_output=True, text=True)
    assert out.returncode == 0


# ── pacing ──────────────────────────────────────────────────────────────────


def test_calls_are_spaced_by_a_minimum_interval(c, gem, monkeypatch):
    clock = [100.0]
    monkeypatch.setattr(atlas_gemini, "_monotonic", lambda: clock[0])
    monkeypatch.setattr(atlas_gemini, "_PACE", {"last": None})
    monkeypatch.setenv("GEMINI_MIN_INTERVAL", "5")
    fake = gem(per_chapter(good_symbol))
    book, sym = symbol_book(c)
    post_symbol(c, book, sym)
    assert len(fake.calls) == 2 and fake.sleeps == [5.0]              # the first call goes at once; the second waits 5 s
    clock[0] += 3
    post_symbol(c, book, sym, force=True)                             # 3 s later: waits the remaining 2 s, then (frozen clock) 5 s
    assert fake.sleeps == [5.0, 2.0, 5.0]


def test_a_429_then_a_success_is_also_paced(c, gem, monkeypatch):
    monkeypatch.setattr(atlas_gemini, "_PACE", {"last": None})
    monkeypatch.setenv("GEMINI_MIN_INTERVAL", "4")
    clock = [0.0]
    monkeypatch.setattr(atlas_gemini, "_monotonic", lambda: clock[0])
    fake = gem(Err429("429"), per_chapter(good_symbol))
    book, sym = symbol_book(c)
    post_symbol(c, book, sym)
    assert fake.sleeps == [2.0, 4.0, 4.0]                              # 429 backoff, then the pacing pause before every call


# ── analizar_resonancia ─────────────────────────────────────────────────────


def arc_url(book, sym, a=0, b=2):
    return f"{base(book)}/resonances/arc/gemini", {"entity": sym["id"], "from": a, "to": b}


def good_resonance():
    return {"evidencia_suficiente": True, "tipo_eco": "repeticion", "eje_de_tension": "Soñar frente a estar despierto.",
            "evidencia_literal": [Q1, Q3]}


def test_the_resonance_reading_sends_both_whole_chapters_and_saves_nothing(c, gem):
    book, sym = symbol_book(c)
    fake = gem(good_resonance())
    before = snapshot(c, book, sym)
    url, body = arc_url(book, sym)
    out = data(c.post(ANA, url, json=body))
    assert out["status"] == "ok" and out["origin"] == "generated_unconfirmed" and out["kind"] == "resonancia" and len(fake.calls) == 1
    r = out["result"]
    assert r["tipoEco"] == "repeticion" and r["ejeDeTension"] and [x["quote"] for x in r["evidenciaLiteral"]] == [Q1, Q3]
    sent = json.loads(fake.calls[0]["contents"])
    assert [t["texto"] for t in sent["tramos"]] == [CH1, CH3] and "criterio_determinista" in sent
    assert snapshot(c, book, sym) == before
    cfg = fake.calls[0]["config"]
    assert cfg.response_schema is atlas_gemini.AnalisisResonancia and cfg.temperature <= 0.2


def test_the_resonance_uses_the_same_cache_and_force(c, gem):
    book, sym = symbol_book(c)
    fake = gem(good_resonance())
    url, body = arc_url(book, sym)
    first = data(c.post(ANA, url, json=body))
    again = data(c.post(ANA, url, json=body))
    assert len(fake.calls) == 1 and again["fromCache"] is True and again["result"] == first["result"]
    forced = data(c.post(ANA, url, json={**body, "force": True}))
    assert len(fake.calls) == 2 and forced["fromCache"] is False


def test_the_echo_types_are_the_closed_list(c, gem):
    assert set(atlas_gemini.ECOS) == {"repeticion", "inversion", "escalada", "contraste", "ausencia_significativa"}
    book, sym = symbol_book(c)
    gem({**good_resonance(), "tipo_eco": "melancolia"})               # outside the list: the schema rejects it
    url, body = arc_url(book, sym)
    assert data(c.post(ANA, url, json=body))["status"] == "respuesta"


def test_resonance_without_key_and_with_a_429_falls_back(c, gem, monkeypatch):
    book, sym = symbol_book(c)
    url, body = arc_url(book, sym)
    monkeypatch.setenv("GEMINI_API_KEY", "")
    assert data(c.post(ANA, url, json=body))["status"] == "sin_clave"
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_KEY)
    gem(Err429("429"))
    assert data(c.post(ANA, url, json=body))["status"] == "limite"
    assert data(c.get(ANA, f"{base(book)}/resonances/arc?entity={sym['id']}&from=0&to=2"))["logic"]   # the local arc is intact


def test_resonance_rejects_a_bad_arc_and_invented_quotes(c, gem):
    book, sym = symbol_book(c)
    url, _ = arc_url(book, sym)
    assert c.post(ANA, url, json={"entity": sym["id"]}).status_code == 400
    assert c.post(ANA, url, json={"entity": sym["id"], "from": 0, "to": 9}).status_code == 404
    gem({**good_resonance(), "evidencia_literal": ["Nada de esto está escrito en el libro del autor."]})
    assert data(c.post(ANA, url, json={"entity": sym["id"], "from": 0, "to": 2}))["status"] == "sin_evidencia"


def test_the_real_client_is_never_built_in_tests(c):
    with pytest.raises(AssertionError):
        atlas_gemini._client("anything")


# ── analizar_personaje ──────────────────────────────────────────────────────


def character_book(c, name="Personajes"):
    book = book_of(c, name, ARC)
    aedo = ent(c, book, "Aedo", "personaje", notes="Mis notas: el que sueña.")
    lena = ent(c, book, "Lena", "personaje")
    return book, aedo, lena


def good_character(n):
    q = QUOTE_OF[n]
    return {"evidencia_suficiente": True,
            "alias_detectados": [{"forma": "despierta", "cita": q1b} for q1b in ([Q1B] if n == 1 else [])],
            "sintesis_de_rol": "Aparece soñando y acompañado.", "citas_del_rol": [q],
            "rasgos_y_estados": [{"rasgo": "Sueña.", "cita": q}],
            "relaciones_sugeridas": [{"ficha": "Lena", "tipo": "coaparece", "motivo": "Comparten escena.", "cita": q}],
            "evolucion_por_capitulo": [{"tramo": "x", "cambio": "Aparece soñando.", "cita": q}]}


def post_char(c, book, who, **body):
    body.setdefault("scope", "capitulo")   # the older tests read whole chapters; the default (anchored quotes) has its own tests below
    return data(c.post(ANA, f"{base(book)}/entities/{who['id']}/gemini", json=body))


def anchor(c, book, who, writing_id, text, fragment):
    """The author anchors `fragment` of a chapter to a card."""
    start = text.index(fragment)
    return data(c.post(ANA, f"{base(book)}/entities/{who['id']}/evidence", json={"writingId": writing_id, "start": start, "end": start + len(fragment)}), 201)


def test_the_character_draft_is_structured_literal_traceable_and_saves_nothing(c, gem):
    book, aedo, lena = character_book(c)

    def answer(n):
        a = good_character(n)
        if n == 1:
            a["alias_detectados"].append({"forma": "el que sueña", "cita": Q1 + " el que sueña"})   # not a literal copy → dropped
        return a

    fake = gem(per_chapter(answer))
    before = snapshot(c, book, aedo)
    out = post_char(c, book, aedo)
    assert out["status"] == "ok" and out["discarded"] == 1 and out["kind"] == "personaje" and out["origin"] == "generated_unconfirmed" and out["method"] == "modelo"
    assert len(fake.calls) == 2 and out["calls"] == 2
    r = out["result"]
    assert r["sintesisDeRol"].startswith("Cap. 1:") and [x["quote"] for x in r["citasDelRol"]] == [Q1, Q3]
    assert [x["form"] for x in r["alias"]] == ["despierta"] and r["alias"][0]["quote"] == Q1B
    assert [t["quote"] for t in r["rasgos"]] == [Q1, Q3] and r["rasgos"][0]["chapter"].startswith("Capítulo 1")
    assert [t["tramo"][:10] for t in r["evolucion"]] == ["Capítulo 1", "Capítulo 3"]
    assert r["relaciones"][0]["ficha"] == "Lena" and r["relaciones"][0]["fichaId"] == lena["id"] and r["relaciones"][0]["tipo"] == "coaparece"
    assert snapshot(c, book, aedo) == before                          # sovereignty: notes, attrs, lock, fields, version
    cfg = fake.calls[0]["config"]
    assert cfg.response_schema is atlas_gemini.AnalisisPersonaje and cfg.temperature <= 0.2
    assert "Mis notas: el que sueña." in fake.calls[0]["contents"] and "prosa" in cfg.system_instruction
    assert json.loads(fake.calls[0]["contents"])["capitulo"]["texto"] == CH1


def test_the_personaje_schema_has_the_required_strict_fields_and_closed_relation_types():
    from services.atlas import vocab
    from typing import get_args

    fields = set(atlas_gemini.AnalisisPersonaje.model_fields)
    assert fields == {"evidencia_suficiente", "alias_detectados", "sintesis_de_rol", "citas_del_rol", "rasgos_y_estados",
                      "relaciones_sugeridas", "evolucion_por_capitulo"}
    assert set(atlas_gemini.RelacionSugerida.model_fields) == {"ficha", "tipo", "motivo", "cita"}
    assert set(atlas_gemini.FormaAlias.model_fields) == {"forma", "cita"} and set(atlas_gemini.Rasgo.model_fields) == {"rasgo", "cita"}
    assert set(get_args(atlas_gemini.RelacionSugerida.model_fields["tipo"].annotation)) == set(vocab.values("relation_type"))
    with pytest.raises(Exception):
        atlas_gemini.AnalisisPersonaje.model_validate({"evidencia_suficiente": True})
    with pytest.raises(Exception):                                     # a relation type outside the closed list
        atlas_gemini.RelacionSugerida.model_validate({"ficha": "a", "tipo": "amistad", "motivo": "m", "cita": "c"})


def test_non_literal_items_and_unknown_cards_are_dropped_and_counted(c, gem):
    book, aedo, _lena = character_book(c)

    def answer(n):
        a = good_character(n)
        if n == 1:
            a["rasgos_y_estados"].append({"rasgo": "Inventado.", "cita": "Una frase que el modelo se ha inventado por completo."})
            a["relaciones_sugeridas"].append({"ficha": "Nadie", "tipo": "afecto", "motivo": "No existe.", "cita": Q1})
            a["evolucion_por_capitulo"].append({"tramo": "Capítulo 9", "cambio": "Nada.", "cita": "Otra cita inventada que no está en el libro."})
        return a

    gem(per_chapter(answer))
    out = post_char(c, book, aedo)
    assert out["status"] == "ok" and out["discarded"] == 3
    assert len(out["result"]["rasgos"]) == 2 and len(out["result"]["relaciones"]) == 2 and len(out["result"]["evolucion"]) == 2


def test_a_role_without_a_literal_quote_is_not_offered(c, gem):
    book, aedo, _lena = character_book(c)
    gem(per_chapter(lambda n: {**good_character(n), "citas_del_rol": ["Nada de esto está escrito en el libro del autor."]}))
    out = post_char(c, book, aedo)
    assert out["status"] == "ok" and out["result"]["sintesisDeRol"] == "" and out["discarded"] == 2


def test_no_literal_quote_left_or_not_enough_evidence_means_no_result(c, gem):
    book, aedo, _lena = character_book(c)
    answer = {"evidencia_suficiente": True, "alias_detectados": [], "sintesis_de_rol": "x", "citas_del_rol": ["Inventada y larga, no está."],
              "rasgos_y_estados": [], "relaciones_sugeridas": [], "evolucion_por_capitulo": []}
    gem(answer)
    assert post_char(c, book, aedo)["status"] == "sin_evidencia"
    gem(per_chapter(lambda n: {**good_character(n), "evidencia_suficiente": False}))
    assert post_char(c, book, aedo, force=True)["status"] == "sin_evidencia"


def test_character_without_key_off_429_and_errors_fall_back(c, gem, monkeypatch):
    book, aedo, _lena = character_book(c)
    monkeypatch.setenv("GEMINI_API_KEY", "")
    assert post_char(c, book, aedo)["status"] == "sin_clave"
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_KEY)
    monkeypatch.setenv("ATLAS_GEMINI", "0")
    res = c.post(ANA, f"{base(book)}/entities/{aedo['id']}/gemini", json={})  # switched off: a controlled 503, never the client
    assert res.status_code == 503 and res.get_json()["code"] == "analysis_disabled"
    monkeypatch.delenv("ATLAS_GEMINI")
    fake = gem(Err429("429 RESOURCE_EXHAUSTED"))
    out = post_char(c, book, aedo)
    assert out["status"] == "limite" and out["result"] is None and len(fake.calls) == atlas_gemini.RETRIES + 1 and fake.sleeps == [2.0, 4.0, 8.0]
    gem("esto no es JSON")
    assert post_char(c, book, aedo)["status"] == "respuesta"


def test_a_locked_character_with_author_fields_is_never_touched(c, gem):
    book, aedo, _lena = character_book(c)
    data(c.patch(ANA, f"{base(book)}/entities/{aedo['id']}", json={"notes": "Mis notas editadas.", "attrs": {"rol": "testigo"}}))
    data(c.post(ANA, f"{base(book)}/entities/{aedo['id']}/lock"))
    before = snapshot(c, book, aedo)
    assert before["locked"] is True and {"notes", "attrs"} <= set(before["authorFields"])
    aliases_before = data(c.get(ANA, f"{base(book)}/entities/{aedo['id']}"))["aliases"]
    gem(per_chapter(good_character))
    assert post_char(c, book, aedo)["status"] == "ok"
    post_char(c, book, aedo, force=True)
    assert snapshot(c, book, aedo) == before
    assert data(c.get(ANA, f"{base(book)}/entities/{aedo['id']}"))["aliases"] == aliases_before
    rels = data(c.get(ANA, f"{base(book)}/relations"))["relations"]
    assert rels == [] or all(r["origin"] != "generated_unconfirmed" for r in rels)   # the analysis created no relation either


def test_an_alias_already_known_is_not_proposed_and_a_symbol_still_works(c, gem):
    book, aedo, _lena = character_book(c)
    c.post(ANA, f"{base(book)}/entities/{aedo['id']}/aliases", json={"form": "despierta"})
    gem(per_chapter(good_character))
    out = post_char(c, book, aedo)
    assert out["status"] == "ok" and out["result"]["alias"] == [] and out["discarded"] == 1
    other, sym = symbol_book(c, "Otro")
    gem(per_chapter(good_symbol))
    assert post_symbol(c, other, sym)["kind"] == "simbolo"


def test_the_character_reading_is_cached_per_chapter_and_reanalyze_forces_it(c, gem):
    book, aedo, _lena = character_book(c)
    fake = gem(per_chapter(good_character))
    post_char(c, book, aedo)
    assert post_char(c, book, aedo)["fromCache"] is True and len(fake.calls) == 2
    assert post_char(c, book, aedo, force=True)["calls"] == 2 and len(fake.calls) == 4


# ── personaje: por defecto solo las citas ancladas por el autor ─────────────


def test_default_scope_sends_only_the_anchored_quotes_in_one_request(c, gem, app):
    book, aedo, _lena = character_book(c)
    ids = writing_ids(app, book)
    anchor(c, book, aedo, ids["Uno"], CH1, Q1)
    anchor(c, book, aedo, ids["Tres"], CH3, Q3)
    fake = gem(lambda req: {**good_character(1), "alias_detectados": [], "citas_del_rol": [Q1, Q3],
                            "rasgos_y_estados": [{"rasgo": "Sueña.", "cita": Q1}], "relaciones_sugeridas": [],
                            "evolucion_por_capitulo": [{"tramo": "x", "cambio": "Vuelve.", "cita": Q3}]})
    before = snapshot(c, book, aedo)
    out = data(c.post(ANA, f"{base(book)}/entities/{aedo['id']}/gemini", json={}))
    assert out["status"] == "ok" and out["scope"] == "citas" and out["quotesSent"] == 2 and out["quotesTotal"] == 2
    assert len(fake.calls) == 1 and out["calls"] == 1
    sent = fake.calls[0]["contents"]
    assert Q1 in sent and Q3 in sent and CH1 not in sent and CH3 not in sent       # the quotes, never the chapters
    assert [x["quote"] for x in out["result"]["citasDelRol"]] == [Q1, Q3]
    assert out["result"]["evolucion"][0]["tramo"].startswith("Capítulo 3")
    assert snapshot(c, book, aedo) == before                                        # sovereignty
    again = data(c.post(ANA, f"{base(book)}/entities/{aedo['id']}/gemini", json={}))
    assert again["fromCache"] is True and len(fake.calls) == 1                       # cache
    assert data(c.post(ANA, f"{base(book)}/entities/{aedo['id']}/gemini", json={"force": True}))["calls"] == 1


def test_no_anchored_quotes_is_its_own_status_and_nothing_is_sent(c, gem):
    book, aedo, _lena = character_book(c)
    fake = gem(per_chapter(good_character))
    out = data(c.post(ANA, f"{base(book)}/entities/{aedo['id']}/gemini", json={}))
    assert out["status"] == "sin_citas" and out["quotesSent"] == 0 and fake.calls == []
    assert "ancladas" in out["message"]


def test_expanding_to_the_whole_chapter_is_explicit(c, gem):
    book, aedo, _lena = character_book(c)
    fake = gem(per_chapter(good_character))
    out = data(c.post(ANA, f"{base(book)}/entities/{aedo['id']}/gemini", json={"scope": "capitulo"}))
    assert out["status"] == "ok" and out["scope"] == "capitulo" and len(fake.calls) == 2
    assert c.post(ANA, f"{base(book)}/entities/{aedo['id']}/gemini", json={"scope": "libro"}).status_code == 400


def test_quote_selection_fits_the_budget_and_spreads_over_chapters():
    qs = [{"index": i // 5, "start": i, "quote": "q" * 100 + str(i)} for i in range(20)]      # 4 chapters x 5 quotes
    chosen, total = atlas_gemini.select_quotes(qs, budget=100_000, limit=40)
    assert len(chosen) == 20 and total == 20                                                  # everything fits → everything goes
    chosen, total = atlas_gemini.select_quotes(qs, budget=850, limit=40)                      # fits 8 of 20
    assert total == 20 and len(chosen) == 8 and sum(len(q["quote"]) for q in chosen) <= 850
    assert {q["index"] for q in chosen} == {0, 1, 2, 3} and [q["index"] for q in chosen] == sorted(q["index"] for q in chosen)
    chosen, _ = atlas_gemini.select_quotes(qs, budget=100_000, limit=4)
    assert sorted(q["index"] for q in chosen) == [0, 1, 2, 3]


def test_failures_have_their_own_specific_status(c, gem):
    class Err404(Exception):
        code = 404

    class Err403(Exception):
        code = 403

    book, aedo, _lena = character_book(c)
    gem(Err404("404 NOT_FOUND. model no longer available"))
    assert post_char(c, book, aedo)["status"] == "modelo"
    gem(Err403("403 PERMISSION_DENIED"))
    assert post_char(c, book, aedo)["status"] == "clave"
    gem(ConnectionError("boom"))
    assert post_char(c, book, aedo)["status"] == "red"
    gem(RuntimeError("otra cosa"))
    out = post_char(c, book, aedo)
    assert out["status"] == "error" and out["available"] is True and FAKE_KEY not in json.dumps(out)


def test_the_default_model_is_a_current_one():
    assert atlas_gemini.DEFAULT_MODEL == "gemini-3.5-flash-lite"
