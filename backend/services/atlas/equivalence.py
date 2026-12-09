"""Atlas narrativo · rules that read equivalences and causes in the text (Fase 4). Pure, no database.

Nothing here resolves pronouns. Every rule is a «regla» or a «heuristica» and says so:

* merge proposals between cards of the same kind: one name's tokens contained in the other's
  («Aureliano» ⊂ «Aureliano Buendía»), a short list of Spanish hypocoristics (Pepe ↔ José, Lola ↔ Dolores…),
  diminutives (Rosita ↔ Rosa, Juanito ↔ Juan) and appositions in the text («X, apodado Y», «conocido como»,
  «alias»).
* causal links inside one sentence, from connectors: «porque», «ya que», «puesto que», «debido a»,
  «a causa de», «gracias a» (what follows is the cause), «por eso», «por lo tanto», «así que», «de modo
  que» (what follows is the consequence), «para que» (what follows is the motive).
"""
import re

from .text import fold, fold_key

HYPOCORISTICS = {
    "jose": ("pepe", "pepito", "chepe"), "francisco": ("paco", "pancho", "curro", "paquito"), "dolores": ("lola", "lolita"),
    "concepcion": ("concha", "conchita"), "ignacio": ("nacho",), "guadalupe": ("lupe", "lupita"), "manuel": ("manolo", "manolito"),
    "rosario": ("charo", "chayo"), "enrique": ("quique",), "jesus": ("chucho", "chuy"), "antonio": ("toño", "tony"),
    "alejandro": ("alex",), "mercedes": ("meche",), "eduardo": ("lalo",), "luis": ("lucho",), "isabel": ("chabela", "isa"),
    "teresa": ("tere",), "graciela": ("chela",), "refugio": ("cuca",), "consuelo": ("chelo",), "rafael": ("rafa",),
    "fernando": ("nando",), "roberto": ("beto",), "alberto": ("beto",), "guillermo": ("memo",), "margarita": ("marga",),
}
_HYPO = {}
for _full, _shorts in HYPOCORISTICS.items():
    for _s in _shorts:
        _HYPO.setdefault(_s, set()).add(_full)
_DIMINUTIVE = re.compile(r"^(.+?)(?:c?it[oa]|ill[oa]|in[oa])$")
APPOSITION = re.compile(r",\s*(?:(?:a quien|al que|a la que)\s+(?:llamaban|decian|apodaban)|apodad[oa]|conocid[oa] como|"
                        r"llamad[oa]|alias|mejor conocid[oa] como)\s+", re.UNICODE)

CONNECTORS = [  # (folded connector, relation type, which side is the source)
    ("a causa de", "causa", "after"), ("debido a", "causa", "after"), ("gracias a", "causa", "after"),
    ("puesto que", "causa", "after"), ("ya que", "causa", "after"), ("porque", "causa", "after"),
    ("por lo tanto", "consecuencia", "before"), ("por eso", "consecuencia", "before"), ("asi que", "consecuencia", "before"),
    ("de modo que", "consecuencia", "before"), ("para que", "motivo", "before"),
]
_CONNECTOR_RE = re.compile(r"(?<!\w)(" + "|".join(re.escape(c) for c, _, _ in sorted(CONNECTORS, key=lambda x: -len(x[0]))) + r")(?!\w)")
_CONNECTOR = {c: (t, side) for c, t, side in CONNECTORS}


def _tokens(name):
    return [t for t in fold_key(name).split() if len(t) > 1]


def _stem_diminutive(token):
    m = _DIMINUTIVE.match(token)
    if not m or len(m.group(1)) < 2:
        return None
    return m.group(1)


