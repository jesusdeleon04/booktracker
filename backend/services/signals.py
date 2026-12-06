"""
Recording the reader's gestures.

Two entry points: `record_client` for the batches the browser sends, and
`record_book` / `record_poem` for what the server already knows (a book was
finished, a poem became a reflection). Nothing is written when the reader has
switched "Aprender de mi actividad" off. Nothing here commits unless said so.

Retention (the promise in Privacy.jsx): activity older than a year is deleted
for every account, active or not, except what mirrors the reader's collection
(saved and favourite poems). Removing a poem from the collection deletes that
too, even with learning off (`unsave`, or `sync_collection` for removals that
never reached us). `purge_if_due` runs at start-up and once a day;
what has expired but isn't purged yet is never read or exported.
"""
import base64
import hashlib
import threading
import uuid
from datetime import datetime, timedelta

from sqlalchemy import exists, or_
from sqlalchemy.exc import SQLAlchemyError

from models import ReaderEvent, ReaderItem, ReaderProfile, db

from . import embeddings
from .rec_config import CONFIG
from .taxonomy import GENRE_BY_KEY, POEM_THEME_TO_THEMES, THEME_BY_KEY, detect_themes, poem_themes
from .text import fold, subject_terms

# What a browser may send. The rest is derived by the server from real changes.
CLIENT_KINDS = {
    "book": {"open", "dwell", "impression"},
    "poem": {"open", "dwell", "impression", "read_end", "save", "favorite", "note", "unsave", "unfavorite"},
    "topic": {"explore"},
}
_ONCE = {"save", "favorite"}  # one per item, whenever it happened
_RETRACT = {"unsave": ("save", "favorite"), "unfavorite": ("favorite",)}
_STATE_KINDS = ("want", "progress", "finish", "rate", "note")


def enabled_for(user_id):
    profile = ReaderProfile.query.filter_by(user_id=user_id).first()
    return profile is None or profile.learn_from_activity is not False


def _digest(*parts):
    return hashlib.sha1("|".join(str(p) for p in parts).encode("utf-8")).hexdigest()


def _strings(value, limit, size=120):
    if not isinstance(value, list):
        return []
    return [str(v)[:size] for v in value[:limit] if isinstance(v, str) and v.strip()]


def book_key(book):
    """The id a book has in recommendations, or its library id when it was typed by hand."""
    return book.get("catalogId") or book.get("id") and f"lib:{book['id']}"


def _features(item_type, data):
    """Normalise what describes an item. A poem's verses are used here and dropped."""
    title = str(data.get("title") or "")[:500]
    authors = _strings(data.get("authors"), 4)
    if item_type == "poem":
        author = data.get("author")
        if not authors and author:
            name = author.get("name") if isinstance(author, dict) else author
            authors = [str(name)[:120]] if name else []
        lines = data.get("lines")
        text = "\n".join(str(l) for l in lines) if isinstance(lines, list) else str(data.get("text") or "")
        text = text[: CONFIG.poem_text_limit]
        themes = poem_themes(title, text, str(data.get("category") or ""))
        genres, terms = [], []
        source = f"{title} {text}"
    else:
        terms = _strings(data.get("terms"), 30) or subject_terms(_strings(data.get("categories"), 40))[:30]
        description = str(data.get("description") or "")[:2000]
        themes = [t for t in _strings(data.get("themes"), 6) if t in THEME_BY_KEY] or detect_themes(terms, description)
        genres = [g for g in _strings(data.get("genres"), 4) if g in GENRE_BY_KEY]
        source = embeddings.item_text(title, description, terms)
    return {"title": title, "authors": authors, "genres": genres, "themes": themes, "terms": terms,
            "source": source}


