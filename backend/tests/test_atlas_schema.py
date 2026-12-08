"""Atlas narrativo · Fase 1: the 11 tables, their CHECKs, cascades, uniques, and one vocabulary everywhere.

Runs on a throwaway SQLite file. The app turns on `PRAGMA foreign_keys=ON` for every SQLite connection
(models._sqlite_pragmas), so ON DELETE CASCADE / SET NULL behave here as they do in Postgres; the first
test checks that it is on. Rows are deleted with plain SQL so the database, not the ORM, does the work.
"""
import json
import os
import re
import subprocess
import sys
import tempfile

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(BACKEND)
sys.path.insert(0, BACKEND)

from services.atlas import vocab  # noqa: E402

MIGRATION = os.path.join(ROOT, "supabase", "migrations", "20261218120000_atlas.sql")
TABLES = ("atlas_runs", "atlas_entities", "atlas_aliases", "atlas_relations", "atlas_order", "atlas_mentions",
          "atlas_evidence", "atlas_findings", "atlas_dismissals", "atlas_writing_state", "atlas_changes")


@pytest.fixture()
def app():
    from app import create_app

    app = create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "atlas.db"))
    with app.app_context():
        yield app


def sql(statement, **params):
    from models import db

    result = db.session.execute(text(statement), params)
    db.session.commit()
    return result


def scalar(statement, **params):
    from models import db

    return db.session.execute(text(statement), params).scalar()


def insert(table, **values):
    cols = ", ".join(values)
    marks = ", ".join(f":{k}" for k in values)
    from models import db

    new_id = db.session.execute(text(f"insert into {table} ({cols}) values ({marks}) returning id"), values).scalar()
    db.session.commit()
    return new_id


def rejected(table, **values):
    from models import db

    with pytest.raises(IntegrityError):
        insert(table, **values)
    db.session.rollback()


@pytest.fixture()
def world(app):
    """One user, one book, one writing of that book with its structure row."""
    u = insert("users", handle="atlas-ana")
    b = insert("studio_categories", user_id=u, name="Novela")
    w = insert("studio_writings", user_id=u, title="Uno", content="Ana llegó a Lima.", category_id=b, version=1, status="draft")
    i = insert("book_items", user_id=u, book_id=b, kind="writing", writing_id=w, included=True)
    return {"u": u, "b": b, "w": w, "i": i}


def entity(world, name="Ana", kind="personaje", origin="generated_unconfirmed", **extra):
    base = dict(user_id=world["u"], book_id=world["b"], kind=kind, name=name, stage="activa", origin=origin,
                locked=False, sync_state="ok", version=1)
    return insert("atlas_entities", **{**base, **extra})


def full_atlas(world):
    """A card of every kind of row, anchored to the writing and its structure item."""
    a, lima = entity(world), entity(world, "Lima", "lugar", origin="generated_confirmed")
    llegada, partida = entity(world, "Llegada", "hito"), entity(world, "Partida", "hito")
    run = insert("atlas_runs", user_id=world["u"], book_id=world["b"], status="done", trigger="manual", progress=1, ml=False)
    alias = insert("atlas_aliases", user_id=world["u"], book_id=world["b"], entity_id=a, kind="personaje", form="Anita",
                   folded="anita", origin="generated_unconfirmed", locked=False)
    insert("atlas_mentions", user_id=world["u"], book_id=world["b"], entity_id=a, alias_id=alias, writing_id=world["w"],
           item_id=world["i"], writing_version=1, start_pos=0, end_pos=3, quote="Ana", method="regla", run_id=run)
    rel = insert("atlas_relations", user_id=world["u"], book_id=world["b"], source_id=a, target_id=lima, type="ocurre_en",
                 directed=True, sign=0, weight=1, origin="generated_confirmed", locked=False, sync_state="ok")
    order = insert("atlas_order", user_id=world["u"], book_id=world["b"], a_id=llegada, b_id=partida, rel="antes",
                   origin="author_written", locked=False, sync_state="ok")
    ev = {}
    for key, target in (("entity", {"entity_id": lima}), ("relation", {"relation_id": rel}), ("order", {"order_id": order})):
        ev[key] = insert("atlas_evidence", user_id=world["u"], book_id=world["b"], writing_id=world["w"], item_id=world["i"],
                         writing_version=1, start_pos=10, end_pos=14, quote="Ana llegó a Lima.", origin="generated_confirmed",
                         sync_state="ok", **target)
    insert("atlas_findings", user_id=world["u"], book_id=world["b"], code="sin_cita", severity="aviso", message="m",
           fingerprint="f1", status="nuevo", run_id=run)
    insert("atlas_dismissals", user_id=world["u"], book_id=world["b"], fingerprint="f0")
    insert("atlas_writing_state", user_id=world["u"], book_id=world["b"], writing_id=world["w"], analyzed_version=1, in_book=True)
    insert("atlas_changes", user_id=world["u"], book_id=world["b"], target="entity", target_id=a, actor="motor", action="create")
    return {"ana": a, "lima": lima, "llegada": llegada, "rel": rel, "order": order, "run": run, "alias": alias, "ev": ev}


