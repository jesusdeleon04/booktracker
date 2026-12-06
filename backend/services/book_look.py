"""How a book looks on the shelf: spine colour, cover image and the small settings between them.

No new columns: the colour is the book's own (`studio_categories.color`), the image is the sheet's
`cover_image_id`, and the rest lives in `studio_books.extra["look"]` (unknown keys are kept as they are).
A sheet that does not exist yet is created, empty and at version 0, so the first real save still matches.
"""
import json
import re
from datetime import datetime

from models import StudioBook, StudioCategory, StudioImage, db

HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
TEXTS = ("auto", "light", "dark")
DEFAULT_COLOR = "#8C7964"

# What a book was painted when the app made it; «Restablecer» goes back to this when we do not know better.
FACTORY_COLORS = {
    "poesía": "#B07A9E", "pensamientos": "#93ABD4", "reflexiones": "#A1B47F", "relatos": "#E9A34F",
    "cuentos": "#D4693F", "ensayos": "#C4B19A", "cartas": "#D8B46E", "diario": "#7FB0A8", "ideas": "#F2C14E",
    "otros": "#8C7964",
}


class LookError(ValueError):
    pass


def _json_dict(text):
    try:
        value = json.loads(text) if text else {}
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def _unit(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise LookError("La posición del recorte no es válida.") from None
    if not 0 <= number <= 1:
        raise LookError("La posición del recorte debe estar entre 0 y 1.")
    return round(number, 3)


def read(row):
    """The saved settings of a sheet: {text, crop}. Always complete, never raises."""
    look = _json_dict(row.extra).get("look") if row else None
    look = look if isinstance(look, dict) else {}
    crop = look.get("crop") if isinstance(look.get("crop"), dict) else {}
    return {
        "text": look.get("text") if look.get("text") in TEXTS else "auto",
        "crop": {"x": crop.get("x", 0.5), "y": crop.get("y", 0.5)},
    }


def _safe_unit(value):
    try:
        return _unit(value)
    except LookError:
        return 0.5


def snapshot(user, category):
    """What a frozen copy keeps of the look: {color, text, crop}. The picture travels as the copy's own cover."""
    row = StudioBook.query.filter_by(user_id=user.id, category_id=category.id).first()
    return {"color": category.color or DEFAULT_COLOR, **read(row)}


def clean(value):
    """A stored look made safe to show: None when there is nothing usable (old copies), never raises."""
    if not isinstance(value, dict):
        return None
    color = value.get("color")
    if not (isinstance(color, str) and HEX_RE.match(color)):
        return None
    crop = value.get("crop") if isinstance(value.get("crop"), dict) else {}
    return {
        "color": color,
        "text": value.get("text") if value.get("text") in TEXTS else "auto",
        "crop": {"x": _safe_unit(crop.get("x")), "y": _safe_unit(crop.get("y"))},
    }


def default_color(category, row=None):
    saved = _json_dict(row.extra).get("look") if row else None
    base = saved.get("base") if isinstance(saved, dict) else None
    if isinstance(base, str) and HEX_RE.match(base):
        return base
    return FACTORY_COLORS.get((category.name or "").strip().lower(), DEFAULT_COLOR)


def _ensure_sheet(user, category):
    row = StudioBook.query.filter_by(user_id=user.id, category_id=category.id).first()
    if row is None:
        row = StudioBook(user_id=user.id, category_id=category.id, version=0, chapters="[]")
        db.session.add(row)
        db.session.flush()
    return row


def apply(user, category, data):
    """Change the look from a partial payload; returns (payload, cover_changed).

    Keys: color, text ('auto'|'light'|'dark'), crop {x, y}, coverImageId (id | null), reset (true)."""
    from routes.studio import _valid_image  # same ownership rule as every other cover

    if not isinstance(data, dict):
        raise LookError("Los ajustes de portada no son válidos.")
    row = _ensure_sheet(user, category)
    extra = _json_dict(row.extra)
    look = extra.get("look") if isinstance(extra.get("look"), dict) else {}
    cover_changed = False

    if data.get("reset"):
        category.color = default_color(category, row)
        look = {}  # the colour is back to its base, so the base note goes too
        if row.cover_image_id:
            row.cover_image_id = None
            cover_changed = True
    else:
        if "color" in data:
            color = data.get("color")
            if not isinstance(color, str) or not HEX_RE.match(color):
                raise LookError("El color debe ser un valor como #B07A9E.")
            if "base" not in look:  # remember what it was, so «Restablecer» can come back to it
                look["base"] = category.color if category.color and HEX_RE.match(category.color) else default_color(category, row)
            category.color = color.upper()
        if "text" in data:
            if data["text"] not in TEXTS:
                raise LookError("El color del texto debe ser auto, light o dark.")
            look["text"] = data["text"]
        if "crop" in data:
            crop = data.get("crop")
            if not isinstance(crop, dict):
                raise LookError("La posición del recorte no es válida.")
            look["crop"] = {"x": _unit(crop.get("x", 0.5)), "y": _unit(crop.get("y", 0.5))}
        if "coverImageId" in data:
            wanted = data.get("coverImageId")
            if wanted in (None, "", 0):
                new_id = None
            else:
                img = _valid_image(user, wanted)
                if not img:
                    raise LookError("La portada elegida no es una de tus imágenes.")
                new_id = img.id
            if new_id != row.cover_image_id:
                row.cover_image_id = new_id
                cover_changed = True

    if look:
        extra["look"] = look
    else:
        extra.pop("look", None)
    row.extra = json.dumps(extra, ensure_ascii=False)[:20000] if extra else None
    row.updated_at = datetime.utcnow()
    db.session.commit()
    return payload(category, row), cover_changed


def payload(category, row):
    cover = db.session.get(StudioImage, row.cover_image_id) if row and row.cover_image_id else None
    return {
        "bookId": category.id,
        "color": category.color or DEFAULT_COLOR,
        "defaultColor": default_color(category, row),
        "coverImageId": cover.id if cover else None,
        "cover": {"id": cover.id, "url": f"/api/studio/media/{cover.token}"} if cover else None,
        **read(row),
    }


def get(user, category):
    row = StudioBook.query.filter_by(user_id=user.id, category_id=category.id).first()
    return payload(category, row)
