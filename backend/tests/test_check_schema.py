"""The read-only schema comparison: what it reports, that it only ever SELECTs, and that it never shows the connection string."""
import copy
import importlib.util
import json
import os
import re

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
spec = importlib.util.spec_from_file_location("check_schema", os.path.join(ROOT, "backend", "scripts", "check_schema.py"))
cs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cs)
EXPECTED = json.load(open(os.path.join(ROOT, "supabase", "expected_schema.json"), encoding="utf-8"))


def test_the_reference_lists_exactly_the_migration_files():
    files = sorted(f[:-4] for f in os.listdir(os.path.join(ROOT, "supabase", "migrations")) if f.endswith(".sql"))
    assert [m["name"] for m in EXPECTED["migrations"]] == files, "regenera supabase/expected_schema.json (ver check_schema.py --build-expected)"


def test_every_catalog_query_is_a_select_on_the_catalogs_only():
    queries = cs.load_queries()
    assert len(queries) >= 8
    for name, sql in queries.items():
        low = sql.lower()
        assert low.lstrip().startswith("select"), name
        assert not re.search(r"\b(insert|update|delete|alter|create|drop|grant|revoke|truncate|copy|call|do)\b", low.replace("grantee", "").replace("information_schema.role_table_grants", ""))\
            or name == "grants", name
        assert "pg_catalog" in low or "information_schema" in low, name
        for table in re.findall(r"\bfrom\s+([a-z_.]+)", low) + re.findall(r"\bjoin\s+([a-z_.]+)", low):
            assert table.startswith(("pg_catalog.", "information_schema.")), (name, table)


def test_a_database_identical_to_the_migrations_is_reported_identical():
    reports, extras = cs.compare(EXPECTED, EXPECTED["final"])
    assert all(r["ok"] for r in reports) and not extras["grant"] and not extras["policy"]


def test_missing_different_and_unexpected_items_are_named_under_their_migration():
    live = copy.deepcopy(EXPECTED["final"])
    del live["column"]["book_items.extra"]                         # 20261211 adds it
    live["column"]["studio_books.kind"] = "text | nulo=sí | defecto=—"
    live["grant"]["book_items.anon.SELECT"] = "concedido"          # the dangerous kind of extra
    for k in [k for k in live["column"] if k.startswith("studio_audios.")]:
        del live["column"][k]                                      # a whole table gone
    del live["table"]["studio_audios"]
    reports, extras = cs.compare(EXPECTED, live)
    by = {r["name"]: r for r in reports}
    cat = by["20261211120000_libros_categorias"]
    assert not cat["ok"]
    assert ("column", "book_items.extra") in [(k, key) for k, key, _ in cat["missing"]]
    assert [key for _, key, *_ in cat["different"]] == ["studio_books.kind"]
    assert by["20261207120000_studio_audio"]["missing"][0][:2] == ("table", "studio_audios")  # one line per missing table
    assert not any(k == "column" and key.startswith("studio_audios.") for k, key, _ in by["20261207120000_studio_audio"]["missing"])
    assert "book_items.anon.SELECT" in extras["grant"]
    assert by["20261208120000_studio_books"]["ok"]  # untouched migrations stay green


def test_an_item_a_later_migration_redefines_is_judged_by_the_later_one():
    steps = [
        {"migration": "m1", "rows": {"columns": [["t", "a", "integer", "NO", ""]]}},
        {"migration": "m2", "rows": {"columns": [["t", "a", "bigint", "NO", ""]]}},
    ]
    exp = cs.build_expected(steps)
    assert exp["migrations"][0]["superseded"]["column"] == ["t.a"]
    reports, _ = cs.compare(exp, cs.snapshot(steps[1]["rows"]))
    assert all(r["ok"] for r in reports)


def test_no_connection_string_means_exit_2_and_a_bad_one_never_leaks(monkeypatch, capsys):
    monkeypatch.delenv("CHECK_DATABASE_URL", raising=False)
    assert cs.main([]) == 2
    monkeypatch.setenv("CHECK_DATABASE_URL", "postgresql://usuario:clave-muy-secreta@127.0.0.1:1/postgres?connect_timeout=2")
    assert cs.main([]) == 2
    out = capsys.readouterr()
    assert "clave-muy-secreta" not in out.out + out.err and "usuario" not in out.out + out.err


def test_it_never_loads_the_backend_or_its_env():
    source = open(os.path.join(ROOT, "backend", "scripts", "check_schema.py"), encoding="utf-8").read()
    assert not re.search(r"^\s*(import|from)\s+(config|app|models)\b", source, re.M)
    assert "set_session(readonly=True" in source and "default_transaction_read_only=on" in source
