"""
Vectors for books and poems, in one shared space.

* "lex" (default): pure Python, no network, no model. The first dimensions are
  the app's themes and genres (so a Spanish poem and an English synopsis can
  meet), the rest hashed word stems. A vector is a sparse {index: value} dict.
* "onnx" (BOOKTRACKER_EMBEDDINGS=onnx + requirements-embeddings.txt): a
  multilingual sentence model through FastEmbed. A vector is a list of floats.
  It is computed in a background thread, never inside a request; until a vector
  is ready callers get None and fall back to "lex".

Vectors from different models are never compared.
"""
import math
import queue
import struct
import threading
import zlib
from collections import OrderedDict
from functools import lru_cache

from .rec_config import CONFIG
from .taxonomy import GENRES, THEMES, lexicon_themes
from .text import STOPWORDS, fold

LEX, ONNX = "lex", "onnx"
_THEME_IDX = {t["key"]: i for i, t in enumerate(THEMES)}
_GENRE_IDX = {g["key"]: len(THEMES) + i for i, g in enumerate(GENRES)}
_OFFSET = len(THEMES) + len(GENRES)


def _normalise(vec, scale=1.0):
    norm = math.sqrt(sum(v * v for v in vec.values()))
    return {k: v * scale / norm for k, v in vec.items()} if norm else {}


def _stem(word):
    return word[:6]


@lru_cache(maxsize=4096)
def _lexical(text, themes, genres):
    concepts = {}
    for key, hits in lexicon_themes(text).items():
        concepts[_THEME_IDX[key]] = min(1.0, hits / 3)
    for pos, key in enumerate(themes):
        if key in _THEME_IDX:
            concepts[_THEME_IDX[key]] = concepts.get(_THEME_IDX[key], 0.0) + 1.0 / (1 + 0.3 * pos)
    for pos, key in enumerate(genres[:3]):
        if key in _GENRE_IDX:
            concepts[_GENRE_IDX[key]] = (1.0, 0.7, 0.5)[pos] * 0.6
    words = {}
    for word in fold(text).split():
        if len(word) >= 4 and word not in STOPWORDS and not word.isdigit():
            slot = _OFFSET + zlib.crc32(_stem(word).encode("utf-8")) % CONFIG.hash_dims
            words[slot] = words.get(slot, 0.0) + 1.0
    words = {k: 1.0 + math.log(v) for k, v in words.items()}
    merged = _normalise(concepts, 0.8)
    merged.update(_normalise(words, 0.6))
    return _normalise(merged)


def lexical(text="", themes=(), genres=()):
    """Deterministic and cached. The returned dict must not be mutated."""
    return _lexical((text or "")[:3000], tuple(themes or ()), tuple(genres or ()))


def item_text(title="", description="", terms=()):
    return " ".join(p for p in (title, description, " ".join(list(terms or ())[:25])) if p)


def book_text(book):
    return item_text(book.get("title"), book.get("description"), book.get("terms") or book.get("categories"))


# ── similarity and centroids ────────────────────────────────────────────────


def similarity(a, b):
    """Cosine in [-1, 1]; 0 when either is missing or they come from different models."""
    if not a or not b or isinstance(a, dict) != isinstance(b, dict):
        return 0.0
    if isinstance(a, dict):
        if len(b) < len(a):
            a, b = b, a
        dot = sum(v * b.get(k, 0.0) for k, v in a.items())
        na = math.sqrt(sum(v * v for v in a.values()))
        nb = math.sqrt(sum(v * v for v in b.values()))
    else:
        dot = sum(x * y for x, y in zip(a, b))
        na = math.sqrt(sum(x * x for x in a))
        nb = math.sqrt(sum(x * x for x in b))
    return dot / (na * nb) if na and nb else 0.0


def centroid(weighted):
    """Weighted mean of [(vector, weight)] (all from one model); None when empty."""
    weighted = [(v, w) for v, w in weighted if v and w > 0]
    if not weighted:
        return None
    total = sum(w for _, w in weighted)
    if isinstance(weighted[0][0], dict):
        out = {}
        for vec, w in weighted:
            if not isinstance(vec, dict):
                continue
            for k, v in vec.items():
                out[k] = out.get(k, 0.0) + v * w / total
        return out or None
    out = [0.0] * len(weighted[0][0])
    for vec, w in weighted:
        if isinstance(vec, list) and len(vec) == len(out):
            for i, v in enumerate(vec):
                out[i] += v * w / total
    return out


# ── storage ─────────────────────────────────────────────────────────────────


def pack(vec):
    if not vec:
        return None
    if isinstance(vec, dict):
        return b"".join(struct.pack("<Hf", k, v) for k, v in sorted(vec.items()))
    return struct.pack(f"<{len(vec)}f", *vec)


def unpack(blob, model):
    if not blob:
        return None
    try:
        if model == LEX:
            return {k: v for k, v in struct.iter_unpack("<Hf", blob)}
        return list(struct.unpack(f"<{len(blob) // 4}f", blob))
    except struct.error:
        return None


# ── optional model ──────────────────────────────────────────────────────────

_ready = OrderedDict()  # text -> vector
_ready_lock = threading.Lock()
_pending = queue.Queue(maxsize=500)
_worker = None
_model = None
_disabled = False


def _load_model():
    from fastembed import TextEmbedding

    if CONFIG.onnx_model == "intfloat/multilingual-e5-small-int8":
        from fastembed.common.model_description import ModelSource, PoolingType

        TextEmbedding.add_custom_model(
            model=CONFIG.onnx_model, pooling=PoolingType.MEAN, normalization=True,
            sources=ModelSource(hf="Xenova/multilingual-e5-small"), dim=384, model_file="onnx/model_int8.onnx")
    return TextEmbedding(model_name=CONFIG.onnx_model, threads=1)


def _run():
    global _model, _disabled
    while True:
        text = _pending.get()
        try:
            if _model is None:
                _model = _load_model()
            vec = [float(x) for x in next(iter(_model.embed(["query: " + text])))]
            with _ready_lock:
                _ready[text] = vec
                while len(_ready) > 2000:
                    _ready.popitem(last=False)
        except Exception as exc:  # no package, no network, no memory: stay lexical
            print(f"[embeddings] modelo no disponible, se usa el backend léxico: {exc}")
            _disabled = True
            return
        finally:
            _pending.task_done()


def model_vector(text, config=None):
    """The model's vector if already computed; otherwise queue it and return None."""
    global _worker
    config = config or CONFIG
    if config.embeddings != ONNX or _disabled or not text:
        return None
    text = text[:2000]
    with _ready_lock:
        if text in _ready:
            _ready.move_to_end(text)
            return _ready[text]
        if _worker is None:
            _worker = threading.Thread(target=_run, name="embeddings", daemon=True)
            _worker.start()
    try:
        _pending.put_nowait(text)
    except queue.Full:
        pass
    return None
