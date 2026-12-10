"""Atlas narrativo · what the author writes, kept and protected (Fase 2).

Every function works on one book of one person (`user`, `book` = a `StudioCategory` already checked by
`studio_access.book_for`). An id of somebody else, or of another book, is "not found" (AtlasError 404):
a request never confirms that a row exists.

Authorial sovereignty
- Created by hand: origin `author_written`, not locked.
- Editing a field the author owns (SOVEREIGN_FIELDS) adds it to `author_fields`, locks the row and, if
  the engine had proposed it, turns `generated_unconfirmed` / `generated_confirmed` into
  `generated_confirmed` («Confirmado por ti · editado»). `author_written` stays `author_written`.
- Fijar / Soltar set `locked` by hand; Soltar never empties `author_fields`.
- The engine (Fase 3) goes through `apply_engine_update` / `engine_may_delete`: it never changes a locked
  row, never a field in `author_fields`, never origin/locked/author_fields, and never deletes a confirmed
  or author-written row.

History: every change by the author writes one `atlas_changes` row (actor `autor`). `undo_change` undoes
the last change of a target (an entity, a relation, an order constraint); an older one answers 409.

The allowed values (kind, stage, origin, sync_state, type, rel…) come from services/atlas/vocab.json.
"""
import hashlib
import json
import re

from sqlalchemy import func, or_

from atlas_models import (AtlasAlias, AtlasChange, AtlasDismissal, AtlasEntity, AtlasEvidence, AtlasFinding,
                          AtlasMention, AtlasOrder, AtlasRelation, AtlasRun)
from models import StudioAudio, StudioImage, _now, db
from services.atlas import vocab
from services.atlas.schema import parse_date
from services.atlas.text import fold_key
from services.serializers import iso

MAX_NAME = 200
NL2 = chr(10) * 2  # a blank line between notes
MAX_NOTES = 20000
INBOX_TITLE = 80  # a longer quick note is named after its first line
MAX_MEDIA = 8
MAX_ATTRS_BYTES = 8 * 1024
MAX_LABEL = 200
MAX_CYCLE_GROUP = 40
MAX_ENTITIES = 5000
MAX_RELATIONS = 20000

SOVEREIGN_FIELDS = {
    "entity": ("name", "kind", "notes", "stage", "attrs"),
    "relation": ("type", "directed", "sign", "label", "weight", "since", "until", "source_id", "target_id"),
    "order": ("rel", "min_gap", "max_gap", "cycle_group", "note"),
}
# What the engine may never write, whatever the row.
ENGINE_FORBIDDEN = ("id", "user_id", "book_id", "origin", "locked", "author_fields", "created_at")
PROTECTED_ORIGINS = ("author_written", "generated_confirmed")

MODELS = {"entity": AtlasEntity, "relation": AtlasRelation, "order": AtlasOrder}


class AtlasError(Exception):
    def __init__(self, message, status=400, **extra):
        super().__init__(message)
        self.message, self.status, self.extra = message, status, extra


NOT_FOUND = {"entity": "Ficha no encontrada.", "relation": "Relación no encontrada.", "order": "Orden no encontrado.",
             "alias": "Alias no encontrado.", "change": "Cambio no encontrado.", "finding": "Hallazgo no encontrado."}


def _not_found(what="entity"):
    return AtlasError(NOT_FOUND.get(what, "No encontrado."), 404)


# ── small helpers ───────────────────────────────────────────────────────────


def fold(text):
    """Lowercase, no accents (ñ kept), trimmed, single spaces: «  María  JOSÉ » -> «maria jose»."""
    return fold_key(text)


def pick(data, *keys, default=None):
    """The first of several spellings present in a request body (snake_case or camelCase)."""
    for k in keys:
        if k in data:
            return data[k]
    return default


def _camel(name):
    head, *rest = name.split("_")
    return head + "".join(p.title() for p in rest)


def _field(data, name):
    """(present, value) for a field written snake_case or camelCase."""
    for k in (name, _camel(name)):
        if k in data:
            return True, data[k]
    return False, None


def _text(value, label, limit, required=False):
    if value is None:
        if required:
            raise AtlasError(f"Falta {label}.")
        return None
    if not isinstance(value, str):
        raise AtlasError(f"{label.capitalize()} debe ser texto.")
    value = value.strip()
    if required and not value:
        raise AtlasError(f"Falta {label}.")
    if len(value) > limit:
        raise AtlasError(f"{label.capitalize()} admite hasta {limit} caracteres.")
    return value


def _choice(value, field, label):
    if value not in vocab.values(field):
        raise AtlasError(f"{label.capitalize()} no válido: {value!r}.")
    return value


def _int(value, label, allow_none=True):
    if value is None and allow_none:
        return None
    if isinstance(value, bool) or not isinstance(value, int):
        try:
            if isinstance(value, str) and re.fullmatch(r"-?\d+", value.strip()):
                return int(value)
        except ValueError:
            pass
        raise AtlasError(f"{label.capitalize()} debe ser un número entero.")
    return value


def _attrs(value):
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise AtlasError("Los atributos deben ser un objeto.")
    if len(json.dumps(value, ensure_ascii=False).encode("utf-8")) > MAX_ATTRS_BYTES:
        raise AtlasError(f"Los atributos ocupan más de {MAX_ATTRS_BYTES // 1024} KB.")
    return value


def _date(value, label):
    if value in (None, ""):
        return None
    try:
        parse_date(value)
    except (ValueError, TypeError):
        raise AtlasError(f"{label.capitalize()} no es una fecha válida (usa AAAA, AAAA-MM o AAAA-MM-DD).")
    return str(value).strip()


def _labels(row):
    origin = row.origin
    olabel = vocab.label("origin", origin)
    if origin == "generated_confirmed" and (row.author_fields or []):
        olabel += " · editado"
    out = {"origin": origin, "originLabel": olabel, "locked": bool(row.locked), "authorFields": list(row.author_fields or []),
           "syncState": row.sync_state, "syncLabel": vocab.label("sync_state", row.sync_state)}
    if hasattr(row, "method"):
        out["method"] = row.method
        out["methodLabel"] = vocab.label("method", row.method) if row.method else ""
    return out


def _snapshot(row, skip=()):
    """Every column of a row, JSON-ready (for delete / dismiss / merge undo)."""
    out = {}
    for col in row.__table__.columns:
        if col.name in skip:
            continue
        v = getattr(row, col.name)
        out[col.name] = v.isoformat() if hasattr(v, "isoformat") else v
    return out


def _restore(model, snap):
    from datetime import datetime

    values = {}
    for col in model.__table__.columns:
        if col.name not in snap:
            continue
        v = snap[col.name]
        if v is not None and isinstance(col.type, db.DateTime):
            v = datetime.fromisoformat(v)
        values[col.name] = v
    row = model(**values)
    db.session.add(row)
    return row


def _log(user, book, target, target_id, action, before=None, after=None):
    db.session.add(AtlasChange(user_id=user.id, book_id=book.id, target=target, target_id=target_id, actor="autor",
                               action=action, before=before, after=after))


