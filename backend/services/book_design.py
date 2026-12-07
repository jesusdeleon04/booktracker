"""How a book is set on paper (`studio_books.extra["design"]`): page size, margins, fonts and typographic
choices. The ids are the ones of frontend/src/lib/print/design.js; anything unknown is refused, and every
other key of `extra` is left exactly as it was."""
import json
from datetime import datetime

from models import db
from services.book_look import _ensure_sheet, _json_dict

TRIMS = ("a5", "5x8", "5.25x8", "5.5x8.5", "6x9", "6.14x9.21")
MARGINS = ("narrow", "normal", "wide")
FONTS = ("eb", "cormorant", "sans", "courier")
SIZES = (10, 11, 12, 13)
LEADINGS = ("tight", "normal", "airy")
SEPARATORS = ("asterism", "ornament", "rule", "space")
COVERS = ("classic", "modern", "typed")
NUMBERINGS = ("arabic", "roman", "none")  # empty = the edition's own
COLUMNS = (1, 2)  # PDF and DOCX; an e-book always reads in one
CHOICES = {"trim": TRIMS, "margins": MARGINS, "bodyFont": FONTS, "titleFont": FONTS, "size": SIZES,
           "leading": LEADINGS, "separator": SEPARATORS, "cover": COVERS, "columns": COLUMNS, "numbering": NUMBERINGS}
FLAGS = ("justify", "indent", "dropcap")
TEXTS = {"backText": 1200, "aboutText": 600, "headerText": 120, "footerText": 120}


class DesignError(ValueError):
    pass


def read(row):
    """The saved choices that are still valid (a value written by a newer version is ignored)."""
    saved = _json_dict(row.extra).get("design") if row else None
    if not isinstance(saved, dict):
        return {}
    out = {k: saved[k] for k, allowed in CHOICES.items() if saved.get(k) in allowed}
    out.update({k: saved[k] for k in FLAGS if isinstance(saved.get(k), bool)})
    out.update({k: saved[k][:limit] for k, limit in TEXTS.items() if isinstance(saved.get(k), str) and saved[k]})
    return out


def apply(user, category, data):
    """Partial change: only the keys sent. `None` (or "") goes back to the edition's default;
    {"reset": true} forgets every choice but the two texts."""
    if not isinstance(data, dict):
        raise DesignError("El diseño del libro no es válido.")
    row = _ensure_sheet(user, category)
    extra = _json_dict(row.extra)
    design = extra.get("design") if isinstance(extra.get("design"), dict) else {}
    if data.get("reset"):
        design = {k: v for k, v in design.items() if k in TEXTS}
    for key, value in data.items():
        if key == "reset":
            continue
        if key in TEXTS:
            if value is not None and not isinstance(value, str):
                raise DesignError("El texto no es válido.")
            value = (value or "").replace("\r\n", "\n").strip()[: TEXTS[key]]
        elif key in CHOICES:
            if value not in (None, "") and (isinstance(value, bool) or value not in CHOICES[key]):
                raise DesignError("Esa opción de diseño no existe.")
        elif key in FLAGS:
            if value is not None and not isinstance(value, bool):
                raise DesignError("Esa opción de diseño no es válida.")
        else:
            raise DesignError("Esa opción de diseño no existe.")
        if value in (None, ""):
            design.pop(key, None)
        else:
            design[key] = value
    if design:
        extra["design"] = design
    else:
        extra.pop("design", None)
    row.extra = json.dumps(extra, ensure_ascii=False)[:20000] if extra else None
    row.updated_at = datetime.utcnow()
    db.session.commit()
    return read(row)
