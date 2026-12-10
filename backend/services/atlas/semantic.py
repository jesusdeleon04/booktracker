"""Atlas narrativo · semantic families, the pure part (10 Dec 2026): terms, light stemming and matching over the text.

A family is the author's: a canonical term, its variants (other forms she lists) and the terms of its semantic field. This
module only reads text with them; no database, no network, no model, no API key: rules and a light Spanish stemmer.

Three kinds of match, each with its word as it stands in the passage (`termino_texto`):

* `exacta`: the canonical term itself (accents, capitals and a plural ending folded away, like the Matcher of the Atlas);
* `variante_morfologica`: a variant she lists, or a word that shares the canonical's (or a variant's) stem by rule
  (sombra · sombras · sombrío; lluvia · lluvias): inflection, gender, diminutives and a few derivational endings;
* `campo_semantico`: a term of the field she lists (duelo, lágrimas, velorio around «luto»).

Against noise: a term that is too short, or an empty word or connector, is ignored (and the family says so); a stem has to be at
least MIN_STEM letters (casa/caso never meet); a lone field term does not count: it counts only in a paragraph that holds at
least MIN_FIELD_TERMS different terms of the family (the engine's threshold, in services/atlas_families.py), and a field term
that fills more than DF_MAX of the paragraphs of a long book is a connector, not a field.

Every position is an exact offset into the original text (folding is character by character: the folded text is as long).
"""
import bisect
import re
from collections import defaultdict

from . import text as T
from .themes import STOP

MIN_TERM = 3          # letters of a single-word term
MIN_STEM = 5          # letters of a stem to match words by it (a shorter stem meets too many words)
MIN_FIELD_TERMS = 2   # different terms of the family in a paragraph for its field terms to count
DF_MAX = 0.30         # a field term in more than this share of the paragraphs (books of DF_MIN_UNITS or more) is a connector
DF_MIN_UNITS = 12
MATCH_TYPES = ("exacta", "variante_morfologica", "campo_semantico")
_RANK = {"exacta": 0, "variante_morfologica": 1, "campo_semantico": 2}
CONNECTORS = set("""
pero aunque sino porque cuando donde como mientras entonces luego ademas tambien asi aqui alli esto eso aquello cada todo nada
algo mismo otro otra otros otras mas menos muy tan ya aun si no ni que de la el los las un una unos unas con sin por para sobre
entre hacia desde hasta tras ante bajo segun cual quien cuyo cuya este esta estos estas ese esa esos esas aquel aquella
""".split())
_WORD = re.compile(r"[^\W\d_]+", re.UNICODE)

_DERIV = ("amiento", "imiento", "mente", "acion", "icion", "adora", "ador", "idad", "ismo", "ista", "osa", "oso", "illa", "illo",
          "ita", "ito", "ica", "ico", "ona", "azo", "aza")
_VERB = ("aron", "ieron", "ando", "iendo", "aban", "ados", "adas", "ado", "ada", "ido", "ida", "aba", "ian", "ia", "an", "en",
         "ar", "er", "ir")


def stem(word):
    """A light Spanish stem by rule: plural, derivational and verbal endings, then the final vowels (so sombra, sombras and
    sombrío share «sombr», and sombrero does not). Never shorter than MIN_STEM letters: a word whose stem would be shorter keeps
    the longest form that still is."""
    w = T.fold_key(word)
    if " " in w or len(w) < MIN_TERM:
        return w
    cur = w
    if cur.endswith("ces") and len(cur) - 3 + 1 >= MIN_STEM:
        cur = cur[:-3] + "z"
    elif cur.endswith("es") and len(cur) - 2 >= MIN_STEM and cur[-3] not in "aeiou":
        cur = cur[:-2]
    elif cur.endswith("s") and len(cur) - 1 >= MIN_STEM:
        cur = cur[:-1]
    for group in (_DERIV, _VERB):
        for suf in group:
            if cur.endswith(suf) and len(cur) - len(suf) >= MIN_STEM:
                cur = cur[:-len(suf)]
                break
    while len(cur) > MIN_STEM and cur[-1] in "aeiou":
        cur = cur[:-1]
    return cur


def ignored_reason(term):
    """Why a term is not worth looking for (None when it is): too short, an empty word or a connector."""
    k = T.fold_key(term)
    words = k.split()
    if not words:
        return "vacío"
    if len(words) == 1:
        if len(k) < MIN_TERM:
            return "demasiado corto"
        if k in STOP or k in CONNECTORS:
            return "palabra vacía o conector"
    elif all(w in STOP or w in CONNECTORS or len(w) < MIN_TERM for w in words):
        return "palabra vacía o conector"
    return None