def _get(model, user, book, row_id, what):
    try:
        row_id = int(row_id)
    except (TypeError, ValueError):
        raise _not_found(what)
    row = model.query.filter_by(id=row_id, user_id=user.id, book_id=book.id).first()
    if not row:
        raise _not_found(what)
    return row


def entity_row(user, book, entity_id):
    return _get(AtlasEntity, user, book, entity_id, "entity")


def _mark_edited(row, fields):
    """Authorial sovereignty: the edited fields become the author's and the row is locked."""
    have = list(row.author_fields or [])
    for f in fields:
        if f not in have:
            have.append(f)
    row.author_fields = have
    row.locked = True
    if row.origin in ("generated_unconfirmed", "generated_confirmed"):
        row.origin = "generated_confirmed"


def _meta(row):
    return {"origin": row.origin, "locked": bool(row.locked), "author_fields": list(row.author_fields or [])}


# ── the engine's law (used by the analysis in Fase 3) ───────────────────────


def reconcile_guard(row, field):
    """May the engine write `field` on `row`?"""
    if field in ENGINE_FORBIDDEN:
        return False
    if getattr(row, "locked", False):
        return False
    return field not in (getattr(row, "author_fields", None) or [])


def apply_engine_update(row, changes):
    """Apply what the engine proposes, only where the author has not spoken. -> (applied, skipped) field lists."""
    applied, skipped = [], []
    for field, value in (changes or {}).items():
        if reconcile_guard(row, field):
            setattr(row, field, value)
            applied.append(field)
        else:
            skipped.append(field)
    return applied, skipped


def engine_may_delete(row):
    """The engine only ever removes its own unconfirmed, unlocked proposals."""
    return getattr(row, "origin", None) == "generated_unconfirmed" and not getattr(row, "locked", False)


# ── serializers ─────────────────────────────────────────────────────────────


def alias_dict(a):
    return {"id": a.id, "form": a.form, "folded": a.folded, "origin": a.origin,
            "originLabel": vocab.label("origin", a.origin), "locked": bool(a.locked)}


def entity_dict(e, aliases=None):
    if aliases is None:
        aliases = AtlasAlias.query.filter_by(entity_id=e.id).order_by(AtlasAlias.id).all()
    return {"id": e.id, "bookId": e.book_id, "kind": e.kind, "name": e.name, "notes": e.notes or "", "stage": e.stage,
            "attrs": e.attrs or {}, **_labels(e), "version": e.version, "aliases": [alias_dict(a) for a in aliases],
            "createdAt": iso(e.created_at), "updatedAt": iso(e.updated_at)}


def relation_dict(r):
    return {"id": r.id, "bookId": r.book_id, "sourceId": r.source_id, "targetId": r.target_id, "type": r.type,
            "directed": bool(r.directed), "sign": r.sign, "label": r.label or "", "weight": r.weight,
            "since": r.since, "until": r.until, **_labels(r), "createdAt": iso(r.created_at), "updatedAt": iso(r.updated_at)}


def order_dict(o):
    return {"id": o.id, "bookId": o.book_id, "aId": o.a_id, "bId": o.b_id, "rel": o.rel, "minGap": o.min_gap,
            "maxGap": o.max_gap, "cycleGroup": o.cycle_group, "note": o.note or "", **_labels(o),
            "createdAt": iso(o.created_at), "updatedAt": iso(o.updated_at)}


def change_dict(c, undone=False):
    return {"id": c.id, "target": c.target, "targetId": c.target_id, "actor": c.actor, "action": c.action,
            "before": c.before, "after": c.after, "undone": undone, "createdAt": iso(c.created_at)}


DICT = {"entity": entity_dict, "relation": relation_dict, "order": order_dict}


def vocabulary():
    return {**{f: list(vocab.values(f)) for f in vocab.fields()},
            "labels": {k: dict(v) for k, v in vocab.LABELS.items()}}


# ── summary ─────────────────────────────────────────────────────────────────


def summary(user, book):
    def counts(column):
        rows = (db.session.query(column, func.count()).filter(AtlasEntity.user_id == user.id, AtlasEntity.book_id == book.id)
                .group_by(column).all())
        return {k: n for k, n in rows}

    owner = dict(user_id=user.id, book_id=book.id)
    last = AtlasRun.query.filter_by(**owner).order_by(AtlasRun.id.desc()).first()
    return {"bookId": book.id, "title": book.name, "analyzed": bool(last and last.status == "done"),
            "lastRun": {"id": last.id, "status": last.status} if last else None,
            "entities": AtlasEntity.query.filter_by(**owner).count(),
            "byKind": counts(AtlasEntity.kind), "byOrigin": counts(AtlasEntity.origin), "byStage": counts(AtlasEntity.stage),
            "relations": AtlasRelation.query.filter_by(**owner).count(), "order": AtlasOrder.query.filter_by(**owner).count(),
            "findings": AtlasFinding.query.filter_by(**owner).count(),
            "inbox": AtlasEntity.query.filter_by(stage="buzon", **owner).count()}


# ── entities ────────────────────────────────────────────────────────────────


def _room_for_entities(user, book, n=1):
    if AtlasEntity.query.filter_by(user_id=user.id, book_id=book.id).count() + n > MAX_ENTITIES:
        raise AtlasError(f"Este libro ya tiene el máximo de {MAX_ENTITIES} fichas.", 413)


def list_entities(user, book, args):
    q = AtlasEntity.query.filter_by(user_id=user.id, book_id=book.id)
    for name, field in (("kind", "entity_kind"), ("stage", "stage"), ("origin", "origin"), ("sync_state", "sync_state")):
        value = args.get(name) or args.get(_camel(name))
        if value:
            q = q.filter(getattr(AtlasEntity, name) == _choice(value, field, name))
    rows = q.order_by(AtlasEntity.name, AtlasEntity.id).all()
    term = fold(args.get("q") or "")
    ids = [e.id for e in rows]
    aliases = {}
    if ids:
        for a in AtlasAlias.query.filter(AtlasAlias.entity_id.in_(ids)).order_by(AtlasAlias.id).all():
            aliases.setdefault(a.entity_id, []).append(a)
    if term:
        rows = [e for e in rows if term in fold(e.name) or any(term in a.folded for a in aliases.get(e.id, []))]
    presence = _presence(book, ids)
    out = []
    for e in rows:
        d = entity_dict(e, aliases.get(e.id, []))
        d["presence"] = presence.get(e.id, {"mentions": 0, "writings": 0, "of": presence.get("_of", 0)})
        out.append(d)
    return out


def _presence(book, ids):
    """«Aparece en N de M escritos», Enraizamiento and Densidad per card (services/atlas_query.metrics): grouped queries,
    no query per card, and the same count as Huella, Tabla and the weight map."""
    from atlas_models import AtlasWritingState
    from services import atlas_query

    of = AtlasWritingState.query.filter_by(book_id=book.id, in_book=True).count()
    out = {"_of": of}
    out.update(atlas_query.metrics(book.id, ids, of))
    return out

