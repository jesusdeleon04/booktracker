"""The review tooling refuses anything that is not a temporary SQLite database."""
import importlib.util
import os
import subprocess
import sys
import tempfile
import types

import pytest

HERE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts")


def load():
    spec = importlib.util.spec_from_file_location("review_guard_under_test", os.path.join(HERE, "review_guard.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_hosted_urls_are_recognised():
    g = load()
    for url in ("postgresql://u:p@db.x.supabase.co:5432/postgres", "postgres://u@h/d", "postgresql+psycopg2://u@aws-0-eu.pooler.supabase.com/d"):
        assert g.looks_hosted(url)
    assert not g.looks_hosted("sqlite:///C:/tmp/x/review.db")


def test_assert_temporary_accepts_only_a_sqlite_file_in_the_temp_dir():
    g = load()
    ok = types.SimpleNamespace(DATABASE_URL="sqlite:///" + os.path.join(tempfile.mkdtemp(), "a.db").replace("\\", "/"))
    g.assert_temporary(ok)  # does not raise
    for url in ("sqlite:///" + os.path.abspath(os.path.join(HERE, "..", "data", "booktracker.db")).replace("\\", "/"),
                "postgresql+psycopg2://u:p@h/d"):
        with pytest.raises(SystemExit) as exc:
            g.assert_temporary(types.SimpleNamespace(DATABASE_URL=url))
        assert "temporal" in str(exc.value) and "p@h" not in str(exc.value)


def run(code, env_extra):
    env = {**os.environ, **env_extra}
    return subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, env=env, cwd=HERE)


def test_a_script_started_with_a_production_url_is_aborted_before_anything_loads():
    code = "import review_guard; review_guard.use_temp_database(); print('LLEGÓ')"
    r = run(code, {"DATABASE_URL": "postgresql://u:clave-secreta@db.proyecto.supabase.co:5432/postgres"})
    assert r.returncode != 0 and "ABORTADO" in r.stderr and "LLEGÓ" not in r.stdout
    assert "clave-secreta" not in r.stderr + r.stdout


def test_a_script_that_imported_the_backend_first_is_aborted():
    code = "import sys; sys.path.insert(0, '..'); import config; import review_guard; review_guard.use_temp_database()"
    r = run(code, {"DATABASE_URL": "sqlite:///" + os.path.join(tempfile.mkdtemp(), "x.db").replace("\\", "/")})
    assert r.returncode != 0 and "ya estaban importados" in r.stderr


def test_the_guard_gives_a_temporary_database_even_if_dotenv_would_say_otherwise():
    code = "import sys; import review_guard; d = review_guard.use_temp_database(); sys.path.insert(0, '..'); import config; review_guard.assert_temporary(config); print('OK', config.DATABASE_URL.startswith('sqlite'))"
    r = run(code, {})
    assert r.returncode == 0 and "OK True" in r.stdout, r.stderr
