"""Uploaded ebooks and PDFs: validation, metadata and storage.

Everything here is defensive: a file is only ever judged by its bytes (never by
its name or the browser's MIME), it is read from disk in chunks, and only a
fixed list of MIME types is ever served back.
"""
import hashlib
import io
import json
import os
import posixpath
import re
import shutil
import tempfile
import zipfile
from xml.etree import ElementTree as ET

import requests

import config

MAX_UPLOAD_MB = int(os.environ.get("MAX_UPLOAD_MB", "50"))  # Supabase Storage's free-plan per-file limit
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
MAX_COVER_BYTES = 2 * 1024 * 1024
MAX_ZIP_ENTRIES = 20000
MAX_UNZIPPED_BYTES = 1024 * 1024 * 1024  # a 50 MB epub that inflates past 1 GB is a bomb
MAX_RATIO = 200

BUCKET = "book-files"
LOCAL_ROOT = os.path.join(config.DATA_DIR, "uploads", "books")

# format -> (MIME served, extension). Nothing else is ever sent back to a browser.
FORMATS = {
    "epub": ("application/epub+zip", "epub"),
    "pdf": ("application/pdf", "pdf"),
    "mobi": ("application/x-mobipocket-ebook", "mobi"),
    "fb2": ("application/x-fictionbook+xml", "fb2"),
}
IMAGE_MIMES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}


class InvalidFile(ValueError):
    """The upload is not a book we accept; the message is shown to the reader."""


