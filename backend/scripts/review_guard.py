"""Every review server, capture script and ad-hoc check must run on a temporary SQLite database.

Usage, at the very top of a script and BEFORE importing `config`, `app` or anything of the backend:

    sys.path.insert(0, r"<repo>/backend/scripts"); import review_guard
    data_dir = review_guard.use_temp_database()
    ... import config, app ...
    review_guard.assert_temporary(config)

It refuses (SystemExit with a clear message) when the environment already points at Postgres or a hosted
database, when `config` was imported before the guard (the real `backend/.env` may already have been
loaded), or when after importing the database is not a temporary SQLite file. It never prints the URL.
"""
import os
import sys
import tempfile

HOSTED_MARKERS = ("supabase", "pooler", "amazonaws", "render.com", "neon.tech")


def _refuse(why):
    raise SystemExit(
        "\n!! ABORTADO: " + why + "\n"
        "   Los servidores de revisión y los scripts de captura solo pueden usar una base SQLite temporal.\n"
        "   No se ha tocado ninguna base de datos.\n"
    )


def looks_hosted(url):
    url = str(url or "").lower()
    return (not url.startswith("sqlite")) or any(m in url for m in HOSTED_MARKERS)


def use_temp_database(prefix="booktracker-review-"):
    """Point the backend at a brand-new temporary SQLite database. Returns the temporary data directory."""
    if "config" in sys.modules or "app" in sys.modules:
        _refuse("`config`/`app` ya estaban importados: el .env real pudo cargarse antes de la protección.")
    current = os.environ.get("DATABASE_URL")
    if current and looks_hosted(current):
        _refuse("la variable DATABASE_URL del entorno apunta a una base que no es SQLite (parece de producción).")
    data = tempfile.mkdtemp(prefix=prefix)
    os.environ["BOOKTRACKER_DATA_DIR"] = data
    os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(data, "review.db").replace(chr(92), "/")
    os.environ.pop("BOOKTRACKER_ALLOW_SCHEMA_SYNC", None)
    return data


def assert_temporary(config):
    """After `import config`: the database must be a SQLite file inside this process' temporary directory."""
    url = str(config.DATABASE_URL)
    tmp = os.path.realpath(tempfile.gettempdir()).replace(chr(92), "/").lower()
    path = url[len("sqlite:///"):] if url.startswith("sqlite:///") else ""
    where = os.path.realpath(path).replace(chr(92), "/").lower() if path else ""
    if looks_hosted(url) or not where.startswith(tmp):
        _refuse("la base configurada no es un archivo SQLite temporal.")
