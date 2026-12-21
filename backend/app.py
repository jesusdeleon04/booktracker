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
from routes import atlas, book_files, book_gifts, book_publications, challenges, discover, feed, letters, library, pareja, plans, societies, poetry, follows, profile, publications, signals, social, studio, studio_audio, studio_books, studio_import, studio_versions  # noqa: E402


def _add_missing_columns():
    """Additive, idempotent schema upgrades for existing SQLite files."""
    from sqlalchemy import inspect, text

    upgrades = {
        "studio_writings": {"client_key": "VARCHAR(64)", "inspiration": "TEXT", "kind": "VARCHAR(24)", "tags": "TEXT",
                            "status": "VARCHAR(12) NOT NULL DEFAULT 'draft'", "content_rich": "TEXT", "deleted_at": "TIMESTAMP"},
        "studio_books": {"kind": "VARCHAR(24)", "state": "VARCHAR(16)", "extra": "TEXT", "work_id": "INTEGER"},
        "book_copies": {"look": "TEXT", "design": "TEXT", "meta": "TEXT"},
        "users": {"supabase_uid": "VARCHAR(40)", "email": "VARCHAR(255)"},
        "studio_images": {"data": "BLOB", "token": "VARCHAR(40)"},
        "social_profiles": {"show_writings": "VARCHAR(8) NOT NULL DEFAULT 'friends'",
                            "share_taste": "BOOLEAN NOT NULL DEFAULT FALSE",
                            "is_private": "BOOLEAN NOT NULL DEFAULT FALSE"},
        "publications": {"kind": "VARCHAR(12) NOT NULL DEFAULT 'escrito'", "is_public": "BOOLEAN NOT NULL DEFAULT FALSE"},
        "couples": {"message": "VARCHAR(280)", "farewell_inviter_at": "TIMESTAMP", "farewell_partner_at": "TIMESTAMP"},
        "couple_objects": {"music_provider": "VARCHAR(12)", "music_id": "VARCHAR(40)", "artwork_url": "VARCHAR(600)",
                           "preview_url": "VARCHAR(600)", "store_url": "VARCHAR(600)"},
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


def _chunks(body, size=256 * 1024):
    for start in range(0, len(body), size):
        yield body[start:start + size]


def create_app(database_url=None):
    app = Flask(__name__, static_folder=None)
    app.config["SQLALCHEMY_DATABASE_URI"] = database_url or config.DATABASE_URL
    app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
    app.config["JSON_AS_ASCII"] = False
    app.config["MAX_CONTENT_LENGTH"] = 32 * 1024 * 1024  # cover uploads and backups
    app.json.ensure_ascii = False
    if config.TRUST_PROXY_HOPS:
        # Render and Cloud Run answer HTTPS and forward plain HTTP: trust their
        # X-Forwarded-Proto/Host/For so the scheme, host and client address are the real ones.
        from werkzeug.middleware.proxy_fix import ProxyFix

        hops = config.TRUST_PROXY_HOPS
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=hops, x_proto=hops, x_host=hops)
    db.init_app(app)

    app.register_blueprint(library.bp)
    app.register_blueprint(book_files.bp)
    app.register_blueprint(profile.bp)
    app.register_blueprint(discover.bp)
    app.register_blueprint(plans.bp)
    app.register_blueprint(challenges.bp)
    app.register_blueprint(studio.bp)
    app.register_blueprint(studio_audio.bp)
    app.register_blueprint(studio_books.bp)
    app.register_blueprint(studio_import.bp)
    app.register_blueprint(studio_versions.bp)
    app.register_blueprint(poetry.bp)
    app.register_blueprint(social.bp)
    app.register_blueprint(follows.bp)
    app.register_blueprint(feed.bp)
    app.register_blueprint(letters.bp)
    app.register_blueprint(publications.bp)
    app.register_blueprint(book_publications.bp)
    app.register_blueprint(book_gifts.bp)
    app.register_blueprint(signals.bp)
    app.register_blueprint(atlas.bp)
    app.register_blueprint(pareja.bp)
    app.register_blueprint(societies.bp)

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
        from services.book_files import MAX_UPLOAD_MB

        return jsonify({"ok": True, "data": {
            "authRequired": config.AUTH_REQUIRED,
            "supabaseUrl": config.SUPABASE_URL or None,
            "maxUploadMb": MAX_UPLOAD_MB,  # the upload dialog checks a book against it before sending
        }})

    @app.after_request
    def _stream_large_responses(resp):
        """A big response goes out in chunks, without Content-Length.

        Cloud Run refuses a non-streamed HTTP/1 response over 32 MiB; with
        `Transfer-Encoding: chunked` (what gunicorn does when there is no
        Content-Length) there is no limit. Smaller responses are left as they are."""
        from flask import request

        length = resp.content_length
        if request.method == "HEAD" or length is None or length <= config.STREAM_ABOVE_BYTES:
            return resp
        if resp.is_sequence:  # the body is already in memory: hand it over in pieces
            body = resp.get_data()
            resp.response = _chunks(body)
        resp.automatically_set_content_length = False
        del resp.headers["Content-Length"]
        resp.headers["X-Content-Length"] = str(length)  # so the reader still shows download progress
        return resp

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
                "<h1>Lectio API</h1><p>El frontend no está compilado. En desarrollo abre "
                "<a href='http://localhost:5173'>http://localhost:5173</a> o ejecuta <code>npm run build</code>.</p>",
                200,
            )
        full = os.path.join(config.FRONTEND_DIST, path)
        if path and os.path.isfile(full):
            if path.startswith("assets/"):
                # Vite puts a content hash in every file name under assets/: a new build
                # means new names, so the browser can keep these for a year.
                resp = send_from_directory(config.FRONTEND_DIST, path, max_age=31536000)
                resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
                return resp
            if path != "index.html":
                return send_from_directory(config.FRONTEND_DIST, path)
        # index.html names the current assets: always ask the server whether it changed
        resp = send_from_directory(config.FRONTEND_DIST, "index.html")
        resp.headers["Cache-Control"] = "no-cache"
        return resp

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
