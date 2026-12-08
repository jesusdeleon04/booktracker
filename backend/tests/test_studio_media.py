"""Images and audio inside writings: marker lines, audio library, references, backup, frozen copies (offline)."""
import io
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest  # noqa: E402

import config  # noqa: E402
from services import studio_audio as audio_svc  # noqa: E402
from services import studio_blocks as blocks  # noqa: E402
from tests.test_social import ANA, BEA, app, befriend, c, data, me  # noqa: E402,F401
from tests.test_studio import PNG_1PX  # noqa: E402

TOK = "a" * 32
TOK2 = "b" * 32

MP3 = b"ID3\x04\x00\x00\x00\x00\x00\x00" + b"\x00" * 200
M4A = b"\x00\x00\x00\x20ftypM4A \x00\x00\x00\x00M4A mp42isom" + b"\x00" * 200
OGG = b"OggS\x00\x02" + b"\x00" * 200
WEBM = b"\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01" + b"\x00" * 200


@pytest.fixture()
def client():
    from app import create_app

    return create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "media.db")).test_client()


def d(resp, status=None):
    if status:
        assert resp.status_code == status, (resp.status_code, resp.get_json())
    return resp.get_json()["data"]


def up_audio(client, blob=MP3, name="voz.mp3", headers=None, **form):
    return client.post("/api/studio/audio", data={"file": (io.BytesIO(blob), name), **form}, content_type="multipart/form-data", headers=headers or {})


# ─── the format: old text and marker lines ───────────────────────────────────


def test_old_writings_without_markers_read_exactly_as_before():
    text = "Primera línea.\n\nSegunda [[no es un marcador]] línea."
    assert blocks.strip_media(text) == text
    assert blocks.parse_blocks(text) == [{"type": "text", "text": text}]
    assert blocks.count_words(text) == len(text.split())


def test_markers_are_lines_of_their_own_and_only_the_text_counts():
    text = f"Hola mundo.\n[[imagen:{TOK}|Mi abuela en el patio]]\nAdiós.\n  [[audio:{TOK2}|Canto]]  \n"
    assert blocks.parse_blocks(text) == [
        {"type": "text", "text": "Hola mundo."},
        {"type": "image", "token": TOK, "caption": "Mi abuela en el patio"},
        {"type": "text", "text": "Adiós."},
        {"type": "audio", "token": TOK2, "title": "Canto"},
    ]
    assert blocks.strip_media(text).split() == ["Hola", "mundo.", "Adiós."]
    assert blocks.count_words(text) == 3
    assert blocks.media_tokens(text) == [TOK, TOK2]
    assert blocks.media_tokens(text, "audio") == [TOK2]
    # a marker in the middle of a sentence, or with a bad token, is just text
    inline = f"mira [[imagen:{TOK}]] esto\n[[imagen:xyz]]"
    assert blocks.strip_media(inline) == inline


def test_counts_excerpt_and_resume_ignore_the_marker_lines(client):
    content = f"Tres palabras aquí.\n[[imagen:{TOK}|pie]]\n[[audio:{TOK2}]]\nfin"
    w = d(client.post("/api/studio/writings", json={"title": "x", "content": content}), 201)
    assert w["wordCount"] == 4 and w["charCount"] == len(blocks.strip_media(content))
    assert "[[" not in w["excerpt"]
    assert d(client.get(f"/api/studio/writings/{w['id']}"))["content"] == content  # the stored text is untouched
    client.patch(f"/api/studio/writings/{w['id']}", json={"content": content + " y más", "baseVersion": w["version"]})
    over = d(client.get("/api/studio"))
    assert "[[" not in (over["resume"] or {}).get("before", "")
    assert over["totals"]["words"] == 6


# ─── the audio library ───────────────────────────────────────────────────────


