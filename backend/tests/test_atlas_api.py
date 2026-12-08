"""Atlas narrativo · Fase 2: the API of a book's Atlas (cards, aliases, relations, order, history, ownership)."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

from services import atlas_store  # noqa: E402
from tests.test_libros import new_book  # noqa: E402
from tests.test_social import ANA, BEA, app, c, data  # noqa: E402,F401

VOCAB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "services", "atlas", "vocab.json")


def base(book):
    return f"/api/atlas/books/{book}"


def err(res, status):
    assert res.status_code == status, (res.status_code, res.get_json())
    body = res.get_json()
    assert body["ok"] is False and body["error"]
    return body


def ent(c, book, name, kind="personaje", tok=ANA, **extra):
    return data(c.post(tok, base(book) + "/entities", json={"name": name, "kind": kind, **extra}), 201)


def generated(app, book, what="entity", **fields):
    """A row as the engine would leave it (the API only creates author rows)."""
    from atlas_models import AtlasEntity, AtlasOrder, AtlasRelation
    from models import StudioCategory, db

    with app.app_context():
        owner = db.session.get(StudioCategory, book).user_id
        model = {"entity": AtlasEntity, "relation": AtlasRelation, "order": AtlasOrder}[what]
        defaults = {"entity": dict(kind="personaje", name="Generada", stage="activa"),
                    "relation": dict(type="afecto", directed=False, sign=1, weight=1),
                    "order": dict(rel="antes")}[what]
        row = model(user_id=owner, book_id=book, origin="generated_unconfirmed", method="heuristica", locked=False,
                    author_fields=[], sync_state="ok", **{**defaults, **fields})
        db.session.add(row)
        db.session.commit()
        return row.id


@pytest.fixture()
def book(c):
    return new_book(c, "Novela del Atlas")["id"]


# ── vocabulary and summary ──────────────────────────────────────────────────


def test_vocab_endpoint_is_vocab_json(c):
    served = data(c.get(ANA, "/api/atlas/vocab"))
    raw = json.load(open(VOCAB, encoding="utf-8"))
    assert served["labels"] == raw["labels"]
    for field, values in raw.items():
        if field != "labels":
            assert served[field] == values, field


def test_summary_counts(c, book):
    ent(c, book, "Ana")
    ent(c, book, "Lima", "lugar")
    data(c.post(ANA, base(book) + "/inbox", json={"text": "la mujer del puerto"}), 201)
    s = data(c.get(ANA, base(book)))
    assert s["entities"] == 3 and s["byKind"] == {"personaje": 1, "lugar": 1, "sin_asignar": 1}
    assert s["byOrigin"] == {"author_written": 3} and s["inbox"] == 1 and s["findings"] == 0 and s["relations"] == 0


# ── entities ────────────────────────────────────────────────────────────────


def test_entity_crud_and_list_filters(c, book):
    ana = ent(c, book, "Ana", notes="Llega en 1931.", attrs={"edad": 20})
    assert ana["origin"] == "author_written" and ana["originLabel"] == "Escrito por ti"
    assert ana["locked"] is False and ana["authorFields"] == [] and ana["syncState"] == "ok" and ana["syncLabel"] == ""
    ent(c, book, "Lima", "lugar")
    names = lambda q: [e["name"] for e in data(c.get(ANA, base(book) + "/entities" + q))["entities"]]  # noqa: E731
    assert names("") == ["Ana", "Lima"]
    assert names("?kind=lugar") == ["Lima"]
    assert names("?q=ANA") == ["Ana"]
    assert names("?origin=author_written") == ["Ana", "Lima"]
    err(c.get(ANA, base(book) + "/entities?kind=nave"), 400)
    got = data(c.get(ANA, f"{base(book)}/entities/{ana['id']}"))
    assert got["notes"] == "Llega en 1931." and got["attrs"] == {"edad": 20}
    edited = data(c.patch(ANA, f"{base(book)}/entities/{ana['id']}", json={"notes": "Llega en 1932."}))
    assert edited["notes"] == "Llega en 1932." and edited["origin"] == "author_written"  # stays the author's
    assert edited["locked"] is True and edited["authorFields"] == ["notes"] and edited["version"] == 2
    data(c.delete(ANA, f"{base(book)}/entities/{ana['id']}"))
    err(c.get(ANA, f"{base(book)}/entities/{ana['id']}"), 404)


def test_entity_validation(c, book):
    err(c.post(ANA, base(book) + "/entities", json={"name": "  "}), 400)
    err(c.post(ANA, base(book) + "/entities", json={"name": "x" * 201}), 400)
    err(c.post(ANA, base(book) + "/entities", json={"name": "A", "kind": "nave"}), 400)
    err(c.post(ANA, base(book) + "/entities", json={"name": "A", "notes": "x" * 20001}), 400)
    err(c.post(ANA, base(book) + "/entities", json={"name": "A", "attrs": {"x": "y" * 9000}}), 400)
    err(c.post(ANA, base(book) + "/entities", json={"name": "A", "attrs": [1]}), 400)
    err(c.post(ANA, base(book) + "/entities", data="[1]", content_type="application/json"), 400)


def test_inbox_card_is_moved_to_a_character_and_a_seed_activates(c, book):
    note = data(c.post(ANA, base(book) + "/inbox", json={"text": "el hermano que nunca aparece", "notes": "¿capítulo 3?"}), 201)
    assert note["kind"] == "sin_asignar" and note["stage"] == "buzon"
    moved = data(c.post(ANA, f"{base(book)}/entities/{note['id']}/move", json={"kind": "personaje"}))
    assert moved["kind"] == "personaje" and moved["stage"] == "activa"
    seed = ent(c, book, "La herencia", "tema", stage="semilla")
    assert seed["stage"] == "semilla"
    active = data(c.patch(ANA, f"{base(book)}/entities/{seed['id']}", json={"stage": "activa"}))
    assert active["stage"] == "activa"
    other = data(c.post(ANA, base(book) + "/inbox", json={"text": "una idea"}), 201)
    assert data(c.post(ANA, f"{base(book)}/entities/{other['id']}/move", json={"kind": "idea", "stage": "semilla"}))["stage"] == "semilla"


def test_accept_dismiss_and_recreate_by_hand(app, c, book):
    gid = generated(app, book, name="Tomás")
    got = data(c.get(ANA, f"{base(book)}/entities/{gid}"))
    assert got["origin"] == "generated_unconfirmed" and got["originLabel"] == "Generado · sin confirmar" and got["methodLabel"] == "heurística"
    acc = data(c.post(ANA, f"{base(book)}/entities/{gid}/accept"))
    assert acc["origin"] == "generated_confirmed" and acc["originLabel"] == "Confirmado por ti"
    err(c.post(ANA, f"{base(book)}/entities/{gid}/accept"), 409)
    err(c.post(ANA, f"{base(book)}/entities/{gid}/dismiss"), 409)  # confirmed: only «borrar»

    gid2 = generated(app, book, name="Teresa")
    data(c.post(ANA, f"{base(book)}/entities/{gid2}/dismiss"))
    err(c.get(ANA, f"{base(book)}/entities/{gid2}"), 404)
    from atlas_models import AtlasDismissal

    with app.app_context():
        rows = AtlasDismissal.query.filter_by(book_id=book).all()
        assert len(rows) == 1 and rows[0].kind == "entity"
        assert rows[0].fingerprint == atlas_store.hashlib.sha256("entity|personaje|teresa".encode()).hexdigest()
    again = ent(c, book, "Teresa")  # the author may write it again by hand
    assert again["origin"] == "author_written"


def test_lock_and_unlock(c, book):
    ana = ent(c, book, "Ana")
    assert data(c.post(ANA, f"{base(book)}/entities/{ana['id']}/lock"))["locked"] is True
    data(c.patch(ANA, f"{base(book)}/entities/{ana['id']}", json={"name": "Ana María"}))
    out = data(c.post(ANA, f"{base(book)}/entities/{ana['id']}/unlock"))
    assert out["locked"] is False and out["authorFields"] == ["name"]  # letting go keeps what is the author's


# ── aliases ─────────────────────────────────────────────────────────────────


def test_alias_is_folded_and_a_clash_is_409_without_merging(c, book):
    ana = ent(c, book, "Ana María")
    out = data(c.post(ANA, f"{base(book)}/entities/{ana['id']}/aliases", json={"form": "  La   NIÑA Ánima "}), 201)
    assert [(a["form"], a["folded"]) for a in out["aliases"]] == [("La   NIÑA Ánima", "la niña anima")]
    err(c.post(ANA, f"{base(book)}/entities/{ana['id']}/aliases", json={"form": "ana maría"}), 409)  # its own name
    beto = ent(c, book, "Beto")
    clash = err(c.post(ANA, f"{base(book)}/entities/{beto['id']}/aliases", json={"form": "la niña ánima"}), 409)
    assert clash["conflict"]["id"] == ana["id"]
    clash = err(c.post(ANA, f"{base(book)}/entities/{beto['id']}/aliases", json={"form": "ANA MARIA"}), 409)
    assert clash["conflict"]["id"] == ana["id"]
    assert len(data(c.get(ANA, base(book) + "/entities?kind=personaje"))["entities"]) == 2  # nothing merged on its own
    lugar = ent(c, book, "Anita", "lugar")
    data(c.post(ANA, f"{base(book)}/entities/{lugar['id']}/aliases", json={"form": "la niña ánima"}), 201)  # other kind: fine
    alias_id = out["aliases"][0]["id"]
    assert data(c.delete(ANA, f"{base(book)}/aliases/{alias_id}"))["aliases"] == []


def test_merge_moves_everything_and_undo_brings_it_back(app, c, book):
    ana = ent(c, book, "Ana")
    anita = ent(c, book, "Anita")
    data(c.post(ANA, f"{base(book)}/entities/{anita['id']}/aliases", json={"form": "la niña"}), 201)
    lima = ent(c, book, "Lima", "lugar")
    r1 = data(c.post(ANA, base(book) + "/relations", json={"sourceId": ana["id"], "targetId": lima["id"], "type": "ocurre_en"}), 201)
    r2 = data(c.post(ANA, base(book) + "/relations", json={"sourceId": anita["id"], "targetId": lima["id"], "type": "ocurre_en"}), 201)
    r3 = data(c.post(ANA, base(book) + "/relations", json={"sourceId": anita["id"], "targetId": lima["id"], "type": "afecto"}), 201)
    r4 = data(c.post(ANA, base(book) + "/relations", json={"sourceId": anita["id"], "targetId": ana["id"], "type": "parentesco"}), 201)
    kept = data(c.post(ANA, base(book) + "/entities/merge", json={"keep_id": ana["id"], "merge_ids": [anita["id"]]}))
    assert sorted(a["folded"] for a in kept["aliases"]) == ["anita", "la niña"]
    err(c.get(ANA, f"{base(book)}/entities/{anita['id']}"), 404)
    rels = {r["id"]: r for r in data(c.get(ANA, base(book) + "/relations"))["relations"]}
    assert set(rels) == {r1["id"], r3["id"]}               # r2 duplicated r1, r4 became a loop
    assert rels[r3["id"]]["sourceId"] == ana["id"]

    merge_change = data(c.get(ANA, base(book) + "/changes"))["changes"][0]
    assert merge_change["action"] == "merge"
    data(c.post(ANA, f"{base(book)}/changes/{merge_change['id']}/undo"))
    back = data(c.get(ANA, f"{base(book)}/entities/{anita['id']}"))
    assert [a["folded"] for a in back["aliases"]] == ["la niña"]
    assert data(c.get(ANA, f"{base(book)}/entities/{ana['id']}"))["aliases"] == []
    rels = {r["id"]: r for r in data(c.get(ANA, base(book) + "/relations"))["relations"]}
    assert set(rels) == {r1["id"], r2["id"], r3["id"], r4["id"]}
    assert rels[r3["id"]]["sourceId"] == anita["id"] and rels[r4["id"]]["targetId"] == ana["id"]
    err(c.post(ANA, base(book) + "/entities/merge", json={"keep_id": ana["id"], "merge_ids": [ana["id"]]}), 400)


def test_split_an_alias_and_undo(c, book):
    ana = ent(c, book, "Ana")
    alias = data(c.post(ANA, f"{base(book)}/entities/{ana['id']}/aliases", json={"form": "la Otra"}), 201)["aliases"][0]
    out = data(c.post(ANA, f"{base(book)}/aliases/{alias['id']}/split"), 201)
    assert out["created"]["name"] == "la Otra" and out["created"]["kind"] == "personaje" and out["source"]["aliases"] == []
    change = data(c.get(ANA, base(book) + "/changes"))["changes"][0]
    assert change["action"] == "split"
    data(c.post(ANA, f"{base(book)}/changes/{change['id']}/undo"))
    err(c.get(ANA, f"{base(book)}/entities/{out['created']['id']}"), 404)
    assert [a["form"] for a in data(c.get(ANA, f"{base(book)}/entities/{ana['id']}"))["aliases"]] == ["la Otra"]


# ── relations ───────────────────────────────────────────────────────────────


def test_relation_crud_and_validation(app, c, book):
    a, b = ent(c, book, "Ana"), ent(c, book, "Beto")
    r = data(c.post(ANA, base(book) + "/relations", json={"source_id": a["id"], "target_id": b["id"], "type": "afecto",
                                                          "sign": 1, "since": "1931-04", "until": "1935", "label": "novios"}), 201)
    assert r["origin"] == "author_written" and r["since"] == "1931-04"
    assert data(c.get(ANA, base(book) + f"/relations?entity={b['id']}"))["relations"][0]["id"] == r["id"]
    upd = data(c.patch(ANA, f"{base(book)}/relations/{r['id']}", json={"sign": -1}))
    assert upd["sign"] == -1 and upd["authorFields"] == ["sign"] and upd["locked"] is True
    post = lambda body: c.post(ANA, base(book) + "/relations", json=body)  # noqa: E731
    err(post({"sourceId": a["id"], "targetId": a["id"], "type": "afecto"}), 400)
    err(post({"sourceId": a["id"], "targetId": b["id"], "type": "amistad"}), 400)
    err(post({"sourceId": a["id"], "targetId": b["id"], "type": "conflicto", "sign": 2}), 400)
    err(post({"sourceId": a["id"], "targetId": b["id"], "type": "conflicto", "since": "1931-13"}), 400)
    err(post({"sourceId": a["id"], "targetId": b["id"], "type": "conflicto", "since": "1940", "until": "1931"}), 400)
    err(post({"sourceId": a["id"], "targetId": b["id"], "type": "afecto"}), 409)
    other_book = new_book(c, "Otro libro")["id"]
    far = ent(c, other_book, "Lejana")
    err(post({"sourceId": a["id"], "targetId": far["id"], "type": "conflicto"}), 404)  # another book's card
    gid = generated(app, book, "relation", source_id=b["id"], target_id=a["id"], type="conflicto")
    assert data(c.post(ANA, f"{base(book)}/relations/{gid}/accept"))["origin"] == "generated_confirmed"
    gid2 = generated(app, book, "relation", source_id=b["id"], target_id=a["id"], type="causa")
    data(c.post(ANA, f"{base(book)}/relations/{gid2}/dismiss"))
    data(c.delete(ANA, f"{base(book)}/relations/{r['id']}"))
    assert [x["id"] for x in data(c.get(ANA, base(book) + "/relations"))["relations"]] == [gid]


# ── order ───────────────────────────────────────────────────────────────────


def test_order_crud_and_validation(app, c, book):
    boda, viaje, ana = ent(c, book, "La boda", "hito"), ent(c, book, "El viaje", "hito"), ent(c, book, "Ana")
    o = data(c.post(ANA, base(book) + "/order", json={"aId": boda["id"], "bId": viaje["id"], "rel": "antes",
                                                      "minGap": 1, "maxGap": 30, "cycleGroup": "verano"}), 201)
    assert o["rel"] == "antes" and o["minGap"] == 1 and o["origin"] == "author_written"
    upd = data(c.patch(ANA, f"{base(book)}/order/{o['id']}", json={"note": "antes de que llueva"}))
    assert upd["note"] == "antes de que llueva" and upd["authorFields"] == ["note"]
    post = lambda body: c.post(ANA, base(book) + "/order", json=body)  # noqa: E731
    err(post({"aId": boda["id"], "bId": boda["id"], "rel": "antes"}), 400)
    err(post({"aId": boda["id"], "bId": ana["id"], "rel": "antes"}), 400)           # Ana is not a milestone
    err(post({"aId": boda["id"], "bId": viaje["id"], "rel": "despues"}), 400)
    err(post({"aId": boda["id"], "bId": viaje["id"], "rel": "antes", "minGap": 5, "maxGap": 2}), 400)
    err(c.patch(ANA, f"{base(book)}/order/{o['id']}", json={"minGap": 40}), 400)       # against the stored max
    gid = generated(app, book, "order", a_id=viaje["id"], b_id=boda["id"], rel="durante")
    assert data(c.post(ANA, f"{base(book)}/order/{gid}/accept"))["origin"] == "generated_confirmed"
    data(c.delete(ANA, f"{base(book)}/order/{o['id']}"))
    assert [x["id"] for x in data(c.get(ANA, base(book) + "/order"))["order"]] == [gid]


# ── history ─────────────────────────────────────────────────────────────────


def _last_change(c, book):
    return data(c.get(ANA, base(book) + "/changes"))["changes"][0]


def test_undo_an_edit_a_creation_and_a_dismissal(app, c, book):
    gid = generated(app, book, name="Tomás")
    data(c.patch(ANA, f"{base(book)}/entities/{gid}", json={"name": "Tomás Ruiz"}))
    data(c.post(ANA, f"{base(book)}/changes/{_last_change(c, book)['id']}/undo"))
    back = data(c.get(ANA, f"{base(book)}/entities/{gid}"))
    assert back["name"] == "Tomás" and back["origin"] == "generated_unconfirmed" and back["locked"] is False and back["authorFields"] == []

    data(c.post(ANA, f"{base(book)}/entities/{gid}/dismiss"))
    data(c.post(ANA, f"{base(book)}/changes/{_last_change(c, book)['id']}/undo"))
    assert data(c.get(ANA, f"{base(book)}/entities/{gid}"))["name"] == "Tomás"
    from atlas_models import AtlasDismissal

    with app.app_context():
        assert AtlasDismissal.query.filter_by(book_id=book).count() == 0

    new = ent(c, book, "Nueva")
    data(c.post(ANA, f"{base(book)}/changes/{_last_change(c, book)['id']}/undo"))
    err(c.get(ANA, f"{base(book)}/entities/{new['id']}"), 404)
    changes = data(c.get(ANA, base(book) + "/changes"))["changes"]
    assert changes[0]["action"] == "undo" and changes[1]["undone"] is True


def test_only_the_last_change_of_a_target_can_be_undone(c, book):
    ana = ent(c, book, "Ana")
    data(c.patch(ANA, f"{base(book)}/entities/{ana['id']}", json={"name": "Ana B"}))
    first = _last_change(c, book)
    data(c.patch(ANA, f"{base(book)}/entities/{ana['id']}", json={"notes": "nota"}))
    second = _last_change(c, book)
    err(c.post(ANA, f"{base(book)}/changes/{first['id']}/undo"), 409)
    data(c.post(ANA, f"{base(book)}/changes/{second['id']}/undo"))
    err(c.post(ANA, f"{base(book)}/changes/{second['id']}/undo"), 409)   # not twice
    undo_row = _last_change(c, book)
    err(c.post(ANA, f"{base(book)}/changes/{undo_row['id']}/undo"), 409)  # an undo is not undone
    data(c.post(ANA, f"{base(book)}/changes/{first['id']}/undo"))        # now it is the last one
    assert data(c.get(ANA, f"{base(book)}/entities/{ana['id']}"))["name"] == "Ana"


# ── ownership ───────────────────────────────────────────────────────────────


def test_somebody_elses_book_and_rows_are_not_found(app, c, book):
    a, b = ent(c, book, "Ana"), ent(c, book, "Beto")
    h1, h2 = ent(c, book, "Boda", "hito"), ent(c, book, "Viaje", "hito")
    alias = data(c.post(ANA, f"{base(book)}/entities/{a['id']}/aliases", json={"form": "Anita"}), 201)["aliases"][0]
    rel = data(c.post(ANA, base(book) + "/relations", json={"sourceId": a["id"], "targetId": b["id"], "type": "afecto"}), 201)
    order = data(c.post(ANA, base(book) + "/order", json={"aId": h1["id"], "bId": h2["id"], "rel": "antes"}), 201)
    change = _last_change(c, book)
    bea_book = new_book(c, "De Bea", tok=BEA)["id"]
    # Bea, on Ana's book
    calls = [("get", ""), ("get", "/entities"), ("post", "/entities"), ("post", "/inbox"), ("get", f"/entities/{a['id']}"),
             ("patch", f"/entities/{a['id']}"), ("delete", f"/entities/{a['id']}"), ("post", "/entities/merge"),
             ("post", f"/entities/{a['id']}/aliases"), ("delete", f"/aliases/{alias['id']}"), ("post", f"/aliases/{alias['id']}/split"),
             ("get", "/relations"), ("post", "/relations"), ("patch", f"/relations/{rel['id']}"), ("delete", f"/relations/{rel['id']}"),
             ("get", "/order"), ("post", "/order"), ("patch", f"/order/{order['id']}"), ("delete", f"/order/{order['id']}"),
             ("get", "/changes"), ("post", f"/changes/{change['id']}/undo")]
    calls += [("post", f"/{col}/{rid}/{act}") for col, rid in (("entities", a["id"]), ("relations", rel["id"]), ("order", order["id"]))
              for act in ("accept", "dismiss", "lock", "unlock")]
    for method, path in calls:
        err(getattr(c, method)(BEA, base(book) + path, json={}), 404)
    # Bea, on her own book, naming Ana's ids
    for method, path in calls[4:]:
        if path in ("/entities", "/inbox", "/relations", "/order", "/changes", "/entities/merge"):
            continue
        err(getattr(c, method)(BEA, base(bea_book) + path, json={}), 404)
    err(c.post(BEA, base(bea_book) + "/entities/merge", json={"keepId": a["id"], "mergeIds": [b["id"]]}), 404)
    mine = ent(c, bea_book, "Mía", tok=BEA)
    err(c.post(BEA, base(bea_book) + "/relations", json={"sourceId": mine["id"], "targetId": a["id"], "type": "afecto"}), 404)
    # Ana, naming her own ids under another of her books
    other = new_book(c, "Otro de Ana")["id"]
    err(c.get(ANA, f"{base(other)}/entities/{a['id']}"), 404)
    err(c.patch(ANA, f"{base(other)}/relations/{rel['id']}", json={"sign": 1}), 404)
    # and nothing of Ana's changed
    assert data(c.get(ANA, f"{base(book)}/entities/{a['id']}"))["name"] == "Ana"
    assert len(data(c.get(ANA, base(book) + "/relations"))["relations"]) == 1


# ── limits ──────────────────────────────────────────────────────────────────


def test_limits_answer_413(monkeypatch, c, book):
    monkeypatch.setattr(atlas_store, "MAX_ENTITIES", 2)
    monkeypatch.setattr(atlas_store, "MAX_RELATIONS", 1)
    a, b = ent(c, book, "Ana"), ent(c, book, "Beto")
    err(c.post(ANA, base(book) + "/entities", json={"name": "Tercera"}), 413)
    err(c.post(ANA, base(book) + "/inbox", json={"text": "otra"}), 413)
    data(c.post(ANA, base(book) + "/relations", json={"sourceId": a["id"], "targetId": b["id"], "type": "afecto"}), 201)
    err(c.post(ANA, base(book) + "/relations", json={"sourceId": a["id"], "targetId": b["id"], "type": "conflicto"}), 413)


# ── boundaries ──────────────────────────────────────────────────────────────


def test_the_atlas_package_does_not_import_the_api():
    import subprocess

    code = ("import sys; sys.path.insert(0, '.'); import services.atlas; "
            "print(sorted(m for m in ('models', 'atlas_models', 'routes.atlas', 'services.atlas_store') if m in sys.modules))")
    backend = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out = subprocess.run([sys.executable, "-c", code], cwd=backend, capture_output=True, text=True, check=True).stdout
    assert out.strip() == "[]"