def get_entity(user, book, entity_id):
    return entity_dict(entity_row(user, book, entity_id))


def create_entity(user, book, data, stage=None, kind=None):
    _room_for_entities(user, book)
    name = _text(pick(data, "name"), "el nombre", MAX_NAME, required=True)
    kind = _choice(kind or pick(data, "kind", default="sin_asignar"), "entity_kind", "el tipo")
    stage = _choice(stage or pick(data, "stage", default="activa"), "stage", "la etapa")
    e = AtlasEntity(user_id=user.id, book_id=book.id, kind=kind, name=name,
                    notes=_text(pick(data, "notes"), "las notas", MAX_NOTES), stage=stage, attrs=_attrs(pick(data, "attrs")),
                    origin="author_written", locked=False, author_fields=[], sync_state="ok", version=1)
    db.session.add(e)
    db.session.flush()
    _log(user, book, "entity", e.id, "create", None, {"kind": kind, "name": name, "stage": stage})
    db.session.commit()
    return entity_dict(e, [])


def inbox(user, book, data):
    """Buzón rápido: a free note (long text, photos, audios), to be sorted later.

    A short single line is the card's name, as always. Anything longer is kept whole, verbatim, in the notes and the
    card is named after its first line."""
    text = _text(pick(data, "text", "name"), "la nota", MAX_NOTES) or ""
    media = _media(user, pick(data, "attachments"))
    notes = pick(data, "notes")
    name = text
    if not text:
        if not media:
            raise AtlasError("Falta la nota.")
        name = "Foto" if media[0]["type"] == "imagen" else "Nota de voz"
    elif len(text) > INBOX_TITLE or "\n" in text:
        first = text.split("\n")[0].strip()
        name = first if len(first) <= INBOX_TITLE else first[:INBOX_TITLE].rsplit(" ", 1)[0] + "…"
        notes = f"{text}\n\n{notes}" if notes else text
    fields = {"name": name, "notes": notes, "attrs": {"adjuntos": media} if media else None}
    return create_entity(user, book, fields, stage="buzon", kind="sin_asignar")


def _media(user, value):
    """The photos and audios of a note: references to the author's own Studio library, checked one by one."""
    if not value:
        return []
    if not isinstance(value, list) or len(value) > MAX_MEDIA:
        raise AtlasError(f"Una nota admite hasta {MAX_MEDIA} fotos o audios.")
    models = {"imagen": StudioImage, "audio": StudioAudio}
    out = []
    for item in value:
        kind = item.get("type") if isinstance(item, dict) else None
        token = item.get("token") if isinstance(item, dict) else None
        if kind not in models or not isinstance(token, str) or not models[kind].query.filter_by(user_id=user.id, token=token).first():
            raise AtlasError("Uno de los archivos adjuntos no está en tu biblioteca.")
        out.append({"type": kind, "token": token})
    return out


def _alias_conflict(book, kind, folded, exclude_entity=None):
    """The entity of this book and kind that already answers to `folded` (by name or alias), if any."""
    q = AtlasAlias.query.filter_by(book_id=book.id, kind=kind, folded=folded)
    for a in q.all():
        if a.entity_id != exclude_entity:
            return db.session.get(AtlasEntity, a.entity_id)
    for e in AtlasEntity.query.filter_by(book_id=book.id, kind=kind).all():
        if e.id != exclude_entity and fold(e.name) == folded:
            return e
    return None


def _entity_changes(e, data):
    changes = {}
    present, v = _field(data, "name")
    if present:
        changes["name"] = _text(v, "el nombre", MAX_NAME, required=True)
    present, v = _field(data, "kind")
    if present:
        changes["kind"] = _choice(v, "entity_kind", "el tipo")
    present, v = _field(data, "notes")
    if present:
        changes["notes"] = _text(v, "las notas", MAX_NOTES) or ""
    present, v = _field(data, "stage")
    if present:
        changes["stage"] = _choice(v, "stage", "la etapa")
    present, v = _field(data, "attrs")
    if present:
        changes["attrs"] = _attrs(v)
    return {k: v for k, v in changes.items() if getattr(e, k) != v and not (k == "notes" and (e.notes or "") == v)}


def _apply_entity(user, book, e, changes, action):
    if "kind" in changes:  # its aliases follow the card's kind (unique per book, kind and form)
        for a in AtlasAlias.query.filter_by(entity_id=e.id).all():
            other = _alias_conflict(book, changes["kind"], a.folded, exclude_entity=e.id)
            if other:
                raise AtlasError(f"El alias «{a.form}» ya pertenece a otra ficha de ese tipo.", 409, conflict=entity_dict(other))
            a.kind = changes["kind"]
    before = {k: getattr(e, k) for k in changes}
    before["_meta"] = _meta(e)
    for k, v in changes.items():
        setattr(e, k, v)
    _mark_edited(e, [k for k in changes if k in SOVEREIGN_FIELDS["entity"]])
    e.version = (e.version or 1) + 1
    e.updated_at = _now()
    after = dict(changes)
    after["_meta"] = _meta(e)
    _log(user, book, "entity", e.id, action, before, after)
    db.session.commit()


def update_entity(user, book, entity_id, data):
    e = entity_row(user, book, entity_id)
    changes = _entity_changes(e, data)
    if changes:
        _apply_entity(user, book, e, changes, "update")
    return entity_dict(e)


def move_entity(user, book, entity_id, data):
    """Change a card's kind (e.g. from the inbox to a character); an inbox card becomes active or a seed."""
    e = entity_row(user, book, entity_id)
    kind = _choice(pick(data, "kind"), "entity_kind", "el tipo")
    stage = pick(data, "stage")
    if stage is None and e.stage == "buzon":
        stage = "activa"
    changes = {"kind": kind}
    if stage is not None:
        changes["stage"] = _choice(stage, "stage", "la etapa")
    changes = {k: v for k, v in changes.items() if getattr(e, k) != v}
    if changes:
        _apply_entity(user, book, e, changes, "move")
    return entity_dict(e)


def _set_flag(user, book, what, row_id, action):
    row = _get(MODELS[what], user, book, row_id, what)
    before = _meta(row)
    stage = None
    if action == "accept":
        if row.origin != "generated_unconfirmed":
            raise AtlasError("Solo se acepta lo que el Atlas propuso y nadie ha confirmado.", 409)
        row.origin = "generated_confirmed"
        if what == "entity" and row.stage == "buzon":  # confirmed with the kind it shows: it leaves the inbox
            stage, row.stage = row.stage, "activa"
    elif action == "lock":
        row.locked = True
    elif action == "unlock":
        row.locked = False  # author_fields stay: those fields are still the author's
    row.updated_at = _now()
    b, a = {"_meta": before}, {"_meta": _meta(row)}
    if stage is not None:
        b["stage"], a["stage"] = stage, row.stage
    _log(user, book, what, row.id, action, b, a)
    db.session.commit()
    return DICT[what](row)


def accept(user, book, what, row_id):
    return _set_flag(user, book, what, row_id, "accept")