@pytest.mark.parametrize("blob,ext,mime", [(MP3, "mp3", "audio/mpeg"), (M4A, "m4a", "audio/mp4"), (OGG, "ogg", "audio/ogg"), (WEBM, "webm", "audio/webm")])
def test_valid_audio_by_its_bytes_and_it_plays_back(client, blob, ext, mime):
    r = up_audio(client, blob, name="sin_extension_correcta.bin", duration="12.5", title="Mi voz")
    row = d(r, 201)
    assert row["format"] == ext and row["mime"] == mime and row["duration"] == 12.5 and row["title"] == "Mi voz" and row["usedBy"] == 0
    played = client.get(row["url"])
    assert played.status_code == 200 and played.data == blob
    assert played.headers["Content-Type"].startswith(mime)
    assert played.headers["X-Content-Type-Options"] == "nosniff"
    ranged = client.get(row["url"], headers={"Range": "bytes=0-3"})
    assert ranged.status_code == 206 and ranged.data == blob[:4]


def test_invalid_audio_is_rejected_by_content_not_by_name(client):
    assert up_audio(client, b"MZ\x90\x00" + b"\x00" * 100, name="cancion.mp3").status_code == 415  # an executable renamed
    assert up_audio(client, PNG_1PX, name="foto.ogg").status_code == 415
    assert up_audio(client, b"", name="vacio.mp3").status_code == 400
    assert client.post("/api/studio/audio", data={}, content_type="multipart/form-data").status_code == 400
    assert d(client.get("/api/studio/audio")) == []


def test_size_and_duration_limits(client, monkeypatch):
    assert up_audio(client, MP3, duration="601").status_code == 422
    assert up_audio(client, MP3, duration="0").status_code == 422
    assert up_audio(client, MP3, duration="abc").status_code == 422
    assert up_audio(client, MP3, duration="600").status_code == 201
    monkeypatch.setattr(audio_svc, "MAX_AUDIO_BYTES", 1024)
    big = b"ID3" + b"\x00" * 4000
    r = up_audio(client, big)
    assert r.status_code == 413 and "máximo" in r.get_json()["error"]
    limits = d(client.get("/api/studio/audio/limits"))
    assert limits["maxSeconds"] == 600 and limits["formats"] == ["m4a", "mp3", "ogg", "webm"]


def test_the_same_audio_twice_is_one_file_on_disk(client):
    first = d(up_audio(client), 201)
    again = up_audio(client, name="otra.mp3")
    assert again.status_code == 200 and d(again)["id"] == first["id"] and d(again)["duplicate"]
    assert len(d(client.get("/api/studio/audio"))) == 1


def test_audio_bytes_are_never_in_the_database(client):
    from models import StudioAudio, db

    row = d(up_audio(client), 201)
    with client.application.app_context():
        r = db.session.get(StudioAudio, row["id"])
        assert r.storage_key and not hasattr(r, "data") and os.path.isfile(os.path.join(audio_svc.LOCAL_ROOT, *r.storage_key.split("/")))


# ─── references: what is still in use is not lost ────────────────────────────


def test_used_by_counts_writings_and_blocks_deleting_what_is_in_use(client):
    aud = d(up_audio(client), 201)
    img = d(client.post("/api/studio/images", data={"file": (io.BytesIO(PNG_1PX), "p.png")}, content_type="multipart/form-data"), 201)
    token_img = img["url"].rsplit("/", 1)[1]
    text = f"hola\n[[audio:{aud['token']}|voz]]\n[[imagen:{token_img}|foto]]"
    a = d(client.post("/api/studio/writings", json={"title": "A", "content": text}), 201)
    b = d(client.post("/api/studio/writings", json={"title": "B", "content": f"[[audio:{aud['token']}]]"}), 201)
    assert d(client.get("/api/studio/audio"))[0]["usedBy"] == 2
    assert d(client.get("/api/studio/images"))[0]["usedBy"] == 1
    r = client.delete(f"/api/studio/audio/{aud['id']}")
    assert r.status_code == 409 and r.get_json()["usedBy"] == 2
    assert client.delete(f"/api/studio/images/{img['id']}").status_code == 409
    # deleting a writing never deletes a medium: in the trash it may come back, so it still counts
    assert client.delete(f"/api/studio/writings/{a['id']}").status_code == 200
    assert d(client.get("/api/studio/audio"))[0]["usedBy"] == 2
    assert client.delete(f"/api/studio/trash/{a['id']}").status_code == 200
    assert d(client.get("/api/studio/audio"))[0]["usedBy"] == 1
    assert client.get(aud["url"]).status_code == 200
    assert d(client.get("/api/studio/images"))[0]["usedBy"] == 0
    assert client.delete(f"/api/studio/writings/{b['id']}").status_code == 200
    assert client.delete("/api/studio/trash").status_code == 200
    assert client.delete(f"/api/studio/audio/{aud['id']}").status_code == 200  # unused now
    assert client.get(aud["url"]).status_code == 404
    assert not os.path.isfile(os.path.join(audio_svc.LOCAL_ROOT, *aud["url"].split("/")[-1:]))