def normalize_terms(items, limit=40, size=60):
    """The author's list as clean strings: trimmed, single spaces, no duplicates (folded), within limits."""
    out, seen = [], set()
    for it in items or []:
        if not isinstance(it, str):
            continue
        s = re.sub(r"\s+", " ", it).strip()[:size]
        k = T.fold_key(s)
        if s and k not in seen:
            seen.add(k)
            out.append(s)
        if len(out) >= limit:
            break
    return out


def family_terms(fam):
    """{folded term: type} of one family, with the canonical first: exacta > variante > campo; terms not worth looking for
    (and the author's exclusions) apart in the second value: [(term, reason)]."""
    terms, ignored = {}, []
    exclude = {T.fold_key(x) for x in fam.get("exclude") or []}
    for kind, items in (("exacta", [fam.get("canonical")]), ("variante_morfologica", fam.get("variants")), ("campo_semantico", fam.get("field"))):
        for raw in items or []:
            if not raw:
                continue
            k = T.fold_key(raw)
            reason = "excluido por ti" if k in exclude else ignored_reason(raw)
            if reason:
                ignored.append((raw, reason))
            elif k not in terms or _RANK[kind] < _RANK[terms[k]]:
                terms[k] = kind
    return terms, ignored


def _excluded(word, exclude):
    """A word the author excluded, with or without its plural ending."""
    return bool(exclude) and (word in exclude or word[:-1] in exclude or word[:-2] in exclude)


class FamilyMatcher:
    """Every family of the book in one pass over the folded text. `find` -> [hit] with, for each hit, the family key, the folded
    term that matched, its type and whether the author declared it (canonical, variant or field) or the stem rule found it."""

    def __init__(self, families):
        self.families = [f for f in families if not f.get("hidden")]
        self.terms = {}      # folded term -> [(family key, type)]
        self.stems = defaultdict(list)  # stem -> [(family key, canonical folded)]
        self.exclude = defaultdict(set)
        self.ignored = {}
        for f in self.families:
            terms, ignored = family_terms(f)
            self.ignored[f["key"]] = ignored
            self.exclude[f["key"]] = {T.fold_key(x) for x in f.get("exclude") or []}
            for k, kind in terms.items():
                self.terms.setdefault(k, []).append((f["key"], kind))
                if kind in ("exacta", "variante_morfologica") and " " not in k:
                    s = stem(k)
                    if len(s) >= MIN_STEM:
                        self.stems[s].append((f["key"], k))
        keys = sorted(self.terms, key=len, reverse=True)
        self.pattern = None
        if keys:
            body = "|".join(r"\s+".join(re.escape(p) for p in k.split(" ")) for k in keys)
            self.pattern = re.compile(r"(?<![\w])(?P<name>" + body + r")(?P<plural>e?s)?(?![\w])")

    def find(self, text, folded=None):
        """[{start, end, key (folded term or ~stem), family, type, declared}] sorted by position; a word that belongs to several
        families yields one hit for each."""
        if not self.families:
            return []
        folded = T.fold(text) if folded is None else folded
        out, covered = [], []
        if self.pattern is not None:
            for m in self.pattern.finditer(folded):
                key = re.sub(r"\s+", " ", m.group("name"))
                covered.append((m.start(), m.end()))
                for fam, kind in self.terms.get(key, ()):
                    out.append({"start": m.start(), "end": m.end(), "key": key, "family": fam, "type": kind, "declared": True})
        if self.stems:
            starts = [c[0] for c in covered]
            for m in _WORD.finditer(folded):
                w = m.group(0)
                if len(w) < MIN_STEM or w in STOP or w in CONNECTORS:
                    continue
                st = stem(w)
                homes = self.stems.get(st)
                if not homes:
                    continue
                i = bisect.bisect_right(starts, m.start()) - 1
                if i >= 0 and covered[i][0] <= m.start() < covered[i][1]:
                    continue  # the phrase pattern already read these letters
                for fam, base in homes:
                    if _excluded(w, self.exclude[fam]) or w == base:
                        continue
                    out.append({"start": m.start(), "end": m.end(), "key": "~" + st, "family": fam, "type": "variante_morfologica",
                                "declared": False})
        out = [h for h in out if not _excluded(folded[h["start"]:h["end"]].strip(), self.exclude[h["family"]])]
        out.sort(key=lambda h: (h["start"], h["end"], h["family"]))
        return out


def cut_quote(text, hit_start, hit_end, spans):
    """The sentence that holds a hit as (start, end) offsets into `text`, trimmed of blanks and cut to QUOTE_MAX around the hit,
    so that text[start:end] is the quote exactly."""
    i = T.unit_of(spans, hit_start)
    s, e = spans[i] if i >= 0 else (hit_start, hit_end)
    if e - s > T.QUOTE_MAX:
        room = max(0, T.QUOTE_MAX - (hit_end - hit_start))
        s = max(s, hit_start - room // 2)
        e = min(e, s + T.QUOTE_MAX)
    while s < e and text[s].isspace():
        s += 1
    while e > s and text[e - 1].isspace():
        e -= 1
    return s, e