def lock(user, book, what, row_id, on=True):
    return _set_flag(user, book, what, row_id, "lock" if on else "unlock")


def _fingerprint(what, row):
    if what == "entity":
        key = f"entity|{row.kind}|{fold(row.name)}"
    elif what == "relation":
        key = f"relation|{row.type}|{row.source_id}|{row.target_id}"
    else:
        key = f"order|{row.rel}|{row.a_id}|{row.b_id}"
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def _full_snapshot(what, row):
    snap = {"row": _snapshot(row)}
    if what == "entity":
        snap["aliases"] = [_snapshot(a) for a in AtlasAlias.query.filter_by(entity_id=row.id).order_by(AtlasAlias.id).all()]
    return snap


def remove(user, book, what, row_id, dismiss=False):
    """Delete (the author may delete anything) or dismiss (an engine proposal, remembered so it does not return)."""
    row = _get(MODELS[what], user, book, row_id, what)
    after = None
    if dismiss:
        if row.origin != "generated_unconfirmed":
            raise AtlasError("Solo se descarta lo que el Atlas propuso sin confirmar; para lo tuyo usa borrar.", 409)
        fp = _fingerprint(what, row)
        if not AtlasDismissal.query.filter_by(book_id=book.id, fingerprint=fp).first():
            db.session.add(AtlasDismissal(user_id=user.id, book_id=book.id, fingerprint=fp, kind=what))
        after = {"fingerprint": fp}
    _log(user, book, what, row.id, "dismiss" if dismiss else "delete", _full_snapshot(what, row), after)
    db.session.delete(row)
    db.session.commit()
    return {"id": row_id, "deleted": True}


# ── aliases, merge, split ───────────────────────────────────────────────────


def add_alias(user, book, entity_id, data):
    e = entity_row(user, book, entity_id)
    form = _text(pick(data, "form", "name", "alias"), "el alias", MAX_NAME, required=True)
    folded = fold(form)
    if folded == fold(e.name) or AtlasAlias.query.filter_by(entity_id=e.id, folded=folded).first():
        raise AtlasError("Esa ficha ya se llama así.", 409, conflict=entity_dict(e))
    other = _alias_conflict(book, e.kind, folded, exclude_entity=e.id)
    if other:
        raise AtlasError(f"«{form}» ya es el nombre de otra ficha de ese tipo. Si son la misma, fusiónalas.", 409,
                         conflict=entity_dict(other))
    a = AtlasAlias(user_id=user.id, book_id=book.id, entity_id=e.id, kind=e.kind, form=form, folded=folded,
                   origin="author_written", locked=False)
    db.session.add(a)
    db.session.flush()
    _log(user, book, "entity", e.id, "alias_add", None, {"alias": _snapshot(a)})
    db.session.commit()
    return entity_dict(e)


def remove_alias(user, book, alias_id):
    a = _get(AtlasAlias, user, book, alias_id, "alias")
    snap = _snapshot(a)
    _log(user, book, "entity", a.entity_id, "alias_remove", {"alias": snap}, None)
    db.session.delete(a)
    db.session.commit()
    return entity_dict(db.session.get(AtlasEntity, snap["entity_id"]))


def merge(user, book, data):
    """Merge several cards into the one the author keeps: aliases, relations, order, quotes and mentions move."""
    keep = entity_row(user, book, pick(data, "keep_id", "keepId"))
    raw = pick(data, "merge_ids", "mergeIds")
    if not isinstance(raw, list) or not raw:
        raise AtlasError("Indica qué fichas se fusionan.")
    others = []
    for mid in raw:
        m = entity_row(user, book, mid)
        if m.id == keep.id:
            raise AtlasError("Una ficha no se fusiona consigo misma.")
        if m not in others:
            others.append(m)
    before = {"merged": [_full_snapshot("entity", m) for m in others], "moved": {"aliases": [], "relations": [], "order": [],
                                                                               "evidence": [], "mentions": []},
              "deleted": {"aliases": [], "relations": [], "order": []}, "added": []}
    keep_folds = {fold(keep.name)} | {a.folded for a in AtlasAlias.query.filter_by(entity_id=keep.id).all()}
    ids = [m.id for m in others]
    for m in others:
        for a in AtlasAlias.query.filter_by(entity_id=m.id).all():
            if a.folded in keep_folds or _alias_conflict(book, keep.kind, a.folded, exclude_entity=None) not in (None, keep, m):
                before["deleted"]["aliases"].append(_snapshot(a))
                db.session.delete(a)
            else:
                before["moved"]["aliases"].append([a.id, a.entity_id, a.kind])
                a.entity_id, a.kind = keep.id, keep.kind
                keep_folds.add(a.folded)
        db.session.flush()
        f = fold(m.name)
        if f not in keep_folds:
            new = AtlasAlias(user_id=user.id, book_id=book.id, entity_id=keep.id, kind=keep.kind, form=m.name, folded=f,
                             origin="author_written", locked=False)
            db.session.add(new)
            db.session.flush()
            before["added"].append(new.id)
            keep_folds.add(f)
    for r in AtlasRelation.query.filter(AtlasRelation.book_id == book.id,
                                        or_(AtlasRelation.source_id.in_(ids), AtlasRelation.target_id.in_(ids))).all():
        old = [r.id, r.source_id, r.target_id]
        src = keep.id if r.source_id in ids else r.source_id
        dst = keep.id if r.target_id in ids else r.target_id
        dup = AtlasRelation.query.filter(AtlasRelation.id != r.id, AtlasRelation.source_id == src, AtlasRelation.target_id == dst,
                                         AtlasRelation.type == r.type).first()
        if src == dst or dup:
            before["deleted"]["relations"].append(_snapshot(r))
            db.session.delete(r)
        else:
            before["moved"]["relations"].append(old)
            r.source_id, r.target_id = src, dst
        db.session.flush()
    for o in AtlasOrder.query.filter(AtlasOrder.book_id == book.id, or_(AtlasOrder.a_id.in_(ids), AtlasOrder.b_id.in_(ids))).all():
        old = [o.id, o.a_id, o.b_id]
        a_id = keep.id if o.a_id in ids else o.a_id
        b_id = keep.id if o.b_id in ids else o.b_id
        dup = AtlasOrder.query.filter(AtlasOrder.id != o.id, AtlasOrder.a_id == a_id, AtlasOrder.b_id == b_id,
                                      AtlasOrder.rel == o.rel).first()
        if a_id == b_id or dup:
            before["deleted"]["order"].append(_snapshot(o))
            db.session.delete(o)
        else:
            before["moved"]["order"].append(old)
            o.a_id, o.b_id = a_id, b_id
        db.session.flush()
    for ev in AtlasEvidence.query.filter(AtlasEvidence.entity_id.in_(ids)).all():
        before["moved"]["evidence"].append([ev.id, ev.entity_id])
        ev.entity_id = keep.id
    for mn in AtlasMention.query.filter(AtlasMention.entity_id.in_(ids)).all():
        before["moved"]["mentions"].append([mn.id, mn.entity_id, mn.alias_id])
        mn.entity_id = keep.id
    db.session.flush()
    # Bloque A: nothing the author wrote is lost — the notes of the merged cards are added to the kept card's notes
    before["keep"] = {"id": keep.id, "notes": keep.notes}
    extra = [f"— De «{m.name}»: {m.notes.strip()}" for m in others if (m.notes or "").strip()]
    if extra:
        keep.notes = NL2.join([x for x in [(keep.notes or "").strip()] if x] + extra)[:MAX_NOTES]
    for m in others:
        db.session.delete(m)
    keep.version = (keep.version or 1) + 1
    keep.updated_at = _now()
    _log(user, book, "entity", keep.id, "merge", before, {"merged": ids})
    db.session.commit()
    return entity_dict(keep)