# ─── somebody else's media is "not found" ────────────────────────────────────


def test_other_accounts_get_404_and_audio_lives_in_the_owner_folder(app, c, monkeypatch):
    stored = {}

    class FakeStorage(audio_svc.LocalStorage):
        name = "fake"

        def put(self, key, src_path, mime):
            with open(src_path, "rb") as fh:
                stored[key] = fh.read()

        def delete(self, key):
            stored.pop(key, None)

        def exists(self, key):
            return key in stored

        def open_stream(self, key, range_header=None):
            class Up:
                status_code = 200
                headers = {"Content-Length": str(len(stored[key]))}
                content = stored[key]

                def iter_content(self, n):
                    yield stored[key]

            return Up()

    monkeypatch.setattr(audio_svc, "audio_storage_for", lambda token=None: FakeStorage())
    client = app.test_client()
    ana, bea = {"Authorization": f"Bearer {ANA}"}, {"Authorization": f"Bearer {BEA}"}
    row = d(up_audio(client, headers=ana), 201)
    assert [k.split("/")[0] for k in stored] == ["aaaaaaaa-0000-0000-0000-000000000001"]  # folder = auth.uid() for the bucket policy
    assert client.get(row["url"], headers=ana).status_code == 200
    assert client.get(row["url"], headers=bea).status_code == 404
    assert client.get(row["url"]).status_code == 401  # no session
    assert client.delete(f"/api/studio/audio/{row['id']}", headers=bea).status_code == 404
    assert d(client.get("/api/studio/audio", headers=bea)) == []
    # Bea uploading the very same bytes gets her own copy in her own folder
    own = d(up_audio(client, headers=bea), 201)
    assert own["token"] != row["token"] and len(stored) == 2
    assert client.get(row["url"].replace(row["token"], own["token"]), headers=ana).status_code == 404


def test_a_refused_upload_to_the_bucket_says_why_and_leaves_nothing(app, monkeypatch):
    from services.book_files import StorageError

    class Refusing(audio_svc.LocalStorage):
        def put(self, key, src_path, mime):
            raise StorageError(503, "El bucket «studio-audio» no existe en Supabase. Aplica la migración 20261207120000_studio_audio.sql.")

    monkeypatch.setattr(audio_svc, "audio_storage_for", lambda token=None: Refusing())
    client = app.test_client()
    r = up_audio(client, headers={"Authorization": f"Bearer {ANA}"})
    assert r.status_code == 503 and "studio-audio" in r.get_json()["error"]
    assert d(client.get("/api/studio/audio", headers={"Authorization": f"Bearer {ANA}"})) == []


# ─── backup ──────────────────────────────────────────────────────────────────


def test_backup_round_trip_remaps_tokens_inside_the_writings(client):
    aud = d(up_audio(client, duration="3"), 201)
    img = d(client.post("/api/studio/images", data={"file": (io.BytesIO(PNG_1PX), "p.png")}, content_type="multipart/form-data"), 201)
    tok_img = img["url"].rsplit("/", 1)[1]
    text = f"Era de noche.\n[[imagen:{tok_img}|foto]]\n[[audio:{aud['token']}|voz]]\nFin."
    d(client.post("/api/studio/writings", json={"title": "Con medios", "content": text}), 201)
    size = d(client.get("/api/studio/media-size"))
    assert size["audio"] == len(MP3) and size["images"] == len(PNG_1PX) and size["estimatedBackup"] > size["audio"]

    light = d(client.get("/api/export"))["studio"]
    assert light["audios"][0]["token"] == aud["token"] and "data" not in light["audios"][0] and light["images"] == []
    full = d(client.get("/api/export?images=1&audio=1"))
    assert full["studio"]["audios"][0]["data"] and full["studio"]["images"][0]["token"] == tok_img

    # a brand-new account restores it: markers must point at the NEW tokens
    from app import create_app

    fresh = create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "restore.db")).test_client()
    assert fresh.post("/api/import", json=full).status_code == 200
    w = d(fresh.get("/api/studio"))["writings"][0]
    content = d(fresh.get(f"/api/studio/writings/{w['id']}"))["content"]
    new_tokens = blocks.media_tokens(content)
    assert len(new_tokens) == 2 and tok_img not in new_tokens and aud["token"] not in new_tokens
    assert w["wordCount"] == 4  # Era de noche. Fin.
    audios = d(fresh.get("/api/studio/audio"))
    assert [a["token"] for a in audios] == [new_tokens[1]] and audios[0]["usedBy"] == 1
    assert fresh.get(audios[0]["url"]).data == MP3
    imgs = d(fresh.get("/api/studio/images"))
    assert imgs[0]["url"].endswith(new_tokens[0]) and imgs[0]["usedBy"] == 1


