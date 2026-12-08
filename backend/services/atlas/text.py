"""Atlas narrativo · reading the author's text without touching it (Fase 3). Pure functions, no database.

Every position returned here is an exact offset into the ORIGINAL text: folding (lowercase, no accents,
ñ kept) works character by character, so the folded text has the same length as the original.
Media lines ([[imagen:…]], [[audio:…]], [[salto]]) are blanked out with spaces of the same length:
they are never read as words, and offsets stay those of the stored writing.
"""
import hashlib
import re
import unicodedata

from .themes import STOP

MEDIA_LINE = re.compile(r"^[ \t]*\[\[(?:(?:imagen|audio):[0-9a-f]{32}(?:\|[^\]\r\n]*)?|salto)\]\][ \t]*$", re.MULTILINE)
QUOTE_MAX = 160
# Forms of address that may stand before a name: «doña Rosa», «la tía Rosa», «el señor Ruiz».
TITLES = ("don", "doña", "señor", "señora", "señorita", "el señor", "la señora", "la señorita", "el tío", "la tía",
          "tío", "tía", "doctor", "doctora", "el doctor", "la doctora", "padre", "madre", "fray", "sor", "el padre",
          "la madre", "abuelo", "abuela", "el abuelo", "la abuela", "capitán", "el capitán", "coronel", "el coronel")
_WORD = re.compile(r"[^\W\d_]+(?:['’][^\W\d_]+)?", re.UNICODE)
_OPENERS = set("mañana ayer hoy anoche tarde pronto dos tres cuatro cinco seis siete ocho nueve diez años dias meses semanas "
               "horas nadie alguien todos todas cada mientras aunque quizas acaso ojala señor señora don doña".split())
_SENT_END = re.compile(r"[.!?…:;\n—«\"“]")


def _fold_char(ch):
    if ch in "ñÑ":
        return "ñ"
    low = ch.lower()
    if len(low) != 1:
        low = ch
    base = unicodedata.normalize("NFKD", low)
    base = "".join(c for c in base if not unicodedata.combining(c))
    return base if len(base) == 1 else low


def fold(text):
    """Lowercase, no accents, ñ kept; exactly one character out for each character in."""
    return "".join(_fold_char(c) for c in (text or ""))


def _titles():
    return tuple(sorted({fold(t) for t in TITLES}, key=len, reverse=True))


def fold_key(text):
    """The comparable key of a name: folded, trimmed, single spaces."""
    return re.sub(r"\s+", " ", fold(text)).strip()


def blank_media(content):
    """The text with its media lines turned into spaces (same length, same offsets)."""
    text = content or ""
    if "[[" not in text:
        return text
    return MEDIA_LINE.sub(lambda m: " " * len(m.group(0)), text)


def content_hash(text):
    return hashlib.sha256((text or "").encode("utf-8")).hexdigest()


def word_count(text):
    return len(_WORD.findall(text or ""))


# ── segmentation ─────────────────────────────────────────────────────────────

_SCENE_BREAK = re.compile(r"\n[ \t]*(?:\*[ \t]*){3,}[ \t]*\n|\n[ \t]*\n[ \t]*\n+")
_PARA_BREAK = re.compile(r"\n[ \t]*\n")
_SENTENCE = re.compile(r"[^.!?…\n]+(?:[.!?…]+[»\"”’)]*|\n|$)")


def _spans(text, breaker, start=0, end=None):
    end = len(text) if end is None else end
    out, pos = [], start
    for m in breaker.finditer(text, start, end):
        if text[pos:m.start()].strip():
            out.append((pos, m.start()))
        pos = m.end()
    if text[pos:end].strip():
        out.append((pos, end))
    return out


def scenes(text):
    """(start, end) of each scene: parts split by a line of *** or by two or more blank lines."""
    return _spans(text, _SCENE_BREAK)


def paragraphs(text):
    return _spans(text, _PARA_BREAK)


def sentences(text, start=0, end=None):
    end = len(text) if end is None else end
    out = []
    for m in _SENTENCE.finditer(text, start, end):
        s, e = m.start(), m.end()
        while s < e and text[s].isspace():
            s += 1
        while e > s and text[e - 1].isspace():
            e -= 1
        if e > s:
            out.append((s, e))
    return out


def verses(text):
    """In a poem every non-empty line is a unit."""
    out, pos = [], 0
    for line in text.split("\n"):
        if line.strip():
            out.append((pos, pos + len(line.rstrip("\r"))))
        pos += len(line) + 1
    return out


def segment(text, poem=False):
    """{'scenes', 'paragraphs', 'sentences'} as offset pairs; in a poem 'sentences' are the verses."""
    return {"scenes": scenes(text), "paragraphs": paragraphs(text), "sentences": verses(text) if poem else sentences(text)}


def unit_of(spans, pos):
    """Index of the span that contains `pos` (binary search), or -1."""
    lo, hi = 0, len(spans) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        s, e = spans[mid]
        if pos < s:
            hi = mid - 1
        elif pos >= e:
            lo = mid + 1
        else:
            return mid
    return -1