def split(user, book, alias_id):
    """An alias becomes a card of its own (same kind and stage); the mentions through that alias follow it."""
    a = _get(AtlasAlias, user, book, alias_id, "alias")
    source = db.session.get(AtlasEntity, a.entity_id)
    _room_for_entities(user, book)
    snap = _snapshot(a)
    new = AtlasEntity(user_id=user.id, book_id=book.id, kind=source.kind, name=a.form, stage=source.stage, attrs={},
                      origin="author_written", locked=False, author_fields=[], sync_state="ok", version=1)
    db.session.add(new)
    db.session.flush()
    moved = []
    for mn in AtlasMention.query.filter_by(alias_id=a.id).all():
        moved.append(mn.id)
        mn.entity_id, mn.alias_id = new.id, None
    db.session.delete(a)
    _log(user, book, "entity", source.id, "split", {"alias": snap}, {"newId": new.id, "mentions": moved})
    db.session.commit()
    return {"source": entity_dict(source), "created": entity_dict(new, [])}


# ── relations ───────────────────────────────────────────────────────────────


def _room_for_relations(user, book):
    if AtlasRelation.query.filter_by(user_id=user.id, book_id=book.id).count() + 1 > MAX_RELATIONS:
        raise AtlasError(f"Este libro ya tiene el máximo de {MAX_RELATIONS} relaciones.", 413)


def _relation_values(user, book, data, current=None):
    v = {}
    for name in ("source_id", "target_id"):
        present, value = _field(data, name)
        if present or current is None:
            v[name] = entity_row(user, book, value).id
    for name, conv in (("type", lambda x: _choice(x, "relation_type", "el tipo de relación")),
                       ("directed", lambda x: bool(x)),
                       ("sign", lambda x: _sign(x)),
                       ("label", lambda x: _text(x, "la etiqueta", MAX_LABEL) or ""),
                       ("weight", lambda x: _weight(x)),
                       ("since", lambda x: _date(x, "la fecha de inicio")),
                       ("until", lambda x: _date(x, "la fecha de fin"))):
        present, value = _field(data, name)
        if present:
            v[name] = conv(value)
        elif current is None:
            v[name] = conv({"type": None, "directed": False, "sign": 0, "label": "", "weight": 1, "since": None, "until": None}[name])
    merged = {**({k: getattr(current, k) for k in SOVEREIGN_FIELDS["relation"]} if current else {}), **v}
    if merged["source_id"] == merged["target_id"]:
        raise AtlasError("Una relación necesita dos fichas distintas.")
    if merged.get("since") and merged.get("until") and parse_date(merged["since"])[0] > parse_date(merged["until"])[1]:
        raise AtlasError("La fecha de inicio es posterior a la de fin.")
    q = AtlasRelation.query.filter_by(book_id=book.id, source_id=merged["source_id"], target_id=merged["target_id"],
                                      type=merged["type"])
    if current is not None:
        q = q.filter(AtlasRelation.id != current.id)
    if q.first():
        raise AtlasError("Esa relación ya existe.", 409)
    return v


def _sign(x):
    x = _int(x, "el signo", allow_none=False)
    if x not in (-1, 0, 1):
        raise AtlasError("El signo debe ser -1, 0 o 1.")
    return x


def _weight(x):
    if isinstance(x, bool) or not isinstance(x, (int, float)) or x < 0:
        raise AtlasError("El peso debe ser un número no negativo.")
    return float(x)


def list_relations(user, book, args):
    q = AtlasRelation.query.filter_by(user_id=user.id, book_id=book.id)
    ent = args.get("entity") or args.get("entityId")
    if ent:
        e = entity_row(user, book, ent)
        q = q.filter(or_(AtlasRelation.source_id == e.id, AtlasRelation.target_id == e.id))
    return [relation_dict(r) for r in q.order_by(AtlasRelation.id).all()]


def create_relation(user, book, data):
    _room_for_relations(user, book)
    v = _relation_values(user, book, data)
    r = AtlasRelation(user_id=user.id, book_id=book.id, origin="author_written", locked=False, author_fields=[],
                      sync_state="ok", **v)
    db.session.add(r)
    db.session.flush()
    _log(user, book, "relation", r.id, "create", None, {"type": r.type, "source_id": r.source_id, "target_id": r.target_id})
    db.session.commit()
    return relation_dict(r)


def _apply_edit(user, book, what, row, values):
    changes = {k: val for k, val in values.items() if getattr(row, k) != val}
    if not changes:
        return
    before = {k: getattr(row, k) for k in changes}
    before["_meta"] = _meta(row)
    for k, val in changes.items():
        setattr(row, k, val)
    _mark_edited(row, list(changes))
    row.updated_at = _now()
    after = dict(changes)
    after["_meta"] = _meta(row)
    _log(user, book, what, row.id, "update", before, after)
    db.session.commit()


def update_relation(user, book, relation_id, data):
    r = _get(AtlasRelation, user, book, relation_id, "relation")
    _apply_edit(user, book, "relation", r, _relation_values(user, book, data, current=r))
    return relation_dict(r)


# ── order (timeline constraints) ────────────────────────────────────────────


def _milestone(user, book, value):
    e = entity_row(user, book, value)
    if e.kind != "hito":
        raise AtlasError(f"«{e.name}» no es un hito: la cronología ordena hitos.")
    return e.id


def _order_values(user, book, data, current=None):
    v = {}
    for name in ("a_id", "b_id"):
        present, value = _field(data, name)
        if present or current is None:
            v[name] = _milestone(user, book, value)
    for name, conv in (("rel", lambda x: _choice(x, "order_rel", "la relación temporal")),
                       ("min_gap", lambda x: _int(x, "la distancia mínima")),
                       ("max_gap", lambda x: _int(x, "la distancia máxima")),
                       ("cycle_group", lambda x: _text(x, "el grupo de ciclo", MAX_CYCLE_GROUP) or None),
                       ("note", lambda x: _text(x, "la nota", MAX_NOTES) or "")):
        present, value = _field(data, name)
        if present:
            v[name] = conv(value)
        elif current is None:
            v[name] = conv({"rel": "antes", "min_gap": None, "max_gap": None, "cycle_group": None, "note": ""}[name])
    merged = {**({k: getattr(current, k) for k in ("a_id", "b_id", "min_gap", "max_gap")} if current else {}), **v}
    if merged["a_id"] == merged["b_id"]:
        raise AtlasError("El orden necesita dos hitos distintos.")
    if merged.get("min_gap") is not None and merged.get("max_gap") is not None and merged["min_gap"] > merged["max_gap"]:
        raise AtlasError("La distancia mínima es mayor que la máxima.")
    return v


