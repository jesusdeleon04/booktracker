"""
Booktracker API.

Run:  python backend/app.py      (http://127.0.0.1:5000)

In development the Vite dev server (port 5173) proxies /api here. When the
frontend has been built (`frontend/dist`), this server also serves the app, so
a single process is enough.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from flask import Flask, jsonify, send_from_directory  # noqa: E402
from werkzeug.exceptions import HTTPException  # noqa: E402

import config  # noqa: E402
from models import db  # noqa: E402
from services import signals as activity  # noqa: E402
from services import schema_guard  # noqa: E402
from routes import book_files, book_gifts, book_publications, discover, letters, library, poetry, profile, publications, signals, social, studio, studio_audio, studio_books  # noqa: E402


def _add_missing_columns():
    """Additive, idempotent schema upgrades for existing SQLite files."""
    from sqlalchemy import inspect, text

    upgrades = {
        "studio_writings": {"client_key": "VARCHAR(64)", "inspiration": "TEXT", "kind": "VARCHAR(24)", "tags": "TEXT",
                            "status": "VARCHAR(12) NOT NULL DEFAULT 'draft'"},
        "studio_books": {"kind": "VARCHAR(24)", "state": "VARCHAR(16)", "extra": "TEXT", "work_id": "INTEGER"},
        "users": {"supabase_uid": "VARCHAR(40)", "email": "VARCHAR(255)"},
        "studio_images": {"data": "BLOB", "token": "VARCHAR(40)"},
        "social_profiles": {"show_writings": "VARCHAR(8) NOT NULL DEFAULT 'friends'",
                            "share_taste": "BOOLEAN NOT NULL DEFAULT FALSE"},
        "reader_profiles": {"learn_from_activity": "BOOLEAN NOT NULL DEFAULT TRUE", "signals_since": "TIMESTAMP"},
    }
    insp = inspect(db.engine)
    with db.engine.begin() as conn:
        for table, cols in upgrades.items():
            if not insp.has_table(table):
                continue
            existing = {c["name"] for c in insp.get_columns(table)}
            for name, ddl in cols.items():
                if name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))


def _lock_down_postgres():
    """Safety net for hosted Postgres (Supabase): tables created by the app must
    never be readable through Supabase's public Data API. The API server is the
    only client of these tables; RLS on + no grants for anon/authenticated means
    the browser-facing roles see nothing even if a migration forgot a table."""
    if db.engine.dialect.name != "postgresql":
        return
    from sqlalchemy import text

    with db.engine.begin() as conn:
        roles = {r[0] for r in conn.execute(text("select rolname from pg_roles where rolname in ('anon', 'authenticated')"))}
        for table in db.metadata.sorted_tables:
            conn.execute(text(f'alter table public."{table.name}" enable row level security'))
            if roles:
                conn.execute(text(f'revoke all on public."{table.name}" from {", ".join(sorted(roles))}'))


def create_app(database_url=None):
    app = Flask(__name__, static_folder=None)
    app.config["SQLALCHEMY_DATABASE_URI"] = database_url or config.DATABASE_URL
    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
    app.config["JSON_AS_ASCII"] = False
    app.config["MAX_CONTENT_LENGTH"] = 32 * 1024 * 1024  # cover uploads and backups
    app.json.ensure_ascii = False
    db.init_app(app)

    app.register_blueprint(library.bp)
    app.register_blueprint(book_files.bp)
    app.register_blueprint(profile.bp)
    app.register_blueprint(discover.bp)
    app.register_blueprint(studio.bp)
    app.register_blueprint(studio_audio.bp)
    app.register_blueprint(studio_books.bp)
    app.register_blueprint(poetry.bp)
    app.register_blueprint(social.bp)
    app.register_blueprint(letters.bp)
    app.register_blueprint(publications.bp)
    app.register_blueprint(book_publications.bp)
    app.register_blueprint(book_gifts.bp)
    app.register_blueprint(signals.bp)

    with app.app_context():
        if schema_guard.schema_sync_allowed(app.config["SQLALCHEMY_DATABASE_URI"]):
            db.create_all()
            _add_missing_columns()
            _lock_down_postgres()
        else:  # a real Postgres: its schema is not ours to change at start-up
            schema_guard.announce_skip(app.config["SQLALCHEMY_DATABASE_URI"], app.logger)
        activity.purge_if_due(force=True)  # activity older than a year (see Privacy.jsx)

    @app.before_request
    def _purge_old_activity():
        from flask import request

        if request.path.startswith("/api/"):
            activity.purge_if_due()  # once a day; a no-op otherwise

    @app.get("/api/config")
    def _public_config():
        return jsonify({"ok": True, "data": {
            "authRequired": config.AUTH_REQUIRED,
            "supabaseUrl": config.SUPABASE_URL or None,
        }})

    @app.before_request
    def _require_login():
        """In multi-user mode every data route needs a valid session; only the
        public poetry catalog, the health check, the config and unguessable media
        URLs stay open."""
        from flask import request

        if not config.AUTH_REQUIRED or request.method == "OPTIONS":
            return None
        path = request.path
        if not path.startswith("/api/"):
            return None
        if path in ("/api/health", "/api/config") or path.startswith(("/api/poetry/", "/api/studio/media/", "/api/social/avatar/", "/api/books/file-cover/")):
            return None
        from services.users import current_user

        current_user()  # aborts with 401/503
        return None

    # What Flask says by default is English boilerplate; the reader gets the likely cause instead.
    HTTP_MESSAGES = {
        405: "El servidor no admite esta operación (405). Si acabas de actualizar la app, reinicia el servidor "
             "(o vuelve a desplegarlo): lo que está en marcha es una versión anterior.",
        413: "El archivo o la petición supera el tamaño que admite el servidor.",
        408: "La petición tardó demasiado en llegar al servidor.",
    }

    @app.errorhandler(Exception)
    def _error(exc):
        from services.book_files import StorageError

        if isinstance(exc, StorageError):
            return jsonify({"ok": False, "error": exc.message}), exc.status
        if isinstance(exc, HTTPException):
            if exc.code == 404 and not _is_api():
                return _spa("index.html")
            message = HTTP_MESSAGES.get(exc.code) if _is_api() else None
            if exc.code == 413 and _is_api():
                from services.book_files import MAX_UPLOAD_MB

                message = f"El archivo supera el máximo de {MAX_UPLOAD_MB} MB (o la petición es demasiado grande)."
            return jsonify({"ok": False, "error": message or exc.description}), exc.code
        app.logger.exception(exc)
        db.session.rollback()
        return jsonify({"ok": False, "error": "Error interno del servidor."}), 500

    def _is_api():
        from flask import request

        return request.path.startswith("/api/")

    def _spa(path):
        if not os.path.isdir(config.FRONTEND_DIST):
            return (
                "<h1>Booktracker API</h1><p>El frontend no está compilado. En desarrollo abre "
                "<a href='http://localhost:5173'>http://localhost:5173</a> o ejecuta <code>npm run build</code>.</p>",
                200,
            )
        full = os.path.join(config.FRONTEND_DIST, path)
        if path and os.path.isfile(full):
            return send_from_directory(config.FRONTEND_DIST, path)
        return send_from_directory(config.FRONTEND_DIST, "index.html")

    @app.get("/")
    @app.get("/<path:path>")
    def frontend(path=""):
        if path.startswith("api/"):
            return jsonify({"ok": False, "error": "Ruta no encontrada."}), 404
        return _spa(path)

    return app


app = create_app()

if __name__ == "__main__":
    print(f" * Booktracker API en http://{config.HOST}:{config.PORT}")
    if not config.GOOGLE_BOOKS_API_KEY:
        print(" * Sin GOOGLE_BOOKS_API_KEY: se usará Open Library como fuente principal.")
    app.run(host=config.HOST, port=config.PORT, debug=config.DEBUG, threaded=True)
