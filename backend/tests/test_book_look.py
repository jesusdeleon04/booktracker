"""Personalising a book's look: spine colour, cover image, ink and crop (offline, temporary database).

No migration is involved: colour = studio_categories.color, image = studio_books.cover_image_id,
the rest = studio_books.extra["look"]."""
import io
import json

import config
from tests.test_book_tertulia import _env, category, make_book, publish  # noqa: F401  (the fixture is autouse)
from tests.test_social import ANA, BEA, CARO, app, befriend, c, data  # noqa: F401
from tests.test_studio import PNG_1PX


def look_url(book):
    return f"/api/studio/books/{book}/look"


def shelf(c, tok=ANA):
    return {b["id"]: b for b in data(c.get(tok, "/api/studio"))["books"]}


def upload(c, tok, blob=PNG_1PX, name="a.png"):
    return data(c.post(tok, "/api/studio/images", data={"file": (io.BytesIO(blob), name)}, content_type="multipart/form-data"), 201)


def big_png(w=300, h=450):
    from PIL import Image

    img = Image.new("RGB", (w, h))
    px = img.load()
    for x in range(w):
        for y in range(h):
            px[x, y] = ((x * 7) % 256, (y * 5) % 256, (x + y) % 256)
    out = io.BytesIO()
    img.save(out, "PNG")
    return out.getvalue()


def test_default_look_then_a_custom_colour_that_the_shelf_shows(c):
    cat = category(c, ANA)
    entry = shelf(c)[cat]
    assert entry["color"] == "#B07A9E" and entry["look"] == {"text": "auto", "crop": {"x": 0.5, "y": 0.5}}
    r = data(c.patch(ANA, look_url(cat), json={"color": "#336699", "text": "light"}))
    assert r["color"] == "#336699" and r["defaultColor"] == "#B07A9E" and r["text"] == "light"
    assert shelf(c)[cat]["color"] == "#336699" and shelf(c)[cat]["look"]["text"] == "light"
    # the overview's categories (BookManager reads these) say the same
    assert {x["id"]: x["color"] for x in data(c.get(ANA, "/api/studio"))["categories"]}[cat] == "#336699"


def test_bad_values_are_refused_without_changing_anything(c):
    cat = category(c, ANA)
    for bad in ({"color": "red"}, {"color": "#12"}, {"color": 5}, {"text": "blue"}, {"crop": {"x": 2, "y": 0}}, {"crop": "x"}):
        assert c.patch(ANA, look_url(cat), json=bad).status_code == 400, bad
    assert shelf(c)[cat]["color"] == "#B07A9E"
    assert c.patch(ANA, look_url(99999), json={"color": "#336699"}).status_code == 404


def test_reset_goes_back_to_the_default_colour_and_clears_the_rest(c):
    cat = category(c, ANA)
    img = upload(c, ANA)
    data(c.patch(ANA, look_url(cat), json={"color": "#112233", "text": "dark", "crop": {"x": 0.2, "y": 0.9}, "coverImageId": img["id"]}))
    r = data(c.patch(ANA, look_url(cat), json={"reset": True}))
    assert r["color"] == "#B07A9E" and r["text"] == "auto" and r["crop"] == {"x": 0.5, "y": 0.5} and r["cover"] is None
    # a second customisation after a reset still comes back to the same default
    data(c.patch(ANA, look_url(cat), json={"color": "#445566"}))
    assert data(c.patch(ANA, look_url(cat), json={"reset": True}))["color"] == "#B07A9E"