def test_backup_without_media_keeps_the_text_and_the_markers(client):
    aud = d(up_audio(client), 201)
    d(client.post("/api/studio/writings", json={"title": "t", "content": f"a\n[[audio:{aud['token']}]]\nb"}), 201)
    light = d(client.get("/api/export"))
    from app import create_app

    fresh = create_app("sqlite:///" + os.path.join(tempfile.mkdtemp(), "light.db")).test_client()
    assert fresh.post("/api/import", json=light).status_code == 200
    w = d(fresh.get("/api/studio"))["writings"][0]
    assert f"[[audio:{aud['token']}]]" in d(fresh.get(f"/api/studio/writings/{w['id']}"))["content"]  # dangling, but never lost


# ─── frozen copies (publications and letters) ───────────────────────────────


def test_publications_and_letters_freeze_only_the_text(c, app):
    from tests.test_social import writing

    befriend(c, ANA, BEA)
    text = f"Querida Bea,\n[[imagen:{TOK}|foto]]\nte escribo.\n[[audio:{TOK2}|voz]]"
    w = writing(c, ANA, "Con medios", text)
    pub = data(c.post(ANA, "/api/publications", json={"writingId": w["id"], "audience": "friends", "clientKey": "p1"}), 201)
    full = data(c.get(BEA, f"/api/publications/{pub['id']}"))
    assert "[[" not in full["content"] and full["wordCount"] == 4 and full["content"].strip() == "Querida Bea,\nte escribo."
    # editing only the media of the original is not a pending change
    mine = data(c.get(ANA, f"/api/publications/{pub['id']}"))
    assert not mine.get("hasPendingChanges")
    # the same text with media still publishes and refreshes
    c.patch(ANA, f"/api/studio/writings/{w['id']}", json={"content": text + "\n[[audio:" + "c" * 32 + "]]", "baseVersion": w["version"]})
    assert not data(c.get(ANA, f"/api/publications/{pub['id']}")).get("hasPendingChanges")
    letter = data(c.post(ANA, "/api/letters", json={"writingId": w["id"], "recipients": [me(c, BEA)["id"]], "clientKey": "k1"}), 201)
    got = data(c.get(BEA, f"/api/letters/{letter['id']}"))
    assert "[[" not in got["content"] and got["words"] == 4


def test_a_writing_made_only_of_media_cannot_be_published_blank(c):
    from tests.test_social import writing

    w = writing(c, ANA, "Solo foto", f"[[imagen:{TOK}]]")
    assert c.post(ANA, "/api/publications", json={"writingId": w["id"], "audience": "friends", "clientKey": "p2"}).status_code == 400


def test_the_room_the_editor_reserves_under_a_marker_goes_with_it():
    room = "\n" * 5
    assert blocks.strip_media(f"A\n[[imagen:{TOK}]]{room}B") == "A\n\nB"  # one paragraph break is kept
    assert blocks.strip_media(f"A\n[[imagen:{TOK}]]{room}") == "A"
    assert blocks.strip_media(f"[[audio:{TOK2}|x]]\nB") == "B"
    assert blocks.count_words(f"A\n[[imagen:{TOK}]]{room}B") == 2
    assert [b["type"] for b in blocks.parse_blocks(f"A\n[[imagen:{TOK}]]{room}B")] == ["text", "image", "text"]
