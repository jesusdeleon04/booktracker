"""The schema is only synchronised on SQLite: a Postgres database is never touched at start-up by accident."""
import os
import tempfile

import pytest

import app as appmod
from models import db
from services import schema_guard

PG = "postgresql+psycopg2://usuario:secreto-xyz@127.0.0.1:1/produccion"


def test_only_sqlite_or_an_explicit_flag_may_sync():
    assert schema_guard.schema_sync_allowed("sqlite:///x.db", {})
    assert schema_guard.schema_sync_allowed("sqlite://", {})
    assert not schema_guard.schema_sync_allowed(PG, {})
    assert not schema_guard.schema_sync_allowed("postgres://u:p@h/d", {})
    assert not schema_guard.schema_sync_allowed(PG, {"BOOKTRACKER_ALLOW_SCHEMA_SYNC": "0"})
    assert not schema_guard.schema_sync_allowed(PG, {"BOOKTRACKER_ALLOW_SCHEMA_SYNC": "true"})  # only "1", on purpose
    assert schema_guard.schema_sync_allowed(PG, {"BOOKTRACKER_ALLOW_SCHEMA_SYNC": "1"})


def test_the_warning_names_the_engine_and_never_the_credentials():
    msg = schema_guard.skipped_message(PG)
    assert "postgresql" in msg and "BOOKTRACKER_ALLOW_SCHEMA_SYNC=1" in msg
    for secret in ("usuario", "secreto-xyz", "127.0.0.1", "produccion"):
        assert secret not in msg


@pytest.fixture()
def spies(monkeypatch):
    calls = []
    monkeypatch.setattr(db, "create_all", lambda *a, **k: calls.append("create_all"))
    monkeypatch.setattr(appmod, "_add_missing_columns", lambda: calls.append("add_columns"))
    monkeypatch.setattr(appmod, "_lock_down_postgres", lambda: calls.append("lock_down"))
    monkeypatch.setattr(appmod.activity, "purge_if_due", lambda *a, **k: None)
    monkeypatch.delenv("BOOKTRACKER_ALLOW_SCHEMA_SYNC", raising=False)
    return calls


def test_starting_against_postgres_leaves_the_schema_alone_and_says_so(spies, capsys):
    appmod.create_app(PG)
    assert spies == []  # not create_all, not the column upgrades, not the permission changes
    err = capsys.readouterr().err
    assert "AVISO" in err and "BOOKTRACKER_ALLOW_SCHEMA_SYNC=1" in err and "secreto-xyz" not in err


def test_the_explicit_flag_lets_postgres_sync(spies, monkeypatch):
    monkeypatch.setenv("BOOKTRACKER_ALLOW_SCHEMA_SYNC", "1")
    appmod.create_app(PG)
    assert spies == ["create_all", "add_columns", "lock_down"]


def test_sqlite_still_syncs_without_any_flag(spies):
    appmod.create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "t.db"))
    assert spies == ["create_all", "add_columns", "lock_down"]