def list_order(user, book, args):
    q = AtlasOrder.query.filter_by(user_id=user.id, book_id=book.id)
    return [order_dict(o) for o in q.order_by(AtlasOrder.id).all()]


def create_order(user, book, data):
    v = _order_values(user, book, data)
    o = AtlasOrder(user_id=user.id, book_id=book.id, origin="author_written", locked=False, author_fields=[],
                   sync_state="ok", **v)
    db.session.add(o)
    db.session.flush()
    _log(user, book, "order", o.id, "create", None, {"rel": o.rel, "a_id": o.a_id, "b_id": o.b_id})
    db.session.commit()
    return order_dict(o)


def update_order(user, book, order_id, data):
    o = _get(AtlasOrder, user, book, order_id, "order")
    values = _order_values(user, book, data, current=o)
    values = {k: val for k, val in values.items() if k in SOVEREIGN_FIELDS["order"] or k in ("a_id", "b_id")}
    _apply_edit(user, book, "order", o, values)
    return order_dict(o)


# ── history and undo ────────────────────────────────────────────────────────


def _undone_ids(book):
    ids = set()
    for c in AtlasChange.query.filter_by(book_id=book.id, action="undo").all():
        if isinstance(c.after, dict) and c.after.get("undo_of"):
            ids.add(c.after["undo_of"])
    return ids


def list_changes(user, book, args):
    q = AtlasChange.query.filter_by(user_id=user.id, book_id=book.id)
    if args.get("target"):
        q = q.filter_by(target=args.get("target"))
    tid = args.get("targetId") or args.get("target_id")
    if tid:
        q = q.filter_by(target_id=_int(tid, "el id"))
    undone = _undone_ids(book)
    return [change_dict(c, c.id in undone) for c in q.order_by(AtlasChange.id.desc()).limit(200).all()]


def _restore_meta(row, meta):
    row.origin, row.locked, row.author_fields = meta["origin"], meta["locked"], list(meta["author_fields"])


def undo_change(user, book, change_id):
    c = _get(AtlasChange, user, book, change_id, "change")
    undone = _undone_ids(book)
    if c.action == "undo" or c.actor != "autor":
        raise AtlasError("Ese cambio no se puede deshacer.", 409)
    if c.id in undone:
        raise AtlasError("Ese cambio ya se deshizo.", 409)
    later = [x.id for x in AtlasChange.query.filter(AtlasChange.book_id == book.id, AtlasChange.target == c.target,
                                                   AtlasChange.target_id == c.target_id, AtlasChange.id > c.id,
                                                   AtlasChange.action != "undo").all() if x.id not in undone]
    if later:
        raise AtlasError("Solo se puede deshacer el último cambio de esta ficha o relación. Deshaz primero los posteriores.", 409)
    if c.target == "evidence":  # Bloque A: an anchored quote created, moved or taken away
        return _undo_evidence(user, book, c)
    if c.target == "config":
        sheet = db.session.get(__import__("models").StudioBook, c.target_id)
        if sheet is None:
            raise AtlasError("Lo que cambió ya no existe.", 409)
        extra = json.loads(sheet.extra or "{}")
        extra["atlas"] = (c.before or {}).get("atlas") or {}
        sheet.extra = json.dumps(extra, ensure_ascii=False)
        _log(user, book, "config", c.target_id, "undo", None, {"undo_of": c.id})
        db.session.commit()
        from services import atlas_continuity

        atlas_continuity.sync(user, book)
        return {"undone": c.id, "item": None}
    model = MODELS.get(c.target)
    if model is None:
        raise AtlasError("Ese cambio no se puede deshacer.", 409)
    b, a = c.before or {}, c.after or {}
    if c.action == "create":
        row = db.session.get(model, c.target_id)
        if row is not None:
            db.session.delete(row)
    elif c.action in ("update", "move", "accept", "lock", "unlock"):
        row = db.session.get(model, c.target_id)
        if row is None:
            raise AtlasError("Lo que cambió ya no existe.", 409)
        if c.target == "entity" and "kind" in b:
            for al in AtlasAlias.query.filter_by(entity_id=row.id).all():
                if _alias_conflict(book, b["kind"], al.folded, exclude_entity=row.id):
                    raise AtlasError("Deshacerlo chocaría con el alias de otra ficha.", 409)
                al.kind = b["kind"]
        for k, v in b.items():
            if k != "_meta":
                setattr(row, k, v)
        _restore_meta(row, b["_meta"])
        if hasattr(row, "updated_at"):
            row.updated_at = _now()
    elif c.action in ("delete", "dismiss"):
        if db.session.get(model, c.target_id) is not None:
            raise AtlasError("Ese elemento ya existe otra vez.", 409)
        _restore(model, b["row"])
        db.session.flush()
        for al in b.get("aliases", []):
            _restore(AtlasAlias, al)
        if c.action == "dismiss":
            AtlasDismissal.query.filter_by(book_id=book.id, fingerprint=a.get("fingerprint")).delete()
    elif c.action == "alias_add":
        al = db.session.get(AtlasAlias, a["alias"]["id"])
        if al is not None:
            db.session.delete(al)
    elif c.action == "alias_remove":
        if db.session.get(AtlasEntity, b["alias"]["entity_id"]) is None:
            raise AtlasError("La ficha de ese alias ya no existe.", 409)
        _restore(AtlasAlias, b["alias"])
    elif c.action == "split":
        new = db.session.get(AtlasEntity, a["newId"])
        if new is None or AtlasChange.query.filter_by(book_id=book.id, target="entity", target_id=new.id).first():
            raise AtlasError("La ficha separada ya cambió; deshaz antes sus cambios o fusiónala a mano.", 409)
        for mid in a.get("mentions", []):
            mn = db.session.get(AtlasMention, mid)
            if mn is not None:
                mn.entity_id, mn.alias_id = b["alias"]["entity_id"], b["alias"]["id"]
        db.session.flush()
        _restore(AtlasAlias, b["alias"])
        db.session.flush()
        for mid in a.get("mentions", []):
            mn = db.session.get(AtlasMention, mid)
            if mn is not None:
                mn.alias_id = b["alias"]["id"]
        db.session.delete(new)
    elif c.action == "merge":
        _undo_merge(b)
    else:
        raise AtlasError("Ese cambio no se puede deshacer.", 409)
    _log(user, book, c.target, c.target_id, "undo", None, {"undo_of": c.id})
    db.session.commit()
    row = db.session.get(model, c.target_id) if model else None
    return {"undone": c.id, "item": DICT[c.target](row) if row is not None else None}


