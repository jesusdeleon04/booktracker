"""The data of a book that is not its text (`studio_books.extra["meta"]`): description, tags and the people
who worked on it. They travel in the EPUB, the PDF, the DOCX and the frozen copies."""
import json
from datetime import datetime

from models import db
from services.book_look import _ensure_sheet, _json_dict

# role id -> (what the app calls it, MARC relator code for the EPUB)
ROLES = {"illustration": ("Ilustración", "ill"), "translation": ("Traducción", "trl"), "editing": ("Edición", "edt"),
         "foreword": ("Prólogo", "aui"), "proofreading": ("Corrección", "pfr"), "other": ("Colaboración", "oth")}
MAX_DESCRIPTION, MAX_TAGS, MAX_TAG, MAX_PEOPLE, MAX_NAME = 1000, 12, 40, 20, 120


class MetaError(ValueError):
    pass


def _clean(raw):
    out = {}
    description = str(raw.get("description") or "").replace("\r\n", "\n").strip()[:MAX_DESCRIPTION]
    if description:
        out["description"] = description
    tags, seen = [], set()
    for t in raw.get("tags") or []:
        t = " ".join(str(t or "").split())[:MAX_TAG]
        if t and t.lower() not in seen:
            seen.add(t.lower())
            tags.append(t)
    if tags:
        out["tags"] = tags[:MAX_TAGS]
    people = []
    for p in raw.get("collaborators") or []:
        if not isinstance(p, dict):
            continue
        name = " ".join(str(p.get("name") or "").split())[:MAX_NAME]
        if name:
            people.append({"name": name, "role": p.get("role") if p.get("role") in ROLES else "other"})
    if people:
        out["collaborators"] = people[:MAX_PEOPLE]
    goal = raw.get("goal")
    if isinstance(goal, int) and not isinstance(goal, bool) and 0 < goal <= 2_000_000:
        out["goal"] = goal  # words the author is aiming for (only theirs: never printed)
    return out


def read(row):
    saved = _json_dict(row.extra).get("meta") if row else None
    return _clean(saved) if isinstance(saved, dict) else {}


def apply(user, category, data):
    """Partial: only the keys sent change; every other key of `extra` stays."""
    if not isinstance(data, dict) or any(k not in ("description", "tags", "collaborators", "goal") for k in data):
        raise MetaError("Los datos del libro no son válidos.")
    for key in ("tags", "collaborators"):
        if key in data and data[key] is not None and not isinstance(data[key], list):
            raise MetaError("Los datos del libro no son válidos.")
    row = _ensure_sheet(user, category)
    extra = _json_dict(row.extra)
    merged = dict(extra.get("meta") or {}) if isinstance(extra.get("meta"), dict) else {}
    merged.update(data)
    meta = _clean(merged)
    if meta:
        extra["meta"] = meta
    else:
        extra.pop("meta", None)
    text = json.dumps(extra, ensure_ascii=False) if extra else None
    if text and len(text) > 20000:
        raise MetaError("Los datos del libro son demasiado largos.")
    row.extra = text
    row.updated_at = datetime.utcnow()
    db.session.commit()
    return meta
