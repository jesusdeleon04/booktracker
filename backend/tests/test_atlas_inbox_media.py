from tests.test_atlas_api import ANA, app, base, book, c, data, err  # noqa: F401


def test_long_note_is_kept_whole(c, book):  # noqa: F811
    text = "el ritual que hace el caminante antes de dormir " * 20 + "\nsegunda línea"
    note = data(c.post(ANA, base(book) + "/inbox", json={"text": text}), 201)
    assert note["notes"] == text.strip() and len(note["name"]) <= 81 and note["name"].endswith("…")
    short = data(c.post(ANA, base(book) + "/inbox", json={"text": "una idea"}), 201)
    assert short["name"] == "una idea" and not short["notes"]


def test_attachments_must_be_yours(c, book):  # noqa: F811
    err(c.post(ANA, base(book) + "/inbox", json={"text": "x", "attachments": [{"type": "imagen", "token": "a" * 32}]}), 400)
    err(c.post(ANA, base(book) + "/inbox", json={"text": ""}), 400)
