"""Atlas narrativo · recurring motifs and lexicon themes in PROSE (Bloque 3, 8 Dec 2026). Pure, no database.

The lab (themes.analyze_themes) already counted these; the book's Atlas never used them for prose. Here the same rules
feed proposals, each with a quote of the text and method `estadistica`:

* motif: a content word (3+ letters, not a function word, never a name: a word the text never writes in lowercase is a
  name, and the words of the book's cards are left out), used as a noun at least once (right after an article or a
  determiner: «el faro», «una carta»; this keeps verbs and adjectives out), that appears in at least MIN_DF writings — 2 in books of fewer
  than 4 writings, else 40 % of them — and at least 3 times in all, as themes.analyze_themes declares. Plurals join their
  singular. At most MAX_MOTIFS, most widespread first.
* lexicon theme: the app's vocabulary lists (services/taxonomy.lexicon_themes) found in at least 2 writings and at least
  THEME_MIN_WORDS words in all. It is a count of words from a list, not a reading of the theme, and it says so.
"""
import math
import re

from .text import fold, quote_around
from .roles import PERSON  # a person noun («mujer», «viejo») is a figure, not a motif (services/atlas/roles.py)
from .themes import STOP, _merge_plurals

MAX_MOTIFS = 8
MAX_THEMES = 4
THEME_MIN_WORDS = 5
THEME_MIN_DISTINCT = 2
_WORD = re.compile(r"[^\W\d_]+", re.UNICODE)
ARTICLES = set("el la los las un una unos unas del al su sus mi mis tu tus este esta estos estas ese esa esos esas aquel aquella".split())


def min_df(n):
    return 2 if n < 4 else max(2, math.ceil(n * 0.4))


def prose_motifs(writings, banned=()):
    """writings: [{'writing_id', 'text'}] in reading order. -> {key: {display, count, poems (= writings), writing_id, start, end,
    quote, rule}} in the shape of motifs.recurring_motifs, so the same reconciler stores them."""
    banned = set(banned)
    lower, upper_only, nouns = set(), set(), set()
    per = []
    for w in writings:
        toks = []
        prev = ""
        for m in _WORD.finditer(w["text"]):
            word = m.group(0)
            k = fold(word)
            if word[0].islower():
                lower.add(k)
            if prev in ARTICLES:
                nouns.add(k)
            prev = k
            toks.append((k, m.start(), m.end()))
        per.append(toks)
    for toks in per:
        upper_only.update(k for k, _s, _e in toks if k not in lower)
    df, count, first = {}, {}, {}
    for w, toks in zip(writings, per):
        seen = set()
        for k, s, e in toks:
            if len(k) < 3 or k in STOP or k in banned or k in upper_only or k in PERSON or (k not in nouns and k.rstrip("s") not in nouns):
                continue
            count[k] = count.get(k, 0) + 1
            seen.add(k)
            if k not in first:
                first[k] = (w["writing_id"], s, e, quote_around(w["text"], s, e), w["text"][s:e].lower())
        for k in seen:
            df[k] = df.get(k, 0) + 1
    for plural, single in _merge_plurals(count).items():
        if plural in count and single in count:
            count[single] += count.pop(plural)
            df[single] = max(df[single], df.pop(plural, 0))
            first.pop(plural, None)
    n = len(writings)
    need = min_df(n)
    keep = [k for k in count if df.get(k, 0) >= need and count[k] >= 3]
    keep.sort(key=lambda k: (-df[k], -count[k], k))
    out = {}
    for k in keep[:MAX_MOTIFS]:
        wid, s, e, q, display = first[k]
        out[k] = {"display": display, "count": count[k], "poems": df[k], "writing_id": wid, "start": s, "end": e, "quote": q,
                  "rule": f"palabra en {need} o más escritos y 3 o más veces (no es un nombre)"}
    return out


def lexicon_themes(writings):
    """-> [{'theme', 'label', 'byWriting', 'total', 'writings', 'words', 'writing_id', 'start', 'end', 'quote', 'word'}] for the
    themes past the threshold: words of its list in 2 or more writings, THEME_MIN_WORDS or more in all, and at least
    THEME_MIN_DISTINCT different words of the list (a single frequent word, «nada», is not a theme)."""
    try:
        from services.taxonomy import THEMES, _LEXICON
    except ImportError:  # outside the backend
        return []
    labels = {t["key"]: t["label"] for t in THEMES}
    arc, quote, distinct = {}, {}, {}
    for i, w in enumerate(writings):
        for m in _WORD.finditer(w["text"]):
            k = fold(m.group(0))
            themes = _LEXICON.get(k) or (k.endswith("s") and _LEXICON.get(k[:-1])) or ()
            for theme in themes:
                arc.setdefault(theme, [0] * len(writings))[i] += 1
                distinct.setdefault(theme, set()).add(k.rstrip("s"))
                if theme not in quote:
                    quote[theme] = (w["writing_id"], m.start(), m.end(), quote_around(w["text"], m.start(), m.end()), m.group(0))
    out = []
    for theme, row in arc.items():
        spread = sum(1 for x in row if x)
        if spread >= 2 and sum(row) >= THEME_MIN_WORDS and len(distinct[theme]) >= THEME_MIN_DISTINCT:
            wid, s, e, q, word = quote[theme]
            out.append({"theme": theme, "label": labels.get(theme, theme), "byWriting": row, "total": sum(row), "writings": spread,
                        "words": sorted(distinct[theme])[:8], "writing_id": wid, "start": s, "end": e, "quote": q, "word": word})
    out.sort(key=lambda r: (-r["total"], r["theme"]))
    return out[:MAX_THEMES]