def _upsert_item(user_id, item_type, key, data, cache):
    row = cache.get(key) or ReaderItem.query.filter_by(user_id=user_id, item_key=key).first()
    if not data or not data.get("title"):
        return
    feats = _features(item_type, data)
    if row is None:
        row = ReaderItem(user_id=user_id, item_key=key, item_type=item_type)
        db.session.add(row)
    elif item_type == "poem" and not (data.get("lines") or data.get("text") or data.get("category")):
        cache[key] = row
        return  # a later event without verses must not erase what we learnt from them
    row.title = feats["title"]
    row.authors = feats["authors"]
    row.genres = feats["genres"] or row.genres or []
    row.themes = feats["themes"] or row.themes or []
    row.terms = feats["terms"] or row.terms or []
    vector = embeddings.model_vector(feats["source"])
    row.vector_model = embeddings.ONNX if vector else embeddings.LEX
    row.vector = embeddings.pack(vector or embeddings.lexical(feats["source"], row.themes, row.genres))
    cache[key] = row


def _day_count(user_id, key, kind, at, shelf=None):
    start = at.replace(hour=0, minute=0, second=0, microsecond=0)
    q = ReaderEvent.query.filter(ReaderEvent.user_id == user_id, ReaderEvent.item_key == key,
                                 ReaderEvent.kind == kind, ReaderEvent.created_at >= start,
                                 ReaderEvent.created_at < start + timedelta(days=1))
    if kind == "impression":
        q = q.filter(ReaderEvent.shelf == shelf)
    return q.count()


def _add(user_id, item_type, key, kind, *, value=None, shelf=None, client_id=None, at=None):
    at = at or datetime.utcnow()
    if kind in _ONCE:
        client_id = _digest(kind, key)
    client_id = (client_id or uuid.uuid4().hex)[:80]
    if ReaderEvent.query.filter_by(user_id=user_id, client_id=client_id).first():
        return False
    cap = CONFIG.daily_caps.get(kind)
    if cap and _day_count(user_id, key, kind, at, shelf) >= cap:
        if kind != "progress":
            return False
        last = (ReaderEvent.query.filter_by(user_id=user_id, item_key=key, kind=kind)
                .order_by(ReaderEvent.created_at.desc()).first())
        if last:
            last.value, last.created_at = value, at
        return False
    db.session.add(ReaderEvent(user_id=user_id, client_id=client_id, item_type=item_type, item_key=key, kind=kind,
                               value=value, shelf=shelf, created_at=at))
    db.session.flush()
    return True


def _parse_at(raw, now):
    try:
        at = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return now
    if at.tzinfo:
        at = (at - at.utcoffset()).replace(tzinfo=None)
    return min(at, now)


def record_client(user_id, events, now=None):
    """Store a batch from the browser. Returns how many events were new."""
    profile = ReaderProfile.query.filter_by(user_id=user_id).first()
    learning = profile is None or profile.learn_from_activity is not False
    now = now or datetime.utcnow()
    since = profile.signals_since if profile else None
    stored, cache = 0, {}
    for ev in events[: CONFIG.batch_max]:
        if not isinstance(ev, dict):
            continue
        item_type, kind = ev.get("type"), ev.get("kind")
        key = str(ev.get("key") or "")[:700]
        if not key or item_type not in CLIENT_KINDS or kind not in CLIENT_KINDS[item_type]:
            continue
        if kind in _RETRACT:  # forgetting is always allowed, learning or not
            ReaderEvent.query.filter(ReaderEvent.user_id == user_id, ReaderEvent.item_key == key,
                                     ReaderEvent.kind.in_(_RETRACT[kind])).delete(synchronize_session=False)
            continue
        if not learning:
            continue
        if item_type == "topic" and key.startswith("poemtheme:"):  # the poetry section's own themes
            themes = POEM_THEME_TO_THEMES.get(key[10:])
            key = f"theme:{themes[0]}" if themes else ""
        if item_type == "topic" and not _valid_topic(key):
            continue
        at = _parse_at(ev.get("at"), now) if ev.get("at") else now
        expired = at < now - timedelta(days=CONFIG.retention_days) and kind not in _ONCE
        if expired or (since and at < since):
            continue
        try:
            value = max(0.0, min(float(ev.get("value")), 3600.0))
        except (TypeError, ValueError):
            value = None
        data = ev.get("item")
        if item_type != "topic" and isinstance(data, dict):
            _upsert_item(user_id, item_type, key, data, cache)
        stored += _add(user_id, item_type, key, kind, value=value, shelf=str(ev.get("shelf") or "")[:80] or None,
                       client_id=str(ev.get("id") or "") or None, at=at)
    _prune(user_id, now)
    return stored


