"""
Where an anthem can come from: the iTunes catalog, a Spotify track, an Apple Music song or an MP3 file.

Every source ends up as the same card, with `source_type`, `source_ref`, `title`, `artist` and `cover_url`.
Links are never trusted as given: only the track id is read from them, and the embed and fallback URLs are
rebuilt here on the provider's own hosts.
"""
import re
from urllib.parse import parse_qs, urlparse

import requests

from services import pareja_music as M

MAX_AUDIO_BYTES = 4 * 1024 * 1024  # Vercel rejects request bodies over ~4.5 MB
_SPOTIFY_ID = r"[A-Za-z0-9]{22}"


def card(source_type, source_ref, title, artist, cover_url=None, **extra):
    return {"id": f"{source_type}:{source_ref}", "provider": source_type, "source_type": source_type, "source_ref": source_ref,
            "title": title[:200], "artist": artist[:200], "cover_url": cover_url, "artworkUrl": cover_url, **extra}


def from_catalog(found):
    """A card of the existing iTunes search, with the common fields (its id stays the catalog id)."""
    return {**found, "source_type": "itunes", "source_ref": found["id"], "cover_url": found.get("artworkUrl")}


def spotify_id(value):
    value = (value or "").strip()
    m = re.fullmatch(rf"spotify:track:({_SPOTIFY_ID})", value)
    if m:
        return m.group(1)
    u = urlparse(value)
    m = re.fullmatch(rf"/(?:intl-[a-z-]+/)?(?:embed/)?track/({_SPOTIFY_ID})/?", u.path or "")
    return m.group(1) if m and u.scheme == "https" and u.hostname == "open.spotify.com" else None


def apple_ids(value):
    """(country, album id or None, track id) of an Apple Music song link, or None."""
    u = urlparse((value or "").strip())
    if u.scheme != "https" or u.hostname != "music.apple.com":
        return None
    m = re.fullmatch(r"/([a-z]{2})/(album|song)/(?:[^/]+/)?(\d{1,20})/?", u.path or "")
    if not m:
        return None
    country, kind, number = m.groups()
    if kind == "song":
        return country, None, number
    track = (parse_qs(u.query).get("i") or [""])[0]
    return (country, number, track) if re.fullmatch(r"\d{1,20}", track) else None


def spotify_oembed(track_id):
    """Title and cover from Spotify's public oEmbed (it gives no artist). Empty when it cannot be reached."""
    try:
        res = requests.get("https://open.spotify.com/oembed", params={"url": f"https://open.spotify.com/track/{track_id}"},
                           timeout=M.TIMEOUT, headers={"User-Agent": "Lectio"})
        res.raise_for_status()
        row = res.json()
    except (requests.RequestException, ValueError):
        return {}
    cover = M._https(row.get("thumbnail_url"), (".scdn.co", ".spotifycdn.com"))
    return {"title": str(row.get("title") or "")[:200], "cover": cover}


def is_mp3(head):
    return head[:3] == b"ID3" or (len(head) > 1 and head[0] == 0xFF and head[1] & 0xE0 == 0xE0 and head[1] & 0x06 == 0x02)
