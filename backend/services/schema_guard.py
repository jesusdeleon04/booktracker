"""Who may change the database schema when the app starts.

`create_app()` used to run `create_all()`, `_add_missing_columns()` and `_lock_down_postgres()` against
whatever `DATABASE_URL` pointed at. Importing `app` is enough to do that (the module builds the production
app at import time), so any script or test that imported it could alter a real Postgres by accident.

Now the schema is only synchronised on SQLite (a local file or a temporary one). A Postgres database keeps
its schema untouched, and the app says so, unless the person starts the process with
`BOOKTRACKER_ALLOW_SCHEMA_SYNC=1` on purpose. On hosted Postgres the schema comes from `supabase/migrations`.
"""
import os
import sys

ALLOW_ENV = "BOOKTRACKER_ALLOW_SCHEMA_SYNC"


def dialect_of(url):
    """'sqlite', 'postgresql'… from a URL string or a SQLAlchemy URL; never the rest of the URL (it has secrets)."""
    return str(url).split(":", 1)[0].split("+", 1)[0].lower()


def schema_sync_allowed(url, environ=None):
    environ = os.environ if environ is None else environ
    return dialect_of(url) == "sqlite" or str(environ.get(ALLOW_ENV, "")).strip() == "1"


def skipped_message(url):
    return (
        f" * AVISO: la base de datos es {dialect_of(url)}. No se crea ni se modifica su esquema al arrancar "
        f"(create_all, columnas nuevas y permisos quedan sin tocar). El esquema sale de supabase/migrations. "
        f"Para sincronizarlo a propósito arranca con {ALLOW_ENV}=1."
    )


def announce_skip(url, logger=None):
    msg = skipped_message(url)
    print(msg, file=sys.stderr, flush=True)
    if logger is not None:
        logger.warning(msg.strip())
    return msg