def sync_collection(user_id, saved, favorites):
    """The reader's collection as it is now: what is no longer in it stops being kept.
    Only deletes. Returns how many events went away. Doesn't commit."""
    removed = 0
    for kind, keys in (("save", saved), ("favorite", favorites)):
        current = {str(k)[:700] for k in keys}
        gone = [e.id for e in ReaderEvent.query.filter_by(user_id=user_id, kind=kind).all()
                if e.item_key not in current]
        if gone:
            removed += ReaderEvent.query.filter(ReaderEvent.id.in_(gone)).delete(synchronize_session=False)
    if removed:
        _drop_orphan_items(user_id)
    return removed


def _drop_orphan_items(user_id=None):
    referenced = exists().where(ReaderEvent.user_id == ReaderItem.user_id, ReaderEvent.item_key == ReaderItem.item_key)
    q = ReaderItem.query.filter(~referenced)
    if user_id is not None:
        q = q.filter(ReaderItem.user_id == user_id)
    q.delete(synchronize_session=False)


def _valid_topic(key):
    kind, _, name = key.partition(":")
    return (kind == "genre" and name in GENRE_BY_KEY) or (kind == "theme" and name in THEME_BY_KEY)


def record(user_id, item_type, key, kind, data=None, value=None):
    """A server-side event. Never breaks the request that caused it."""
    if not key:
        return
    try:
        with db.session.begin_nested():
            if not enabled_for(user_id):
                return
            if data:
                _upsert_item(user_id, item_type, str(key)[:700], data, {})
            day = datetime.utcnow().date().isoformat()
            client_id = None if CONFIG.daily_caps.get(kind, 0) > 1 else _digest(kind, key, day)
            _add(user_id, item_type, str(key)[:700], kind, value=value, client_id=client_id)
    except SQLAlchemyError as exc:
        print(f"[signals] {kind} no registrado: {exc}")


def record_book(user_id, book, kind, value=None):
    """`book` is a serialized library or catalog book."""
    record(user_id, "book", book_key(book), kind, data=book, value=value)


def forget_book(user_id, book):
    """A removed book takes the signals its library state had produced with it."""
    key = book_key(book)
    if key:
        ReaderEvent.query.filter(ReaderEvent.user_id == user_id, ReaderEvent.item_key == key,
                                 ReaderEvent.kind.in_(_STATE_KINDS)).delete(synchronize_session=False)


def _kept(now):
    """SQL condition: still within retention, or part of the reader's collection."""
    return or_(ReaderEvent.created_at >= now - timedelta(days=CONFIG.retention_days),
               ReaderEvent.kind.in_(tuple(_ONCE)))


def purge_expired(now=None):
    """Delete every account's expired activity and the item cards nothing refers to. Commits."""
    now = now or datetime.utcnow()
    removed = ReaderEvent.query.filter(~_kept(now)).delete(synchronize_session=False)
    _drop_orphan_items()
    db.session.commit()
    return removed


_purged_on = None
_purge_lock = threading.Lock()


def purge_if_due(now=None, force=False):
    """At most one purge a day per process (`force` at start-up). Never breaks the caller."""
    global _purged_on
    now = now or datetime.utcnow()
    with _purge_lock:
        if _purged_on == now.date() and not force:
            return False
        _purged_on = now.date()
    try:
        purge_expired(now)
    except SQLAlchemyError as exc:
        db.session.rollback()
        print(f"[signals] no se pudo limpiar la actividad antigua: {exc}")
        return False
    return True


def _prune(user_id, now):
    ReaderEvent.query.filter(ReaderEvent.user_id == user_id, ~_kept(now)).delete(synchronize_session=False)
    extra = ReaderEvent.query.filter_by(user_id=user_id).count() - CONFIG.retention_rows
    if extra <= 0:
        return
    old = (db.session.query(ReaderEvent.id).filter(ReaderEvent.user_id == user_id)
           .order_by(ReaderEvent.created_at.asc()).limit(extra).all())
    ReaderEvent.query.filter(ReaderEvent.id.in_([r[0] for r in old])).delete(synchronize_session=False)
    live = db.session.query(ReaderEvent.item_key).filter(ReaderEvent.user_id == user_id)
    ReaderItem.query.filter(ReaderItem.user_id == user_id,
                            ~ReaderItem.item_key.in_(live)).delete(synchronize_session=False)


