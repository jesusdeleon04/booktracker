"""Why an upload can fail in the hosted app, and that the reader is told the real cause.

Each test reproduces one cause with a temporary database and a fake Supabase Storage
(no network, no real keys): missing bucket, refused policy, expired session, unreachable
storage, a server that predates the feature (405), a body over the limit, an account
without a Supabase uid, and a database failure after the bytes were stored.
"""
import io
import os
import tempfile

import pytest
import requests

import config
from models import BookFile, db
from services import auth
from services import book_files as svc

from test_book_files import make_epub, make_pdf, up

ANA = {"Authorization": "Bearer tok-ana"}
SECRET = "sb_publishable_not_a_real_key"
UID = "11111111-1111-1111-1111-111111111111"


class Reply:
    def __init__(self, status, body=""):
        self.status_code, self.text = status, body


@pytest.fixture()
def hosted(monkeypatch):
    """Multi-user mode with the REAL SupabaseStorage class talking to a scripted fake."""
    from app import create_app

    monkeypatch.setattr(config, "AUTH_REQUIRED", True)
    monkeypatch.setattr(config, "SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setattr(config, "SUPABASE_PUBLISHABLE_KEY", SECRET)
    monkeypatch.setattr(auth, "verify", lambda t: {"uid": UID, "email": "a@x.org", "name": "Ana"} if t == "tok-ana" else None)
    calls = {"post": [], "delete": []}
    script = {"post": Reply(200, "{}")}

    def post(url, data=None, headers=None, timeout=None):
        calls["post"].append((url, dict(headers or {})))
        result = script["post"]
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(svc.requests, "post", post)
    monkeypatch.setattr(svc.requests, "delete", lambda url, headers=None, timeout=None: calls["delete"].append(url) or Reply(200))
    app = create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "hosted.db"))
    return app, app.test_client(), script, calls


def error(resp):
    return resp.get_json()["error"]


def test_success_sends_the_readers_own_token_to_the_users_folder(hosted):
    _, client, _, calls = hosted
    r = up(client, make_epub(), headers=ANA)
    assert r.status_code == 201
    url, headers = calls["post"][0]
    assert url.startswith(f"https://example.supabase.co/storage/v1/object/book-files/{UID}/") and url.endswith(".epub")
    assert headers["Authorization"] == "Bearer tok-ana" and headers["Content-Type"] == "application/epub+zip"


def test_missing_bucket_is_named_not_a_bare_502(hosted):
    _, client, script, _ = hosted
    script["post"] = Reply(404, '{"statusCode":"404","error":"Bucket not found","message":"Bucket not found"}')
    r = up(client, make_epub(), headers=ANA)
    assert r.status_code == 503
    assert "book-files" in error(r) and "20261206120000_book_files.sql" in error(r)
    assert client.get("/api/books", headers=ANA).get_json()["data"] == []  # nothing half-created


def test_refused_policy_says_which_policies(hosted):
    _, client, script, _ = hosted
    script["post"] = Reply(403, '{"statusCode":"403","error":"Unauthorized","message":"new row violates row-level security policy"}')
    r = up(client, make_epub(), headers=ANA)
    assert r.status_code == 403 and "políticas" in error(r)


def test_expired_session_asks_to_sign_in_again(hosted):
    _, client, script, _ = hosted
    script["post"] = Reply(400, '{"statusCode":"403","error":"Unauthorized","message":"jwt expired"}')
    r = up(client, make_epub(), headers=ANA)
    assert r.status_code == 401 and "sesión" in error(r)


def test_bucket_limits_are_explained(hosted):
    _, client, script, _ = hosted
    script["post"] = Reply(413, '{"message":"The object exceeded the maximum allowed size"}')
    assert up(client, make_epub(), headers=ANA).status_code == 413
    script["post"] = Reply(415, '{"message":"mime type application/x not supported"}')
    r = up(client, make_pdf(), headers=ANA)
    assert r.status_code == 415 and "tipo" in error(r)


def test_unreachable_storage_and_timeouts(hosted):
    _, client, script, _ = hosted
    script["post"] = requests.ConnectionError("boom: https://example.supabase.co secret-detail")
    r = up(client, make_epub(), headers=ANA)
    assert r.status_code == 503 and "Supabase" in error(r) and "secret-detail" not in error(r)
    script["post"] = requests.Timeout("slow")
    assert up(client, make_pdf(), headers=ANA).status_code == 504


def test_unknown_storage_errors_keep_the_status_and_leak_nothing(hosted):
    _, client, script, _ = hosted
    script["post"] = Reply(500, '{"message":"internal"}')
    r = up(client, make_epub(), headers=ANA)
    assert r.status_code == 502 and "500" in error(r)
    assert SECRET not in r.get_data(as_text=True) and "tok-ana" not in r.get_data(as_text=True)


def test_missing_supabase_configuration_is_reported(hosted, monkeypatch):
    _, client, _, _ = hosted
    monkeypatch.setattr(config, "SUPABASE_PUBLISHABLE_KEY", "")
    r = up(client, make_epub(), headers=ANA)
    assert r.status_code == 503 and "SUPABASE" in error(r)


def test_an_account_without_a_supabase_uid_is_told_to_sign_in_again(hosted):
    from types import SimpleNamespace

    from routes import book_files as routes

    with pytest.raises(svc.StorageError) as caught:
        routes._owner(SimpleNamespace(id=1, supabase_uid=None))
    assert caught.value.status == 409 and "Cierra sesión" in caught.value.message


def test_a_server_that_predates_uploads_explains_the_405(hosted):
    _, client, _, _ = hosted
    r = client.post("/api/books/upload-nope", data={}, headers=ANA)
    assert r.status_code in (404, 405)
    r = client.post("/api/books", data={}, headers=ANA)  # a real route that does not take this method
    if r.status_code == 405:
        assert "reinicia" in error(r) and "The method is not allowed" not in error(r)
    r = client.put("/api/config", headers=ANA)
    assert r.status_code == 405 and "reinicia" in error(r)


def test_a_body_over_the_limit_names_the_limit(hosted, monkeypatch):
    _, client, _, _ = hosted
    monkeypatch.setattr(svc, "MAX_UPLOAD_BYTES", 1024)
    big = make_pdf(b"0" * (6 * 1024 * 1024))
    r = up(client, big, name="grande.pdf", headers=ANA)
    assert r.status_code == 413 and "MB" in error(r)


def test_a_database_failure_does_not_leave_the_bytes_in_the_bucket(hosted, monkeypatch):
    app, client, _, calls = hosted
    assert client.get("/api/books", headers=ANA).status_code == 200  # the account exists before the failure
    real_commit = db.session.commit

    def boom():
        raise RuntimeError("db down")

    monkeypatch.setattr(db.session, "commit", boom)
    app.config["PROPAGATE_EXCEPTIONS"] = False
    r = up(client, make_epub(), headers=ANA)
    monkeypatch.setattr(db.session, "commit", real_commit)
    assert r.status_code == 500
    assert len(calls["post"]) == 1 and len(calls["delete"]) == 1  # stored, then removed again
    assert calls["delete"][0] == calls["post"][0][0]