def _undo_evidence(user, book, c):
    b, a = c.before or {}, c.after or {}
    ev = db.session.get(AtlasEvidence, c.target_id)
    if c.action == "create":
        if ev is not None:
            db.session.delete(ev)
    elif c.action == "move":
        if ev is None:
            raise AtlasError("Esa cita ya no existe.", 409)
        ev.entity_id = b.get("entity_id")
    elif c.action == "unlink":
        if ev is not None:
            raise AtlasError("Esa cita ya existe otra vez.", 409)
        if not b.get("row"):
            raise AtlasError("Esa cita se quitó antes de que el historial la guardara entera.", 409)
        _restore(AtlasEvidence, b["row"])
    else:
        raise AtlasError("Ese cambio no se puede deshacer.", 409)
    _log(user, book, "evidence", c.target_id, "undo", None, {"undo_of": c.id})
    db.session.commit()
    return {"undone": c.id, "item": None}


def _undo_merge(b):
    if b.get("keep"):
        kept = db.session.get(AtlasEntity, b["keep"]["id"])
        if kept is not None:
            kept.notes = b["keep"]["notes"]
    for snap in b["merged"]:
        _restore(AtlasEntity, snap["row"])
    db.session.flush()
    for aid in b["added"]:
        al = db.session.get(AtlasAlias, aid)
        if al is not None:
            db.session.delete(al)
    db.session.flush()
    for aid, entity_id, kind in b["moved"]["aliases"]:
        al = db.session.get(AtlasAlias, aid)
        if al is not None:
            al.entity_id, al.kind = entity_id, kind
    for snap in b["deleted"]["aliases"]:
        _restore(AtlasAlias, snap)
    for rid, src, dst in b["moved"]["relations"]:
        r = db.session.get(AtlasRelation, rid)
        if r is not None:
            r.source_id, r.target_id = src, dst
    for oid, a_id, b_id in b["moved"]["order"]:
        o = db.session.get(AtlasOrder, oid)
        if o is not None:
            o.a_id, o.b_id = a_id, b_id
    db.session.flush()
    for snap in b["deleted"]["relations"]:
        _restore(AtlasRelation, snap)
    for snap in b["deleted"]["order"]:
        _restore(AtlasOrder, snap)
    for eid, entity_id in b["moved"]["evidence"]:
        ev = db.session.get(AtlasEvidence, eid)
        if ev is not None:
            ev.entity_id = entity_id
    for mid, entity_id, alias_id in b["moved"]["mentions"]:
        mn = db.session.get(AtlasMention, mid)
        if mn is not None:
            mn.entity_id, mn.alias_id = entity_id, alias_id


# ── findings (the tray) ─────────────────────────────────────────────────────


# What «Aceptar» does for each kind of finding (Bloque 3). Every consequence goes through the same store functions the
# author uses (merge, relations, stage), so it is logged in atlas_changes and can be undone; nothing the author fixed is
# overwritten: when it would be, the finding stays and the answer says why.
ACCEPT = {
    "posible_alias": ("Fusionar", "Las dos fichas pasan a ser una; la otra queda como alias. Se puede deshacer."),
    "posible_relacion": ("Crear la relación", "Se crea la relación entre las dos fichas, confirmada por ti."),
    "posible_causa": ("Confirmar la causa", "La relación causal propuesta queda confirmada por ti."),
    "vinculo_nuevo": ("Crear el vínculo", "Se crea la relación entre las dos fichas, confirmada por ti."),
    "semilla_mencionada": ("Activar la semilla", "La semilla pasa a ficha activa."),
    "hipotesis_simbolo": ("Aceptar", "La ficha queda confirmada y la lectura por plantilla se guarda como sugerencia generada (no como tu texto). "
                                     "Tu significado lo escribes tú en la ficha. Se puede deshacer."),
    "familia_relacion": ("Crear el vínculo", "Se crea la relación entre las dos fichas, confirmada por ti. Tu familia no cambia."),
    "vincular_a_ficha": ("Vincular", "La forma pasa a ser otro nombre de tu ficha y el Atlas la busca en el texto. Se puede deshacer."),
    "hermanos_implicitos": ("Hacerlos hermanos", "Se crea la relación «hermano/a de» entre los dos, confirmada por ti. Se puede deshacer."),
    "posible_misma_entidad": ("Vincular", "La figura sin nombre pasa a ser otro nombre de la ficha y el Atlas la busca en el texto. Se puede deshacer."),
}
SEEN = ("Dar por visto", "Sin consecuencia automática: el aviso sale de la bandeja.")
SEVERITY_RANK = {"error": 0, "aviso": 1, "sugerencia": 2, "dato": 3}
CODE_RANK = {"contradiccion_temporal": 0, "continuidad": 0, "ciclo_genealogico": 0, "causal_ciclo": 0, "efecto_antes_que_causa": 0,
             "parentesco_incompatible": 0, "edad_progenitor": 0, "vincular_a_ficha": 1, "posible_misma_entidad": 1, "posible_alias": 1, "semilla_mencionada": 2,
             "vinculo_nuevo": 3, "posible_relacion": 3, "familia_relacion": 3, "familia_huella": 4, "desaparece": 4, "lugar_sin_base": 4, "posible_causa": 6}


def finding_dict(f):
    label, effect = ACCEPT.get(f.code, SEEN)
    return {"id": f.id, "bookId": f.book_id, "code": f.code, "severity": f.severity, "method": f.method,
            "methodLabel": vocab.label("method", f.method) if f.method else "", "area": f.area, "message": f.message,
            "entityIds": f.entity_ids or [], "evidence": f.evidence or [], "status": f.status, "createdAt": iso(f.created_at),
            "acceptLabel": label, "acceptEffect": effect}


def _protected(e):
    return e.origin == "author_written" or bool(e.locked) or bool(e.author_fields)


def _accept_alias(user, book, ids):
    a, b = (entity_row(user, book, i) for i in ids[:2])
    if _protected(a) and _protected(b):
        raise AtlasError(f"«{a.name}» y «{b.name}» son tuyas o están fijadas: fusiónalas tú desde la ficha si de verdad son una.", 409)
    keep, gone = (b, a) if _protected(b) and not _protected(a) else (a, b)  # the author's card is the one that stays
    merge(user, book, {"keepId": keep.id, "mergeIds": [gone.id]})
    return {"done": f"«{gone.name}» se fusionó en «{keep.name}».", "entityId": keep.id}


def _accept_relation(user, book, f, ids, rtype, label, method):
    src, dst = (entity_row(user, book, i) for i in ids[:2])
    rel = AtlasRelation.query.filter_by(book_id=book.id, source_id=src.id, target_id=dst.id, type=rtype).first()
    if rel is not None and rel.origin == "generated_unconfirmed":
        accept(user, book, "relation", rel.id)
        return {"done": f"Relación «{rtype}» entre «{src.name}» y «{dst.name}» confirmada.", "relationId": rel.id}
    if rel is not None:
        return {"done": f"La relación «{rtype}» entre «{src.name}» y «{dst.name}» ya era tuya.", "relationId": rel.id}
    _room_for_relations(user, book)
    r = AtlasRelation(user_id=user.id, book_id=book.id, source_id=src.id, target_id=dst.id, type=rtype,
                      directed=rtype in ("causa", "consecuencia", "motivo"), sign=0, label=(label or "")[:MAX_LABEL], weight=1,
                      origin="generated_confirmed", method=method, locked=False, author_fields=[], sync_state="ok")
    db.session.add(r)
    db.session.flush()
    _log(user, book, "relation", r.id, "create", None, {"type": rtype, "source_id": src.id, "target_id": dst.id, "finding": f.code})
    db.session.commit()
    return {"done": f"Relación «{rtype}» creada entre «{src.name}» y «{dst.name}».", "relationId": r.id}