def count(table, where="1=1", **params):
    return scalar(f"select count(*) from {table} where {where}", **params)


# ── the tables ────────────────────────────────────────────────────────────────


def test_the_eleven_tables_exist_with_their_key_columns_and_foreign_keys_on(app):
    from models import db

    assert scalar("pragma foreign_keys") == 1
    names = set(inspect(db.engine).get_table_names())
    assert set(TABLES) <= names
    cols = {t: {c["name"] for c in inspect(db.engine).get_columns(t)} for t in TABLES}
    for t in TABLES:
        assert {"id", "user_id", "book_id"} <= cols[t], t
        indexed = {tuple(ix["column_names"]) for ix in inspect(db.engine).get_indexes(t)}
        assert ("user_id",) in indexed and ("book_id",) in indexed, t
    assert {"origin", "sync_state", "locked", "author_fields", "version", "stage", "method"} <= cols["atlas_entities"]
    assert {"start_pos", "end_pos", "writing_version", "quote"} <= cols["atlas_mentions"]
    assert {"entity_id", "relation_id", "order_id", "quote", "sync_state"} <= cols["atlas_evidence"]
    assert {"status", "lease_until", "input_hash", "algo_version"} <= cols["atlas_runs"]


def test_atlas_models_lists_the_same_tables():
    import atlas_models

    assert tuple(atlas_models.ATLAS_TABLES) == TABLES


# ── CHECKs ─────────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("field,value", [("origin", "inventado"), ("sync_state", "perdido"), ("kind", "nave"),
                                         ("stage", "borrador"), ("method", "magia")])
def test_entities_reject_values_outside_the_vocabulary(world, field, value):
    base = dict(user_id=world["u"], book_id=world["b"], kind="personaje", name="X", stage="activa",
                origin="author_written", locked=False, sync_state="ok", version=1)
    rejected("atlas_entities", **{**base, field: value})


def test_other_checks(world):
    a, b = entity(world), entity(world, "Beto")
    owner = dict(user_id=world["u"], book_id=world["b"])
    rejected("atlas_relations", **owner, source_id=a, target_id=b, type="amistad_rara", directed=False, sign=0, weight=1,
             origin="author_written", locked=False, sync_state="ok")
    rejected("atlas_relations", **owner, source_id=a, target_id=b, type="afecto", directed=False, sign=2, weight=1,
             origin="author_written", locked=False, sync_state="ok")
    rejected("atlas_order", **owner, a_id=a, b_id=a, rel="antes", origin="author_written", locked=False, sync_state="ok")
    rejected("atlas_order", **owner, a_id=a, b_id=b, rel="despues", origin="author_written", locked=False, sync_state="ok")
    rejected("atlas_runs", **owner, status="pausado", trigger="manual", progress=0, ml=False)
    rejected("atlas_findings", **owner, code="x", severity="grave", message="m", fingerprint="z", status="nuevo")
    rejected("atlas_findings", **owner, code="x", severity="aviso", message="m", fingerprint="z", status="leido")
    rejected("atlas_changes", **owner, target="entity", actor="robot", action="create")


