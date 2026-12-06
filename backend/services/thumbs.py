"""Small versions of a studio image for the shelf (96/240/480 px on the long side).

Made on the fly and never stored: the response is cached by the browser for good (the URL carries the
image's own token, so a changed image has a new URL). Needs Pillow; without it the caller serves the
original, so nothing breaks. Huge images are refused rather than decoded into memory."""
import io
from collections import OrderedDict

try:  # Pillow is optional at import time
    from PIL import Image, ImageOps

    Image.MAX_IMAGE_PIXELS = 8_000_000  # Pillow refuses at twice this: ~16 MP, about 125 MB decoded, safe on 512 MB
except ImportError:  # pragma: no cover
    Image = None

SIZES = (96, 240, 480)
_CACHE = OrderedDict()
_CACHE_MAX = 96  # a few MB at most: thumbnails are tiny


def allowed_size(value):
    """The smallest allowed size that is >= what was asked (capped at 480); None when it is not a number."""
    try:
        wanted = int(value)
    except (TypeError, ValueError):
        return None
    for size in SIZES:
        if wanted <= size:
            return size
    return SIZES[-1]


def available():
    return Image is not None


def make(token, data, size):
    """(bytes, mime) of the thumbnail, or None when the image cannot be shrunk."""
    if Image is None:
        return None
    key = (token, size)
    if key in _CACHE:
        _CACHE.move_to_end(key)
        return _CACHE[key]
    try:
        img = Image.open(io.BytesIO(data))
        img.draft("RGB", (size * 2, size * 2))  # JPEGs decode at a fraction of the size
        img = ImageOps.exif_transpose(img)
        img.thumbnail((size, size))
        has_alpha = img.mode in ("RGBA", "LA", "P")
        out = io.BytesIO()
        if has_alpha:
            img.convert("RGBA").save(out, "PNG", optimize=True)
            result = (out.getvalue(), "image/png")
        else:
            img.convert("RGB").save(out, "JPEG", quality=82, optimize=True)
            result = (out.getvalue(), "image/jpeg")
    except Exception:  # a corrupt, too-large or unsupported image
        return None
    _CACHE[key] = result
    while len(_CACHE) > _CACHE_MAX:
        _CACHE.popitem(last=False)
    return result