def name_rule(a, b):
    """Why two names of the same kind may be the same card, or None: ('inclusion'|'hipocoristico'|'diminutivo')."""
    ta, tb = _tokens(a), _tokens(b)
    if not ta or not tb or ta == tb:
        return None
    short, long_ = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    if len(short) < len(long_) and all(t in long_ for t in short) and len(short[0]) >= 3:
        return "inclusion"
    if len(ta) == 1 and len(tb) == 1:
        x, y = ta[0], tb[0]
        if y in _HYPO.get(x, ()) or x in _HYPO.get(y, ()):
            return "hipocoristico"
        for s, full in ((x, y), (y, x)):
            stem = _stem_diminutive(s)
            if stem and (full.startswith(stem) and len(full) - len(stem) <= 2):
                return "diminutivo"
    return None


def appositions(text, matcher):
    """[(entity_a, entity_b, start, end)] where the text says «A, apodado B» (both already cards)."""
    folded = fold(text)
    hits = matcher.find(text, folded)
    out = []
    for m in APPOSITION.finditer(folded):
        before = [h for h in hits if h[1] <= m.start() and m.start() - h[1] <= 2]
        after = [h for h in hits if h[0] == m.end()]
        if before and after and before[-1][2] != after[0][2]:
            out.append((before[-1][2], after[0][2], before[-1][0], after[0][1]))
    return out


def causal_links(text, sentence_spans, hits):
    """[(source_entity, target_entity, type, connector, sentence_start, sentence_end)] inside single sentences.

    `hits` are mentions [(start, end, entity_id, alias_id)] of this text. The nearest card before the connector
    and the nearest after it are linked; the side that is the source depends on the connector."""
    folded = fold(text)
    out = []
    for s, e in sentence_spans:
        inside = [h for h in hits if h[0] >= s and h[1] <= e]
        if len(inside) < 2:
            continue
        for m in _CONNECTOR_RE.finditer(folded, s, e):
            before = [h for h in inside if h[1] <= m.start()]
            after = [h for h in inside if h[0] >= m.end()]
            if not before or not after:
                continue
            a, b = before[-1][2], after[0][2]
            if a == b:
                continue
            rtype, side = _CONNECTOR[m.group(1)]
            src, dst = (b, a) if side == "after" else (a, b)
            out.append((src, dst, rtype, text[m.start():m.end()], s, e))
            break  # one link per sentence: the first connector governs
    return out


# Bloque C2 · a connector that opens a sentence links it to the previous one of the same paragraph («Perdió el tren. Por
# eso llegó tarde.»): the last card of the first sentence → the first card of the second, at a declared distance of 1.
OPENERS = [("por eso", "consecuencia"), ("por ello", "consecuencia"), ("por lo tanto", "consecuencia"), ("asi que", "consecuencia"),
           ("de modo que", "consecuencia"), ("en consecuencia", "consecuencia"), ("de ahi que", "consecuencia"),
           ("por esa razon", "consecuencia"), ("por culpa de eso", "consecuencia"), ("a raiz de eso", "consecuencia")]
_OPENER_RE = re.compile(r"\W*(" + "|".join(re.escape(c) for c, _ in sorted(OPENERS, key=lambda x: -len(x[0]))) + r")(?!\w)")
_OPENER = dict(OPENERS)


def causal_links_across(text, sentence_spans, paragraph_spans, hits):
    """[(source, target, type, connector, start of the first sentence, end of the second, distance)] between two sentences
    in a row of one paragraph, when the second opens with a connector of consequence."""
    folded = fold(text)
    out = []
    for (s1, e1), (s2, e2) in zip(sentence_spans, sentence_spans[1:]):
        if not any(ps <= s1 and e2 <= pe for ps, pe in paragraph_spans):
            continue
        m = _OPENER_RE.match(folded, s2, e2)
        if not m:
            continue
        before = [h for h in hits if h[0] >= s1 and h[1] <= e1]
        after = [h for h in hits if h[0] >= m.end() and h[1] <= e2]
        if not before or not after or before[-1][2] == after[0][2]:
            continue
        out.append((before[-1][2], after[0][2], _OPENER[m.group(1)], text[m.start(1):m.end(1)], s1, e2, 1))
    return out