def test_evidence_points_at_exactly_one_datum(world):
    a, b = entity(world), entity(world, "Beto")
    rel = insert("atlas_relations", user_id=world["u"], book_id=world["b"], source_id=a, target_id=b, type="afecto",
                 directed=False, sign=1, weight=1, origin="author_written", locked=False, sync_state="ok")
    base = dict(user_id=world["u"], book_id=world["b"], quote="q", origin="author_written", sync_state="ok")
    rejected("atlas_evidence", **base)                                  # none
    rejected("atlas_evidence", **base, entity_id=a, relation_id=rel)    # two
    assert insert("atlas_evidence", **base, relation_id=rel)            # one


# ── uniques ────────────────────────────────────────────────────────────────────


def test_a_folded_alias_is_unique_per_book_and_kind(world):
    a, lima = entity(world), entity(world, "Lima", "lugar")
    row = dict(user_id=world["u"], book_id=world["b"], form="Ana", folded="ana", origin="author_written", locked=False)
    insert("atlas_aliases", **row, entity_id=a, kind="personaje")
    rejected("atlas_aliases", **row, entity_id=a, kind="personaje")
    assert insert("atlas_aliases", **row, entity_id=lima, kind="lugar")   # same form, another kind: allowed


def test_only_one_active_run_per_book(world):
    run = dict(user_id=world["u"], book_id=world["b"], trigger="manual", progress=0, ml=False)
    first = insert("atlas_runs", **run, status="queued")
    rejected("atlas_runs", **run, status="running")
    sql("update atlas_runs set status = 'done' where id = :id", id=first)
    insert("atlas_runs", **run, status="running")
    insert("atlas_runs", **run, status="done")      # finished runs pile up freely
    insert("atlas_runs", **run, status="failed")
    other = insert("studio_categories", user_id=world["u"], name="Otro libro")
    insert("atlas_runs", **{**run, "book_id": other}, status="queued")  # another book has its own slot


def test_findings_and_dismissals_are_unique_by_fingerprint(world):
    owner = dict(user_id=world["u"], book_id=world["b"])
    insert("atlas_findings", **owner, code="x", severity="dato", message="m", fingerprint="fp", status="nuevo")
    rejected("atlas_findings", **owner, code="y", severity="dato", message="m", fingerprint="fp", status="nuevo")
    insert("atlas_dismissals", **owner, fingerprint="fp")
    rejected("atlas_dismissals", **owner, fingerprint="fp")


# ── deleting ───────────────────────────────────────────────────────────────────


def test_deleting_a_writing_drops_mentions_but_keeps_the_quotes_of_confirmed_data(world):
    full_atlas(world)
    sql("delete from studio_writings where id = :w", w=world["w"])
    assert count("atlas_mentions") == 0
    assert count("atlas_writing_state") == 0
    assert count("atlas_evidence") == 3
    assert count("atlas_evidence", "writing_id is null and item_id is null and quote = 'Ana llegó a Lima.'") == 3
    assert count("atlas_entities") == 4 and count("atlas_relations") == 1 and count("atlas_order") == 1


def test_removing_a_structure_item_only_unlinks_it(world):
    full_atlas(world)
    sql("delete from book_items where id = :i", i=world["i"])
    assert count("atlas_mentions", "item_id is null and writing_id = :w", w=world["w"]) == 1
    assert count("atlas_evidence", "item_id is null and writing_id = :w", w=world["w"]) == 3


def test_deleting_a_card_takes_its_aliases_mentions_relations_order_and_evidence(world):
    ids = full_atlas(world)
    sql("delete from atlas_entities where id = :a", a=ids["ana"])
    assert count("atlas_aliases") == 0 and count("atlas_mentions") == 0 and count("atlas_relations") == 0
    assert count("atlas_evidence", "relation_id is not null") == 0       # through the relation
    assert count("atlas_evidence", "entity_id = :l", l=ids["lima"]) == 1  # Lima's own quote stays
    sql("delete from atlas_entities where id = :e", e=ids["llegada"])
    assert count("atlas_order") == 0 and count("atlas_evidence", "order_id is not null") == 0


