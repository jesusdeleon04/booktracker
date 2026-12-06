"""Audio for the Writer's Studio: validation and storage.

Audio never lives in the database: bytes go to a folder (local) or to the private Supabase bucket
`studio-audio` (hosted, one folder per user, the reader's own JWT, never a service key). A file is
judged by its bytes, not by its name or the browser's MIME.
"""
import os

import config
from services.book_files import LocalStorage, StorageError, SupabaseStorage, explain_storage_error  # noqa: F401

BUCKET = "studio-audio"
MIGRATION = "20261207120000_studio_audio.sql"
LOCAL_ROOT = os.path.join(config.DATA_DIR, "uploads", "studio", "audio")
MAX_AUDIO_MB = int(os.environ.get("STUDIO_AUDIO_MAX_MB", "15"))
MAX_AUDIO_BYTES = MAX_AUDIO_MB * 1024 * 1024
MAX_AUDIO_SECONDS = 10 * 60

# extension -> MIME served. Nothing else is ever sent back to a browser.
FORMATS = {
    "mp3": "audio/mpeg",
    "m4a": "audio/mp4",
    "ogg": "audio/ogg",
    "webm": "audio/webm",
}
_M4A_BRANDS = (b"M4A ", b"M4B ", b"mp41", b"mp42", b"isom", b"iso2", b"iso5", b"iso6", b"dash")


class InvalidAudio(ValueError):
    """The upload is not an audio we accept; the message is shown to the writer."""


def sniff_audio(head):
    """The extension judged by content, or None."""
    if head[:4] == b"OggS":
        return "ogg"
    if head[:4] == b"\x1a\x45\xdf\xa3":
        return "webm"
    if head[4:8] == b"ftyp" and head[8:12] in _M4A_BRANDS:
        return "m4a"
    if head[:3] == b"ID3" or (len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0):
        return "mp3"
    return None


def parse_duration(raw):
    """Seconds reported by the browser (it decoded the file), or None when absent."""
    if raw in (None, ""):
        return None
    try:
        seconds = float(raw)
    except (TypeError, ValueError):
        raise InvalidAudio("La duración del audio no es válida.")
    if seconds != seconds or seconds <= 0:
        raise InvalidAudio("La duración del audio no es válida.")
    if seconds > MAX_AUDIO_SECONDS:
        raise InvalidAudio(f"El audio dura más de {MAX_AUDIO_SECONDS // 60} minutos, que es el máximo.")
    return round(seconds, 1)


def storage_key(owner, sha256, ext):
    """`owner` is the Supabase uid when hosted (the bucket policy checks the first folder)."""
    return f"{owner}/{sha256}.{ext}"


def audio_storage_for(token=None):
    if config.AUTH_REQUIRED:
        return SupabaseStorage(token, bucket=BUCKET)
    return LocalStorage(root=LOCAL_ROOT)
