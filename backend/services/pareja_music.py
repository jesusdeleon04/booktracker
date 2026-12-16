"""
Songs for the couple's universe: a swappable catalog behind one tiny interface.

Today it is the iTunes Search API (public, no account and no key, 30-second previews). When the project has an
Apple Developer account, `AppleMusicProvider` can take its place without touching the routes or the screens:
a provider only has to offer `search(term)` and `lookup(track_id)` returning the same card.

* Nothing is cached or logged: what two people search for is theirs.
* The browser never sends URLs we then trust: a song is saved by its catalog id, and the card (title, artist,
  artwork, preview, link) is fetched again here, so only the catalog's own hosts are ever stored.
* No key lives in the repository; a future Apple Music token would come from the environment.
"""
import re
from urllib.parse import urlparse

import requests

ALLOWED_HOSTS = (".mzstatic.com", ".apple.com", ".itunes.apple.com")
TIMEOUT = 8


class MusicUnavailable(Exception):
    pass


def _https(url, hosts=ALLOWED_HOSTS):
    """The URL only if it is https and on the catalog's own hosts; otherwise None."""
    try:
        parsed = urlparse(url or "")
    except ValueError:
        return None
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not any(host == h.lstrip(".") or host.endswith(h) for h in hosts):
        return None
    return url


def _card(row):
    """One catalog row → the card every screen uses."""
    if not isinstance(row, dict) or row.get("kind") != "song" or not row.get("trackId"):
        return None
    art = _https(row.get("artworkUrl100"))
    return {
        "provider": "itunes", "id": str(row["trackId"]), "title": str(row.get("trackName") or "")[:200],
        "artist": str(row.get("artistName") or "")[:200], "album": str(row.get("collectionName") or "")[:200],
        "artworkUrl": re.sub(r"/\d+x\d+bb", "/300x300bb", art) if art else None,
        "previewUrl": _https(row.get("previewUrl")), "storeUrl": _https(row.get("trackViewUrl")),
    }


class ItunesProvider:
    name = "itunes"
    base = "https://itunes.apple.com"

    def _get(self, path, params):
        try:
            res = requests.get(f"{self.base}/{path}", params=params, timeout=TIMEOUT, headers={"User-Agent": "Lectio"})
            res.raise_for_status()
            return res.json().get("results") or []
        except (requests.RequestException, ValueError):
            raise MusicUnavailable()

    def search(self, term, limit=8):
        rows = self._get("search", {"term": term, "media": "music", "entity": "song", "limit": limit})
        return [c for c in (_card(r) for r in rows) if c]

    def lookup(self, track_id):
        if not re.fullmatch(r"\d{1,20}", str(track_id or "")):
            return None
        rows = self._get("lookup", {"id": track_id, "entity": "song"})
        cards = [c for c in (_card(r) for r in rows) if c]
        return cards[0] if cards else None


provider = ItunesProvider()