def test_deleting_a_run_keeps_what_it_found(world):
    ids = full_atlas(world)
    sql("delete from atlas_runs where id = :r", r=ids["run"])
    assert count("atlas_mentions", "run_id is null") == 1 and count("atlas_findings", "run_id is null") == 1


@pytest.mark.parametrize("what", ["book", "user"])
def test_deleting_the_book_or_the_account_deletes_the_whole_atlas(world, what):
    full_atlas(world)
    other = insert("studio_categories", user_id=world["u"], name="Otro")
    entity({**world, "b": other}, "Sola")
    if what == "book":
        sql("delete from studio_categories where id = :b", b=world["b"])
        for t in TABLES:
            assert count(t, "book_id = :b", b=world["b"]) == 0, t
        assert count("atlas_entities", "book_id = :o", o=other) == 1     # another book is untouched
    else:
        sql("delete from users where id = :u", u=world["u"])
        for t in TABLES:
            assert count(t) == 0, t


# ── one vocabulary ─────────────────────────────────────────────────────────────


def _check_values(constraint_sql):
    return set(re.findall(r"'([^']*)'", constraint_sql))


def test_model_checks_use_exactly_the_vocabulary():
    from models import db

    import atlas_models  # noqa: F401

    wanted = {
        ("atlas_entities", "origin"): "origin", ("atlas_entities", "sync_state"): "sync_state",
        ("atlas_entities", "kind"): "entity_kind", ("atlas_entities", "stage"): "stage", ("atlas_entities", "method"): "method",
        ("atlas_aliases", "origin"): "origin", ("atlas_relations", "origin"): "origin", ("atlas_relations", "sync_state"): "sync_state",
        ("atlas_relations", "type"): "relation_type", ("atlas_order", "origin"): "origin", ("atlas_order", "sync_state"): "sync_state",
        ("atlas_order", "rel"): "order_rel", ("atlas_evidence", "origin"): "origin", ("atlas_evidence", "sync_state"): "sync_state",
        ("atlas_runs", "status"): "run_status", ("atlas_runs", "trigger"): "run_trigger",
        ("atlas_findings", "status"): "finding_status", ("atlas_findings", "severity"): "severity", ("atlas_changes", "actor"): "actor",
    }
    for (table, column), field in wanted.items():
        checks = [str(c.sqltext) for c in db.metadata.tables[table].constraints if c.name == f"ck_{table}_{column}"]
        assert len(checks) == 1, (table, column)
        assert _check_values(checks[0]) == set(vocab.values(field)), (table, column)


def test_the_migration_uses_the_same_names_and_locks_every_table():
    sql_text = open(MIGRATION, encoding="utf-8").read()
    low = sql_text.lower()
    for field in ("origin", "sync_state", "method", "stage", "entity_kind", "relation_type", "order_rel", "run_status"):
        for value in vocab.values(field):
            assert f"'{value}'" in sql_text, (field, value)
    for t in TABLES:
        assert f"create table if not exists public.{t} (" in low, t
        assert f"alter table public.{t} enable row level security;" in low, t
        assert f"revoke all on public.{t} from anon, authenticated;" in low, t
    assert "revoke usage on all sequences in schema public from anon, authenticated;" in low
    assert "where status in ('queued', 'running')" in low
    assert re.search(r"foreign key\(writing_id\) references studio_writings \(id\) on delete set null", low)  # evidence
    assert not re.search(r"\b(drop|truncate|delete from|grant)\b", low)


def test_vocab_labels_cover_origin_and_sync_state():
    for field in ("origin", "sync_state"):
        assert set(vocab.LABELS[field]) == set(vocab.values(field))
    assert vocab.label("origin", "author_written") == "Escrito por ti"
    assert vocab.label("sync_state", "ok") == ""


def test_the_atlas_package_still_does_not_load_models():
    code = ("import sys; sys.path.insert(0, '.'); import services.atlas, services.atlas.vocab; "
            "print([m for m in ('models', 'atlas_models', 'sqlalchemy', 'flask_sqlalchemy') if m in sys.modules])")
    out = subprocess.run([sys.executable, "-c", code], cwd=BACKEND, capture_output=True, text=True, check=True).stdout
    assert json.loads(out.strip().replace("'", '"')) == []
