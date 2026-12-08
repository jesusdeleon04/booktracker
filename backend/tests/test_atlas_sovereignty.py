"""Atlas narrativo · Fase 2: the author's sovereignty, the law the engine obeys.

The edits go through the API; the engine's side (`apply_engine_update`, `engine_may_delete`) is checked
on plain rows, with a seeded random walk (no extra dependencies): 200 rows, each with random origin,
lock and author fields, and random proposals from the engine.
"""
import copy
import os
import random
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from services import atlas_store  # noqa: E402
from services.atlas import vocab  # noqa: E402
from tests.test_atlas_api import base, book, ent, generated  # noqa: E402,F401
from tests.test_social import ANA, app, c, data  # noqa: E402,F401


def test_editing_an_engine_card_confirms_and_locks_it(app, c, book):
    gid = generated(app, book, name="Tomás")
    out = data(c.patch(ANA, f"{base(book)}/entities/{gid}", json={"name": "Tomás Ruiz", "notes": "el tío"}))
    assert out["origin"] == "generated_confirmed" and out["locked"] is True
    assert sorted(out["authorFields"]) == ["name", "notes"]
    assert out["originLabel"] == "Confirmado por ti · editado"
    again = data(c.patch(ANA, f"{base(book)}/entities/{gid}", json={"name": "Tomás R."}))
    assert sorted(again["authorFields"]) == ["name", "notes"]  # no duplicates


def test_editing_an_accepted_card_keeps_it_confirmed(app, c, book):
    gid = generated(app, book, name="Lucía")
    data(c.post(ANA, f"{base(book)}/entities/{gid}/accept"))
    out = data(c.patch(ANA, f"{base(book)}/entities/{gid}", json={"stage": "archivada"}))
    assert out["origin"] == "generated_confirmed" and out["authorFields"] == ["stage"] and out["locked"] is True


def test_editing_the_authors_own_card_keeps_it_author_written(c, book):
    ana = ent(c, book, "Ana")
    out = data(c.patch(ANA, f"{base(book)}/entities/{ana['id']}", json={"attrs": {"ojos": "verdes"}}))
    assert out["origin"] == "author_written" and out["authorFields"] == ["attrs"] and out["locked"] is True


def test_an_edit_that_changes_nothing_marks_nothing(c, book):
    ana = ent(c, book, "Ana")
    out = data(c.patch(ANA, f"{base(book)}/entities/{ana['id']}", json={"name": "Ana"}))
    assert out["locked"] is False and out["authorFields"] == [] and out["version"] == 1


def test_moving_a_card_is_an_edit_of_its_kind(app, c, book):
    gid = generated(app, book, kind="sin_asignar", name="la mujer", stage="buzon")
    out = data(c.post(ANA, f"{base(book)}/entities/{gid}/move", json={"kind": "personaje"}))
    assert out["origin"] == "generated_confirmed" and sorted(out["authorFields"]) == ["kind", "stage"]


def test_relation_and_order_edits_follow_the_same_rule(app, c, book):
    a, b = ent(c, book, "Ana"), ent(c, book, "Beto")
    rid = generated(app, book, "relation", source_id=a["id"], target_id=b["id"], type="afecto")
    r = data(c.patch(ANA, f"{base(book)}/relations/{rid}", json={"label": "novios"}))
    assert r["origin"] == "generated_confirmed" and r["authorFields"] == ["label"] and r["locked"] is True
    h1, h2 = ent(c, book, "Boda", "hito"), ent(c, book, "Viaje", "hito")
    oid = generated(app, book, "order", a_id=h1["id"], b_id=h2["id"], rel="antes")
    o = data(c.patch(ANA, f"{base(book)}/order/{oid}", json={"rel": "durante"}))
    assert o["origin"] == "generated_confirmed" and o["authorFields"] == ["rel"]


def test_sovereign_fields_are_the_planned_ones():
    assert atlas_store.SOVEREIGN_FIELDS["entity"] == ("name", "kind", "notes", "stage", "attrs")
    assert set(atlas_store.SOVEREIGN_FIELDS["relation"]) == {"type", "directed", "sign", "label", "weight", "since", "until",
                                                             "source_id", "target_id"}
    assert atlas_store.SOVEREIGN_FIELDS["order"] == ("rel", "min_gap", "max_gap", "cycle_group", "note")


# ── the engine's law, as a property ─────────────────────────────────────────

ENGINE_FIELDS = {
    "entity": ("name", "kind", "notes", "stage", "attrs", "method", "sync_state", "origin", "locked", "author_fields"),
    "relation": ("type", "sign", "label", "weight", "since", "until", "source_id", "target_id", "sync_state", "origin", "locked"),
    "order": ("rel", "min_gap", "max_gap", "cycle_group", "note", "sync_state", "origin", "author_fields"),
}


def _random_row(rnd, what):
    fields = atlas_store.SOVEREIGN_FIELDS[what]
    row = {f: f"valor-{rnd.randint(0, 9)}" for f in fields}
    row.update(origin=rnd.choice(vocab.values("origin")), locked=rnd.random() < 0.4,
               author_fields=rnd.sample(fields, rnd.randint(0, len(fields))), sync_state="ok", method="regla")
    return SimpleNamespace(**row)


def test_the_engine_never_overrides_the_author():
    rnd = random.Random(20261208)
    applied_somewhere = deleted_somewhere = 0
    for _ in range(200):
        what = rnd.choice(("entity", "relation", "order"))
        row = _random_row(rnd, what)
        before = copy.deepcopy(vars(row))
        proposal = {f: f"motor-{rnd.randint(0, 99)}" for f in rnd.sample(ENGINE_FIELDS[what], rnd.randint(1, 5))}
        applied, skipped = atlas_store.apply_engine_update(row, proposal)
        after = vars(row)
        assert sorted(applied + skipped) == sorted(proposal)
        if before["locked"]:
            assert after == before and applied == []                       # a locked row never changes
        for f in before["author_fields"]:
            assert after[f] == before[f]                                    # the author's fields never change
        for f in ("origin", "locked", "author_fields"):
            assert after[f] == before[f]                                    # nor the sovereignty itself
        for f in applied:
            assert after[f] == proposal[f]
        may_delete = atlas_store.engine_may_delete(row)
        if before["origin"] in ("author_written", "generated_confirmed") or before["locked"]:
            assert not may_delete                                           # never deletes what is confirmed or the author's
        applied_somewhere += bool(applied)
        deleted_somewhere += may_delete
    assert applied_somewhere and deleted_somewhere                          # the walk exercised both sides


def test_reconcile_guard_on_a_real_row(app, c, book):
    from atlas_models import AtlasEntity
    from models import db

    gid = generated(app, book, name="Tomás")
    data(c.patch(ANA, f"{base(book)}/entities/{gid}", json={"notes": "mío"}))
    data(c.post(ANA, f"{base(book)}/entities/{gid}/unlock"))
    with app.app_context():
        row = db.session.get(AtlasEntity, gid)
        applied, skipped = atlas_store.apply_engine_update(row, {"notes": "del motor", "name": "Tomás Ruiz", "origin": "generated_unconfirmed"})
        assert applied == ["name"] and sorted(skipped) == ["notes", "origin"]
        assert row.notes == "mío" and row.origin == "generated_confirmed"
        assert not atlas_store.engine_may_delete(row)