def quote_around(text, start, end, limit=QUOTE_MAX):
    """The sentence around a match, cut to `limit` characters keeping the match inside."""
    s = start
    while s > 0 and text[s - 1] not in ".!?…\n" and start - s < limit:
        s -= 1
    e = end
    while e < len(text) and text[e] not in ".!?…\n" and e - s < limit:
        e += 1
    if e < len(text) and text[e] in ".!?…":
        e += 1
    if e - s > limit:
        room = max(0, limit - (end - start))
        s = max(s, start - room // 2)
        e = min(e, s + limit)
    return text[s:e].strip()[:limit]


# ── mentions ────────────────────────────────────────────────────────────────


class Matcher:
    """All the forms of the book's cards in one pattern over the folded text.

    `forms` is [(form text, entity_id, alias_id or None)]. A form matches as a whole word, with an optional
    plural ending (-s / -es) and an optional form of address before it (included in the span).
    The longest form wins where two overlap ("Ana María" over "Ana").
    """

    def __init__(self, forms):
        self.by_key = {}
        for form, entity_id, alias_id in forms:
            key = fold_key(form)
            if len(key) < 2:
                continue
            self.by_key.setdefault(key, (entity_id, alias_id))
            for t in _titles():  # a name stored with its title also answers without it: «Don Julián» → «Julián»
                if key.startswith(t + " ") and len(key) > len(t) + 3:
                    self.by_key.setdefault(key[len(t) + 1:], (entity_id, alias_id))
        keys = sorted(self.by_key, key=len, reverse=True)
        self.pattern = None
        if keys:
            body = "|".join(r"\s+".join(re.escape(p) for p in k.split(" ")) for k in keys)
            titles = "|".join(r"\s+".join(re.escape(p) for p in t.split(" ")) for t in _titles())
            self.pattern = re.compile(r"(?<![\w])(?P<title>(?:" + titles + r")\s+)?(?P<name>" + body + r")(?P<plural>e?s)?(?![\w])")

    def find(self, text, folded=None):
        """[(start, end, entity_id, alias_id)] — `start` includes a form of address, `end` a plural ending."""
        if self.pattern is None:
            return []
        folded = fold(text) if folded is None else folded
        out = []
        for m in self.pattern.finditer(folded):
            key = re.sub(r"\s+", " ", m.group("name"))
            hit = self.by_key.get(key)
            if hit is None:
                continue
            out.append((m.start(), m.end(), hit[0], hit[1]))
        return out


# ── names nobody registered (never in poems) ─────────────────────────────────


_VERB_IRREGULAR = set("fue era estaba estuvo tuvo tenia hizo dijo vino puso pudo quiso supo sabia habia iba dio vio quedo sintio "
                      "dice tiene hace sabe quiere puede esta va viene mira piensa".split())


def _looks_verb(word):
    """A third-person verb, by shape: «llegó», «miraba», «sabía», or a common irregular form. Used only after a name."""
    f = fold_key(word)
    return f in _VERB_IRREGULAR or (len(f) >= 4 and (word.endswith("ó") or f.endswith(("aba", "aban", "ia", "ian"))))


def name_candidates(text, known_keys=(), min_count=3):
    """{key: (display, count, first_start, first_end)} for capitalised words (or runs of them, «Juan Pérez»)
    that do not open a sentence, appear at least `min_count` times and are not known. A heuristic."""
    known = set(known_keys) | {w for k in known_keys for w in k.split()}
    found = {}
    words = list(_WORD.finditer(text))

    def opens(k):  # nothing but spaces back to the start of the text or a sentence mark (no slicing: long chapters)
        p = words[k].start() - 1
        while p >= 0 and text[p].isspace() and text[p] != "\n":
            p -= 1
        return p < 0 or bool(_SENT_END.match(text[p]))

    def run2(k):  # «Sienne Vael»: a capitalised word followed by another, one space apart
        n = words[k + 1] if k + 1 < len(words) else None
        if n and n.group(0)[0].isupper() and text[words[k].end():n.start()] == " ":
            return fold_key(words[k].group(0) + " " + n.group(0))
        return None

    mid_caps = {fold_key(m.group(0)) for k, m in enumerate(words) if m.group(0)[0].isupper() and not opens(k)}
    lower = {fold_key(m.group(0)) for m in words if m.group(0)[0].islower()}
    start_runs = {}
    for k, m in enumerate(words):
        if m.group(0)[0].isupper() and opens(k) and run2(k):
            start_runs[run2(k)] = start_runs.get(run2(k), 0) + 1
    i = 0
    while i < len(words):
        m = words[i]
        w = m.group(0)
        if not (w[0].isupper() and len(w) >= 3):
            i += 1
            continue
        if opens(i):
            # a sentence opens with a capital anyway. A run of capitalised words there is a name only when its first word
            # is not a function word or a common opener and it shows elsewhere as a name: capitalised inside a sentence,
            # or the same run opening two sentences («Sienne Vael llegó… Sienne Vael dijo…»; not «Vino Macondo»).
            # A single word there (Bloque 3: «Lena llegó…») is a name when it is never written in lowercase in the text and
            # it is capitalised inside a sentence somewhere, or a verb in the third person follows it («Lena buscó»).
            r, k0 = run2(i), fold_key(w)
            plain = k0 not in STOP and k0 not in _OPENERS and not k0.endswith("mente")
            if r:
                ok = plain and (k0 in mid_caps or start_runs.get(r, 0) >= 2)
            else:
                nxt = words[i + 1].group(0) if i + 1 < len(words) else ""
                ok = plain and k0 not in lower and (k0 in mid_caps or (nxt[:1].islower() and _looks_verb(nxt)))
            if not ok:
                i += 1
                continue
        j, end = i, m.end()
        while j + 1 < len(words):  # «Juan Pérez», «Ana María»: capitalised words separated by one space
            n = words[j + 1]
            if n.group(0)[0].isupper() and text[end:n.start()] == " ":
                j, end = j + 1, n.end()
            else:
                break
        display = text[m.start():end]
        key = fold_key(display)
        i = j + 1
        if key in known or all(p in STOP or p in known for p in key.split()):
            continue
        if key in found:
            d, c, s, e = found[key]
            found[key] = (d, c + 1, s, e)
        else:
            found[key] = (display, 1, m.start(), end)
    return {k: v for k, v in found.items() if v[1] >= min_count}
