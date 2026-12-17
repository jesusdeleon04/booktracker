"""Eros · reliquias: what each viewer may receive of one, and the checks on what goes in."""
import re
from datetime import date
from urllib.parse import urlparse

from flask import abort

from pareja_keepsake_models import SEALED_KINDS
from services.serializers import iso

MAX_AUDIO_BYTES = 4 * 1024 * 1024
MAX_AUDIO_TOTAL = 60 * 1024 * 1024  # per couple
AUDIO_MIMES = ("audio/mpeg", "audio/mp4", "audio/ogg", "audio/webm", "audio/wav", "audio/x-m4a", "audio/aac")
_SPOTIFY_PATH = re.compile(r"^/(?:intl-[a-z]{2}(?:-[a-z]{2})?/)?(track|album|playlist|episode)/([A-Za-z0-9]{10,40})/?$")

# the details each kind keeps in `extra`: name -> longest text, or the allowed values
EXTRA = {
    "music": {"style": ("casete", "vinilo", "tarjeta"), "lyric": 600, "note": 600, "spotify": "spotify"},
    "dedicated": {"envelope": ("kraft", "lacre", "azul", "verde")},
    "photo": {"format": ("polaroid", "postal"), "back": 2000},
    "capsule": {},
    "weather": {"sky": ("sol", "nubes", "lluvia", "tormenta", "niebla", "arcoiris"), "day": "date"},
    "slip": {},
    "word": {},
    "story": {},  # its turns are added one by one, never through the form
    "voucher": {},
    "place": {"x": "percent", "y": "percent", "day": "date"},
    "film": {"seen": "bool", "day": "date"},
}


def spotify_ref(value):
    """'track/ID' from an open.spotify.com address or a spotify: URI. Anything else is refused."""
    text = (value or "").strip()
    if not text:
        return ""
    uri = re.fullmatch(r"spotify:(track|album|playlist|episode):([A-Za-z0-9]{10,40})", text)
    if uri:
        return f"{uri.group(1)}/{uri.group(2)}"
    parsed = urlparse(text)
    match = _SPOTIFY_PATH.match(parsed.path or "")
    if parsed.scheme != "https" or parsed.netloc.lower() != "open.spotify.com" or not match:
        abort(400, description="Pega un enlace de open.spotify.com (canción, álbum, lista o episodio).")
    return f"{match.group(1)}/{match.group(2)}"


def clean_extra(kind, data, current):
    out = dict(current or {})
    for name, rule in EXTRA[kind].items():
        if name not in data:
            continue
        value = data[name]
        if rule == "spotify":
            out[name] = spotify_ref(value if isinstance(value, str) else "")
        elif rule == "bool":
            out[name] = bool(value)
        elif rule == "percent":
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 100:
                abort(400, description="Ese punto queda fuera del mapa.")
            out[name] = round(float(value), 2)
        elif rule == "date":
            try:
                out[name] = date.fromisoformat(str(value)[:10]).isoformat() if value else ""
            except ValueError:
                abort(400, description="La fecha no es válida (usa año-mes-día).")
        elif isinstance(rule, tuple):
            if value not in rule:
                abort(400, description="Esa opción no existe.")
            out[name] = value
        else:
            out[name] = (value if isinstance(value, str) else "").strip()[:rule]
    return out


def sealed_for(k, me_id):
    return k.kind in SEALED_KINDS and k.author_id != me_id and k.opened_at is None


def too_soon(k):
    return bool(k.open_at) and k.open_at > date.today().isoformat()


def keepsake_dict(k, me_id):
    sealed = sealed_for(k, me_id)
    out = {
        "id": k.id, "kind": k.kind, "title": k.title, "paper": k.paper, "authorName": k.author_name, "mine": k.author_id == me_id,
        "createdAt": iso(k.created_at), "openAt": k.open_at, "openedAt": iso(k.opened_at), "sealed": sealed,
        "canOpen": sealed and not too_soon(k), "locked": bool(k.locked), "authorFields": k.author_fields or [],
        "origin": k.origin, "syncState": k.sync_state,
    }
    if sealed:  # nothing of the inside travels to the browser until it is opened
        return out
    extra = dict(k.extra or {})
    for turn in extra.get("turns", []):
        turn["mine"] = turn.pop("authorId", None) == me_id
    out.update({
        "body": k.body, "extra": extra,
        "photoUrl": f"/api/pareja/media/{k.media_id}" if k.media_id else None,
        "audioUrl": f"/api/pareja/keepsakes/{k.id}/audio" if k.audio_mime else None,
        "redeemedAt": extra.get("redeemedAt"),
    })
    return out