def _accept_consequence(user, book, f, data):
    ids = list(f.entity_ids or [])
    quote = next((e.get("quote") for e in (f.evidence or []) if (e or {}).get("quote")), "")
    if f.code == "posible_alias" and len(ids) >= 2:
        return _accept_alias(user, book, ids)
    if f.code in ("posible_relacion", "vinculo_nuevo", "familia_relacion") and len(ids) >= 2:
        rtype = _choice(pick(data or {}, "type", default="coaparece"), "relation_type", "el tipo de relación")
        return _accept_relation(user, book, f, ids, rtype, quote[:MAX_LABEL] if rtype != "coaparece" else "", f.method)
    if f.code == "posible_causa" and len(ids) >= 2:
        m = re.search(r"\((causa|consecuencia|motivo)\)\.?$", f.message or "")
        conn = re.search(r"«([^»]+)»", f.message or "")
        return _accept_relation(user, book, f, ids, m.group(1) if m else "causa", conn.group(1) if conn else quote, f.method)
    if f.code == "hipotesis_simbolo" and ids:
        e = entity_row(user, book, ids[0])
        rule = next((ev for ev in (f.evidence or []) if (ev or {}).get("kind") == "regla"), {})
        if e.origin == "generated_unconfirmed":
            accept(user, book, "entity", e.id)
        attrs = dict(e.attrs or {})
        attrs["significadoSugerido"] = {"texto": rule.get("lectura", ""), "origin": "generated_unconfirmed", "method": "estadistica",
                                        "confidence": rule.get("confidence"), "datos": rule.get("datos", {}),
                                        "citas": [ev.get("quote") for ev in (f.evidence or []) if (ev or {}).get("kind") == "texto"]}
        before = {"attrs": e.attrs or {}, "_meta": _meta(e)}
        e.attrs = attrs  # the suggestion is kept apart from the author's own fields: attrs stays the engine's to refresh
        e.updated_at = _now()
        _log(user, book, "entity", e.id, "update", before, {"attrs": attrs, "_meta": _meta(e)})
        db.session.commit()
        return {"done": f"«{e.name}» confirmada; su lectura por plantilla queda como sugerencia.", "entityId": e.id}
    if f.code == "vincular_a_ficha" and ids:
        form = next((ev.get("forma") for ev in (f.evidence or []) if (ev or {}).get("forma")), None)
        if not form:
            return {"done": "Dado por visto."}
        e = entity_row(user, book, ids[0])
        add_alias(user, book, e.id, {"form": form})
        from services import atlas_scan

        atlas_scan.after_change(user.id, book.id, [e.id])
        return {"done": f"«{form}» es ahora otro nombre de «{e.name}»; el Atlas la busca en el texto.", "entityId": e.id}
    if f.code == "hermanos_implicitos" and len(ids) >= 2:
        from services import atlas_kin

        r = atlas_kin.create_kin(user, book, {"sourceId": ids[0], "targetId": ids[1], "key": "hermano"})
        return {"done": "Relación «hermano/a de» creada.", "relationId": r["id"]}
    if f.code == "posible_misma_entidad" and ids:
        role = next((ev.get("rol") for ev in (f.evidence or []) if (ev or {}).get("rol")), None)
        if not role:
            return {"done": "Dado por visto."}
        e = entity_row(user, book, ids[0])
        add_alias(user, book, e.id, {"form": role})
        from services import atlas_scan

        atlas_scan.after_change(user.id, book.id, [e.id])
        return {"done": f"«{role}» es ahora otro nombre de «{e.name}»; el Atlas la busca en el texto.", "entityId": e.id}
    if f.code == "semilla_mencionada" and ids:
        e = entity_row(user, book, ids[0])
        if e.stage == "semilla":
            if "stage" in (e.author_fields or []) and e.locked:
                raise AtlasError(f"Fijaste «{e.name}» como semilla: actívala tú desde la ficha si quieres.", 409)
            _apply_entity(user, book, e, {"stage": "activa"}, "update")
            return {"done": f"«{e.name}» ya es una ficha activa.", "entityId": e.id}
        return {"done": f"«{e.name}» ya no era semilla.", "entityId": e.id}
    return {"done": "Dado por visto."}


def list_findings(user, book, args):
    q = AtlasFinding.query.filter_by(user_id=user.id, book_id=book.id)
    status = args.get("status")
    if status:
        q = q.filter_by(status=_choice(status, "finding_status", "el estado"))
    if args.get("code"):
        q = q.filter_by(code=args.get("code"))
    # Parte 2.3: the most useful first — by severity, then by kind of finding (author's rules and contradictions before
    # proposals, loose connectors last), then by how many quotes back it, then oldest first
    rows = q.order_by(AtlasFinding.id).all()
    return [finding_dict(f) for f in sorted(rows, key=lambda f: (SEVERITY_RANK.get(f.severity, 9), CODE_RANK.get(f.code, 5),
                                                                 -len(f.evidence or []), f.id))]


def finding_action(user, book, finding_id, action, data=None):
    """postpone (stays, marked pospuesto), accept (seen and agreed: it leaves the tray) or dismiss (it leaves
    and does not come back while the quoted passage stays the same)."""
    from services.atlas.reconcile import evidence_hash

    f = _get(AtlasFinding, user, book, finding_id, "finding")
    snap = {"code": f.code, "fingerprint": f.fingerprint, "status": f.status}
    result = None
    if action == "accept":  # the consequence first: if it cannot be done without overriding the author, nothing changes
        result = _accept_consequence(user, book, f, data)
        f = _get(AtlasFinding, user, book, finding_id, "finding")
    if action == "postpone":
        f.status = "pospuesto"
        _log(user, book, "finding", f.id, "postpone", snap, {"status": "pospuesto"})
        db.session.commit()
        return finding_dict(f)
    if action == "dismiss":
        th = evidence_hash(f.evidence)
        d = AtlasDismissal.query.filter_by(book_id=book.id, fingerprint=f.fingerprint).first()
        if d is None:
            db.session.add(AtlasDismissal(user_id=user.id, book_id=book.id, fingerprint=f.fingerprint, kind=f.code, text_hash=th))
        elif d.text_hash is not None:
            d.text_hash = th  # dismissed again over the new passage
    _log(user, book, "finding", f.id, action, snap, result)
    db.session.delete(f)
    db.session.commit()
    return {"id": f.id, "deleted": True, **({"result": result} if result else {})}