class StorageError(Exception):
    """The file store refused or could not be reached. `message` is safe to show the reader
    (it never carries a token, a key or a header), `status` is the HTTP code to answer with."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


# ─── sniffing ────────────────────────────────────────────────────────────────


def sniff_image(head):
    if head[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp"
    return None


def _check_zip(path):
    try:
        zf = zipfile.ZipFile(path)
    except zipfile.BadZipFile:
        raise InvalidFile("El EPUB está dañado.")
    with zf:
        infos = zf.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            raise InvalidFile("El EPUB tiene demasiados archivos internos.")
        total = sum(i.file_size for i in infos)
        packed = max(1, sum(i.compress_size for i in infos))
        if total > MAX_UNZIPPED_BYTES or (total > 50 * 1024 * 1024 and total / packed > MAX_RATIO):
            raise InvalidFile("El EPUB se descomprime a un tamaño sospechoso.")
        for i in infos:
            name = i.filename
            if name.startswith("/") or ".." in name.split("/") or "\\" in name:
                raise InvalidFile("El EPUB contiene rutas no válidas.")
        names = set(zf.namelist())
        if "META-INF/container.xml" not in names:
            raise InvalidFile("No es un EPUB válido (falta META-INF/container.xml).")
        if "mimetype" in names and zf.read("mimetype")[:64].strip() != b"application/epub+zip":
            raise InvalidFile("No es un EPUB válido (tipo interno distinto).")


def sniff_book(path):
    """Return the format key judged by content, or raise InvalidFile."""
    with open(path, "rb") as fh:
        head = fh.read(2048)
    if head[:5] == b"%PDF-":
        return "pdf"
    if head[:4] == b"PK\x03\x04":
        _check_zip(path)
        return "epub"
    if head[60:68] in (b"BOOKMOBI", b"TEXtREAd"):
        return "mobi"
    text = head.lstrip(b"\xef\xbb\xbf \r\n\t")
    if text[:5] == b"<?xml" and b"<FictionBook" in head:
        return "fb2"
    raise InvalidFile("Solo se admiten EPUB, PDF, MOBI/AZW3 y FB2. Este archivo no lo parece.")


def safe_name(name):
    """A display-only file name: no path, no control characters, bounded."""
    name = (name or "libro").replace("\\", "/").rsplit("/", 1)[-1]
    name = re.sub(r"[\x00-\x1f\x7f]", "", name).strip().strip(".")
    return (name or "libro")[:200]


def content_disposition(filename, ext):
    stem = re.sub(r"\.[A-Za-z0-9]{1,5}$", "", safe_name(filename))
    ascii_stem = re.sub(r"[^A-Za-z0-9._-]+", "_", stem).strip("_") or "libro"
    from urllib.parse import quote

    return f"attachment; filename=\"{ascii_stem}.{ext}\"; filename*=UTF-8''{quote(stem)}.{ext}"


# ─── receiving a file ────────────────────────────────────────────────────────


def spool_upload(file_storage, limit=None):
    """Copy the upload to a temp file in chunks (never all in RAM) and hash it.

    Returns (path, sha256, size). Raises InvalidFile when over the limit (`limit` bytes; books by default).
    """
    max_bytes = limit or MAX_UPLOAD_BYTES
    max_mb = max(1, max_bytes // (1024 * 1024))
    fd, path = tempfile.mkstemp(prefix="bt-upload-")
    digest = hashlib.sha256()
    size = 0
    try:
        with os.fdopen(fd, "wb") as out:
            while True:
                chunk = file_storage.stream.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                if size > max_bytes:
                    raise InvalidFile(f"El archivo supera el máximo de {max_mb} MB.")
                digest.update(chunk)
                out.write(chunk)
    except Exception:
        os.unlink(path)
        raise
    if size == 0:
        os.unlink(path)
        raise InvalidFile("El archivo está vacío.")
    return path, digest.hexdigest(), size


# ─── metadata ────────────────────────────────────────────────────────────────

NS = {
    "c": "urn:oasis:names:tc:opendocument:xmlns:container",
    "o": "http://www.idpf.org/2007/opf",
    "dc": "http://purl.org/dc/elements/1.1/",
}


def _xml(zf, name):
    raw = zf.read(name)
    if len(raw) > 5 * 1024 * 1024 or b"<!ENTITY" in raw:  # no entity tricks, no giant OPF
        raise InvalidFile("El EPUB tiene metadatos no válidos.")
    return ET.fromstring(raw)


def _text(el):
    return re.sub(r"\s+", " ", "".join(el.itertext())).strip() if el is not None else ""


def epub_metadata(path):
    """Title, authors, language, publisher, ISBN and cover bytes from the OPF."""
    out = {"title": "", "authors": [], "language": "", "publisher": "", "isbn13": "", "description": "", "cover": None}
    try:
        with zipfile.ZipFile(path) as zf:
            container = _xml(zf, "META-INF/container.xml")
            rootfile = container.find(".//c:rootfile", NS)
            opf_path = rootfile.get("full-path") if rootfile is not None else None
            if not opf_path or opf_path not in zf.namelist():
                return out
            opf = _xml(zf, opf_path)
            md = opf.find("o:metadata", NS)
            if md is None:
                return out
            out["title"] = _text(md.find("dc:title", NS))[:400]
            out["authors"] = [t for t in (_text(e) for e in md.findall("dc:creator", NS)) if t][:6]
            out["language"] = _text(md.find("dc:language", NS))[:10].split("-")[0].lower()
            out["publisher"] = _text(md.find("dc:publisher", NS))[:255]
            out["description"] = _text(md.find("dc:description", NS))[:4000]
            for ident in md.findall("dc:identifier", NS):
                digits = re.sub(r"[^0-9Xx]", "", _text(ident))
                if len(digits) == 13 and digits.isdigit() and digits[:3] in ("978", "979"):
                    out["isbn13"] = digits
                    break
            manifest = {i.get("id"): i for i in opf.findall("o:manifest/o:item", NS)}
            cover_item = None
            for i in manifest.values():
                if "cover-image" in (i.get("properties") or "").split():
                    cover_item = i
                    break
            if cover_item is None:
                for m in md.findall("o:meta", NS):
                    if m.get("name") == "cover" and m.get("content") in manifest:
                        cover_item = manifest[m.get("content")]
                        break
            if cover_item is not None and cover_item.get("href"):
                href = posixpath.normpath(posixpath.join(posixpath.dirname(opf_path), cover_item.get("href").split("#")[0]))
                if href in zf.namelist() and zf.getinfo(href).file_size <= MAX_COVER_BYTES * 4:
                    out["cover"] = zf.read(href)
    except (zipfile.BadZipFile, ET.ParseError, KeyError):
        pass
    if out["cover"] is not None and sniff_image(out["cover"][:16]) is None:
        out["cover"] = None
    return out


# ─── storage backends ────────────────────────────────────────────────────────


class LocalStorage:
    """Files in <data dir>/uploads/books/<user>/<hash>.<ext> (single-user / dev)."""

    name = "local"

    def __init__(self, root=None):
        self.root = root or LOCAL_ROOT

    def _path(self, key):
        path = os.path.normpath(os.path.join(self.root, *key.split("/")))
        if not path.startswith(os.path.normpath(self.root) + os.sep):
            raise ValueError("bad key")
        return path

    def put(self, key, src_path, mime):
        dest = self._path(key)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copyfile(src_path, dest)

    def delete(self, key):
        try:
            os.remove(self._path(key))
        except OSError:
            pass

    def exists(self, key):
        return os.path.isfile(self._path(key))

    def local_path(self, key):
        return self._path(key)


class SupabaseStorage:
    """A private bucket; every call carries the reader's own JWT (never a service key),
    so the folder-per-user policies of the migration are what protect the files."""

    name = "supabase"

    def __init__(self, token, bucket=None):
        self.token = token
        self.bucket = bucket or BUCKET

    def _url(self, key, read=False):
        if not config.SUPABASE_URL or not config.SUPABASE_PUBLISHABLE_KEY:
            raise StorageError(503, "El servidor no tiene configurado Supabase (faltan SUPABASE_URL o SUPABASE_PUBLISHABLE_KEY).")
        if not self.token:
            raise StorageError(401, "Tu sesión no llegó al servidor. Vuelve a iniciar sesión e inténtalo de nuevo.")
        # reads of a private bucket go through the "authenticated" route; writes and deletes use the plain one
        return f"{config.SUPABASE_URL}/storage/v1/object/{'authenticated/' if read else ''}{self.bucket}/{key}"

    def _headers(self, **extra):
        return {"Authorization": f"Bearer {self.token}", "apikey": config.SUPABASE_PUBLISHABLE_KEY, **extra}

    def put(self, key, src_path, mime):
        url = self._url(key)
        try:
            with open(src_path, "rb") as fh:
                res = requests.post(url, data=fh, headers=self._headers(**{"Content-Type": mime, "x-upsert": "true"}), timeout=120)
        except requests.Timeout:
            raise StorageError(504, "Supabase Storage tardó demasiado en responder. Inténtalo de nuevo en un momento.")
        except requests.RequestException:
            raise StorageError(503, "No se pudo contactar con Supabase Storage. Inténtalo de nuevo en un momento.")
        if res.status_code >= 300:
            raise explain_storage_error(res.status_code, res.text, self.bucket)

    def delete(self, key):
        try:
            requests.delete(self._url(key), headers=self._headers(), timeout=30)
        except (requests.RequestException, StorageError):
            pass

    def exists(self, key):
        try:
            res = requests.head(self._url(key, read=True), headers=self._headers(), timeout=30)
        except requests.RequestException:
            raise StorageError(503, "No se pudo contactar con Supabase Storage.")
        return res.status_code == 200

    def open_stream(self, key, range_header=None):
        headers = self._headers()
        if range_header:
            headers["Range"] = range_header
        try:
            return requests.get(self._url(key, read=True), headers=headers, stream=True, timeout=60)
        except requests.RequestException:
            raise StorageError(503, "No se pudo contactar con Supabase Storage.")


def explain_storage_error(status, body, bucket=None):
    """What Supabase Storage said, as a message for the reader (no secrets: only its own error text)."""
    try:
        data = json.loads(body)
        detail = str(data.get("message") or data.get("error") or "")
    except (ValueError, AttributeError):
        detail = ""
    detail = re.sub(r"\s+", " ", detail)[:160]
    low = detail.lower()
    bucket = bucket or BUCKET
    migration = "20261207120000_studio_audio.sql" if bucket == "studio-audio" else "20261206120000_book_files.sql"
    limit = "15 MB" if bucket == "studio-audio" else "50 MB"
    if status == 404 and "bucket" in low:
        return StorageError(503, f"El bucket «{bucket}» no existe en Supabase. Aplica la migración {migration}. (Supabase: {detail})")
    if status in (401,) or "jwt" in low or "expired" in low:
        return StorageError(401, "Tu sesión de Supabase caducó o no es válida. Vuelve a iniciar sesión e inténtalo de nuevo.")
    if status == 403 or "row-level security" in low or "policy" in low or "unauthorized" in low:
        return StorageError(403, f"Supabase no permitió guardar el archivo: faltan o no coinciden las políticas del bucket «{bucket}» "
                                 f"(migración {migration}). (Supabase: {detail or status})")
    if status == 413 or "too large" in low or "maximum allowed size" in low:
        return StorageError(413, f"El archivo supera el tamaño máximo que admite el bucket «{bucket}» ({limit}).")
    if status == 415 or "mime" in low:
        return StorageError(415, f"El bucket «{bucket}» no admite este tipo de archivo. (Supabase: {detail})")
    return StorageError(502, f"Supabase Storage respondió {status}{': ' + detail if detail else ''}.")


def storage_for(token=None):
    return SupabaseStorage(token) if config.AUTH_REQUIRED else LocalStorage()


def storage_key(owner, sha256, fmt):
    """`owner` is the Supabase uid when hosted (the policy checks the first folder)."""
    return f"{owner}/{sha256}.{FORMATS[fmt][1]}"


def thumbnail(data):
    """The cover as stored: bounded in size, sniffed again from its own bytes."""
    if not data or len(data) > MAX_COVER_BYTES:
        return None, None
    mime = sniff_image(data[:16])
    return (data, mime) if mime else (None, None)


def read_head(path, n=16):
    with open(path, "rb") as fh:
        return fh.read(n)


def as_buffer(data):
    return io.BytesIO(data)