def test_cover_image_present_absent_and_foreign(c):
    cat = category(c, ANA)
    assert data(c.get(ANA, look_url(cat)))["cover"] is None
    mine, theirs = upload(c, ANA), upload(c, CARO)
    r = data(c.patch(ANA, look_url(cat), json={"coverImageId": mine["id"]}))
    assert r["coverImageId"] == mine["id"] and r["cover"]["url"] == f"/api/studio/media/{mine['token']}"
    assert shelf(c)[cat]["cover"]["url"] == r["cover"]["url"]
    assert c.patch(ANA, look_url(cat), json={"coverImageId": theirs["id"]}).status_code == 400  # somebody else's image
    assert c.patch(ANA, look_url(cat), json={"coverImageId": 99999}).status_code == 400
    assert shelf(c)[cat]["cover"] is not None  # a refused change leaves it alone
    assert data(c.patch(ANA, look_url(cat), json={"coverImageId": None}))["cover"] is None


def test_an_image_is_checked_by_its_content_and_by_size(c):
    fake = c.post(ANA, "/api/studio/images", data={"file": (io.BytesIO(b"<svg onload=alert(1)></svg>"), "x.png")}, content_type="multipart/form-data")
    assert fake.status_code == 415  # the name says png, the bytes say otherwise
    huge = b"\x89PNG\r\n\x1a\n" + b"\0" * (12 * 1024 * 1024 + 10)
    assert c.post(ANA, "/api/studio/images", data={"file": (io.BytesIO(huge), "h.png")}, content_type="multipart/form-data").status_code == 413


def test_customising_before_the_sheet_exists_creates_it_without_losing_anything(c):
    cat = category(c, ANA)
    sheet = data(c.get(ANA, f"/api/studio/books/{cat}"))
    assert sheet["saved"] is False and sheet["version"] == 0
    data(c.patch(ANA, look_url(cat), json={"text": "dark"}))
    sheet = data(c.get(ANA, f"/api/studio/books/{cat}"))
    assert sheet["saved"] is True and sheet["version"] == 0 and sheet["title"] == "Poesía"  # defaults from the name
    # a page that loaded the sheet before the look was set can still save it
    saved = data(c.put(ANA, f"/api/studio/books/{cat}", json={"baseVersion": 0, "title": "Mi poemario"}))
    assert saved["title"] == "Mi poemario" and saved["version"] == 1
    assert saved["extra"]["look"]["text"] == "dark"  # the look survives a sheet save


def test_other_keys_of_extra_are_kept_as_they_are(c):
    cat = category(c, ANA)
    data(c.put(ANA, f"/api/studio/books/{cat}", json={"baseVersion": 0, "extra": {"diseno": {"margen": 3}, "futuro": [1, 2]}}))
    data(c.patch(ANA, look_url(cat), json={"color": "#ABCDEF", "text": "light"}))
    extra = data(c.get(ANA, f"/api/studio/books/{cat}"))["extra"]
    assert extra["diseno"] == {"margen": 3} and extra["futuro"] == [1, 2]
    assert extra["look"]["text"] == "light"
    data(c.patch(ANA, look_url(cat), json={"reset": True}))
    extra = data(c.get(ANA, f"/api/studio/books/{cat}"))["extra"]
    assert extra["diseno"] == {"margen": 3} and "look" not in extra  # reset removes only its own key


def test_the_twin_route_under_categories_does_the_same(c):
    cat = category(c, ANA)
    r = data(c.patch(ANA, f"/api/studio/categories/{cat}/look", json={"color": "#ABCDEF"}))
    assert r["color"] == "#ABCDEF"
    assert data(c.get(ANA, look_url(cat)))["color"] == "#ABCDEF"


def test_thumbnails_are_small_made_on_the_fly_and_never_stored(c):
    from models import StudioImage
    from services import thumbs

    original = big_png()
    img = upload(c, ANA, original)
    url = f"/api/studio/media/{img['token']}"
    full = c.get(ANA, url)
    small = c.get(ANA, url + "?w=96")
    mid = c.get(ANA, url + "?w=200")
    assert small.status_code == 200 and mid.status_code == 200
    assert len(small.data) < len(full.data) and len(small.data) < len(mid.data)
    assert "immutable" in small.headers["Cache-Control"] and small.headers["Cache-Control"].startswith("private")
    from PIL import Image

    assert max(Image.open(io.BytesIO(small.data)).size) <= 96
    assert max(Image.open(io.BytesIO(mid.data)).size) <= 240  # 200 rounds up to the next allowed size
    assert max(Image.open(io.BytesIO(c.get(ANA, url + "?w=99999").data)).size) <= 480  # bounded
    assert c.get(ANA, url + "?w=abc").data == full.data  # not a number: the image as it is
    assert thumbs.allowed_size("0") == 96 and thumbs.allowed_size(None) is None
    assert c.get(ANA, "/api/studio/media/" + "0" * 32 + "?w=96").status_code == 404
    from app import app as _unused  # noqa: F401  (the import above must not touch a real database)