# ── reading back ────────────────────────────────────────────────────────────


def _live_events(user_id, now=None):
    return ReaderEvent.query.filter(ReaderEvent.user_id == user_id, _kept(now or datetime.utcnow()))


def event_dicts(user_id, now=None):
    """Events joined with their item, as `build_taste` expects them."""
    items = {r.item_key: r for r in ReaderItem.query.filter_by(user_id=user_id).all()}
    out = []
    for e in _live_events(user_id, now).order_by(ReaderEvent.created_at.asc()).all():
        it = items.get(e.item_key)
        out.append({
            "itemKey": e.item_key, "itemType": e.item_type, "kind": e.kind, "value": e.value, "shelf": e.shelf,
            "at": e.created_at,
            "title": it.title if it else None, "authors": (it.authors if it else None) or [],
            "genres": (it.genres if it else None) or [], "themes": (it.themes if it else None) or [],
            "terms": (it.terms if it else None) or [],
            "vector": embeddings.unpack(it.vector, it.vector_model) if it else None,
            "vectorModel": it.vector_model if it else None,
        })
    return out


def export_signals(user_id, now=None):
    events = [{"clientId": e.client_id, "itemType": e.item_type, "itemKey": e.item_key, "kind": e.kind,
               "value": e.value, "shelf": e.shelf, "createdAt": e.created_at.isoformat() + "Z"}
              for e in _live_events(user_id, now).order_by(ReaderEvent.id).all()]
    live = {e["itemKey"] for e in events}
    items = [{"itemKey": r.item_key, "itemType": r.item_type, "title": r.title, "authors": r.authors or [],
              "genres": r.genres or [], "themes": r.themes or [], "terms": r.terms or [],
              "vector": base64.b64encode(r.vector).decode("ascii") if r.vector else None,
              "vectorModel": r.vector_model}
             for r in ReaderItem.query.filter_by(user_id=user_id).order_by(ReaderItem.id).all()
             if r.item_key in live]
    return events, items


def wipe_signals(user_id):
    ReaderEvent.query.filter_by(user_id=user_id).delete()
    ReaderItem.query.filter_by(user_id=user_id).delete()


def import_signals(user_id, events, items):
    wipe_signals(user_id)
    seen = set()
    for r in items or []:
        key = str((r or {}).get("itemKey") or "")[:700]
        if not key or key in seen:
            continue
        seen.add(key)
        try:
            vector = base64.b64decode(r["vector"]) if r.get("vector") else None
        except (ValueError, TypeError):
            vector = None
        db.session.add(ReaderItem(
            user_id=user_id, item_key=key, item_type=fold(r.get("itemType"))[:8] or "book",
            title=str(r.get("title") or "")[:500], authors=_strings(r.get("authors"), 4),
            genres=_strings(r.get("genres"), 4), themes=_strings(r.get("themes"), 6),
            terms=_strings(r.get("terms"), 30), vector=vector, vector_model=str(r.get("vectorModel") or "")[:8]))
    seen = set()
    now = datetime.utcnow()
    for e in (events or [])[-CONFIG.retention_rows:]:
        cid = str((e or {}).get("clientId") or uuid.uuid4().hex)[:80]
        if cid in seen or not e.get("itemKey") or not e.get("kind"):
            continue
        seen.add(cid)
        db.session.add(ReaderEvent(
            user_id=user_id, client_id=cid, item_type=str(e.get("itemType") or "book")[:8],
            item_key=str(e["itemKey"])[:700], kind=str(e["kind"])[:16],
            value=e.get("value") if isinstance(e.get("value"), (int, float)) else None,
            shelf=str(e.get("shelf") or "")[:80] or None, created_at=_parse_at(e.get("createdAt"), now)))
