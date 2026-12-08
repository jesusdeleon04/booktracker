"""
Estimate a poem's form from its shape and, in Spanish, its metre.

Always an estimate: syllable counting uses spelling only (synalepha is assumed
between vowels), so the interface must say so.
"""
import re
import unicodedata

FORMS = {"soneto": "Soneto", "romance": "Romance", "haiku": "Haiku", "verso-libre": "Verso libre"}

_VOWELS = "aeiouáéíóúü"
_ACCENTED = "áéíóú"
_STRONG = "aeoáéó"


def _strip_accents(text):
    return "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c))


def _words(line):
    return re.findall(r"[a-záéíóúüñ]+", line.lower())


def _nuclei(word):
    """Start positions of the syllable nuclei: diphthongs count once, hiatus twice."""
    w = re.sub(r"(?<=[qg])u(?=[eéií])", "", word)  # silent u in que, qui, gue, gui
    w = re.sub(r"y(?![aeiouáéíóú])", "i", w)  # y as a vowel
    out, previous = [], ""
    for i, c in enumerate(w):
        if c in _VOWELS:
            hiatus = (previous in _STRONG and c in _STRONG) or c in "íú" or previous in "íú"
            if not previous or hiatus:
                out.append(i)
            previous = c
        else:
            previous = "" if c != "h" or not previous else previous
    return out, w


def _stress_from_end(word):
    """1 = stressed last syllable, 2 = penultimate, 3 = earlier."""
    nuclei, w = _nuclei(word)
    for i, c in enumerate(w):
        if c in _ACCENTED:
            return min(3, sum(1 for n in nuclei if n >= i) or 1)
    if len(nuclei) < 2:
        return 1
    return 2 if word[-1] in "aeiouns" else 1


def syllables(line):
    """Metrical syllables of a Spanish verse."""
    words = _words(line)
    if not words:
        return 0
    total = 0
    for i, word in enumerate(words):
        total += max(1, len(_nuclei(word)[0])) if any(c in _VOWELS + "y" for c in word) else 0
        # In «rosa y azucena» the «y» leans on the next word: only one synalepha.
        leans = word == "y" and i + 1 < len(words) and words[i + 1].lstrip("h")[:1] in _VOWELS
        # A final «y» after a vowel («soy», «rey», «hay») is a consonant before the next vowel (so-yun, re-yor): no synalepha.
        # Only the conjunction «y» on its own joins like a vowel.
        prev = words[i - 1] if i else ""
        if i and not leans and (prev[-1] in _VOWELS or prev == "y"):
            start = word[1:] if word.startswith("h") else word
            if start and (start[0] in _VOWELS or start == "y"):
                total -= 1  # synalepha
    last = _stress_from_end(words[-1])
    return total + (1 if last == 1 else -1 if last >= 3 else 0)


def _rhyme_tail(line):
    """(consonant rhyme, assonance) from the stressed vowel of the last word."""
    words = _words(line)
    if not words:
        return "", ""
    nuclei, w = _nuclei(words[-1])
    if not nuclei:
        return "", ""
    start = nuclei[-min(_stress_from_end(words[-1]), len(nuclei))]
    tail = w[start:]
    while len(tail) > 1 and tail[0] in "iuü" and tail[1] in _VOWELS:
        tail = tail[1:]
    tail = _strip_accents(tail)
    vowels = [c for c in tail if c in "aeiou"]
    return tail, "".join(vowels[:1] + vowels[-1:]) if len(vowels) > 1 else "".join(vowels)


def detect(lines, lang="es"):
    """A key of FORMS, or None when the shape doesn't say."""
    verses = [l.strip() for l in lines or [] if l.strip()]
    n = len(verses)
    if n < 3:
        return None
    if lang != "es":
        return "soneto" if n == 14 and _stanza_shape(lines) in ([4, 4, 3, 3], [4, 4, 4, 2], [8, 6]) else None
    counts = [syllables(v) for v in verses]
    middle = sorted(counts)[n // 2]
    tails = [_rhyme_tail(v) for v in verses]
    rhymed = sum(1 for i, (tail, _) in enumerate(tails)
                 if len(tail) > 1 and any(tail == other for j, (other, _) in enumerate(tails) if j != i and abs(i - j) <= 4)) / n
    if n == 14 and 10 <= middle <= 14 and rhymed >= 0.55:
        return "soneto"
    if n == 3 and all(abs(c - t) <= 1 for c, t in zip(counts, (5, 7, 5))):
        return "haiku"
    if n >= 8 and sum(1 for c in counts if 7 <= c <= 9) / n >= 0.8:
        evens = [tails[i][1] for i in range(1, n, 2)]
        common = max(set(evens), key=evens.count)
        odds = [tails[i][1] for i in range(0, n, 2)]
        if common and evens.count(common) / len(evens) >= 0.7 and odds.count(common) / len(odds) < 0.5:
            return "romance"
    if n >= 6:
        mean = sum(counts) / n
        spread = (sum((c - mean) ** 2 for c in counts) / n) ** 0.5
        if spread >= 3 and rhymed < 0.25:
            return "verso-libre"
    return None


def _stanza_shape(lines):
    shape, size = [], 0
    for line in lines:
        if line.strip():
            size += 1
        elif size:
            shape.append(size)
            size = 0
    return shape + ([size] if size else [])