def test_thumbnail_refuses_an_image_too_large_to_decode_safely(c, monkeypatch):
    from services import thumbs

    img = upload(c, ANA, big_png(40, 40))
    monkeypatch.setattr(thumbs.Image, "MAX_IMAGE_PIXELS", 100)  # pretend 40x40 is a pixel bomb
    thumbs._CACHE.clear()
    assert c.get(ANA, f"/api/studio/media/{img['token']}?w=96").status_code == 422


def test_a_frozen_copy_keeps_the_cover_and_only_friends_can_see_it(c):
    befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA, with_media=False)
    img = upload(c, ANA, big_png(120, 180))
    data(c.patch(ANA, look_url(cat), json={"coverImageId": img["id"], "color": "#445566"}))
    pb = data(publish(c, ANA, cat), 201)
    base = f"/api/book-publications/{pb['id']}"
    read = data(c.get(BEA, base + "/read"))
    cover = read["front"]["cover"]["url"]
    assert cover.endswith("/cover") and c.get(BEA, cover).status_code == 200
    assert c.get(CARO, cover).status_code == 404  # a stranger gets nothing
    assert c.get(BEA, cover).data == c.get(ANA, f"/api/studio/media/{img['token']}").data  # the copy carries the same bytes
    # changing or removing the cover of the original does not change the copy
    data(c.patch(ANA, look_url(cat), json={"coverImageId": None}))
    assert c.get(BEA, cover).status_code == 200 and data(c.get(BEA, base + "/read"))["front"]["cover"]


def test_nothing_here_writes_outside_a_temporary_database():
    from scripts import review_guard  # noqa: F401 (the guard module itself)

    assert config.DATABASE_URL.startswith("sqlite:///")
    assert "booktracker-tests-" in config.DATABASE_URL.replace("\\", "/") or "tmp" in config.DATABASE_URL.lower() or "temp" in config.DATABASE_URL.lower()
    assert not review_guard.looks_hosted(config.DATABASE_URL)


def test_a_frozen_copy_keeps_the_spine_look_and_old_copies_have_none(c):
    befriend(c, ANA, BEA)
    cat, _, _ = make_book(c, ANA, with_media=False)
    data(c.patch(ANA, look_url(cat), json={"color": "#445566", "text": "light", "crop": {"x": 0.2, "y": 0.8}}))
    pb = data(publish(c, ANA, cat), 201)
    read = data(c.get(BEA, f"/api/book-publications/{pb['id']}/read"))
    assert read["look"] == {"color": "#445566", "text": "light", "crop": {"x": 0.2, "y": 0.8}}
    # editing the original afterwards does not touch the copy
    data(c.patch(ANA, look_url(cat), json={"color": "#112233"}))
    assert data(c.get(BEA, f"/api/book-publications/{pb['id']}/read"))["look"]["color"] == "#445566"
    # a copy made before the column existed (look NULL) or with junk reads as «no look»
    from services import book_copies
    from social_models import BookCopy

    class Old:  # noqa: D401
        look = None

    assert book_copies._look_value(Old) is None
    from services import book_look
    assert book_look.clean(None) is None and book_look.clean({"color": "red"}) is None
    assert book_look.clean({"color": "#aabbcc", "crop": {"x": "zz"}})["crop"] == {"x": 0.5, "y": 0.5}
    assert BookCopy.__table__.c.look.nullable
