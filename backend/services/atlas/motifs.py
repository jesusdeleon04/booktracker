"""Atlas narrativo · recurring images in poems (Bloque 1, 8 Dec 2026). Pure, no database.

A book of poems has few proper names, so the capital-letter rule (never used in verse) finds nothing and the
Atlas stayed empty. Here the signal is repetition: a content word that comes back across poems («mar», «luna»,
«noche») is proposed as a symbol, unconfirmed, method `estadistica`, with the verse where it first appears.

Rule, declared: a word of 3+ letters, not a function word, that appears in at least two poems and at least three
times in all (in a book with a single poem: three times in different stanzas). Plurals join their singular
(«olas» → «ola»). At most MAX_MOTIFS, most widespread first. The author confirms, dismisses or renames them.
"""
import re

from .text import fold
from .themes import STOP

MAX_MOTIFS = 12
EXTRA_STOP = set("""
aqui alla aquel aquella cual cuales cuyo donde quien quienes cada otro otra otros otras toda todo todos todas
nada nadie algo alguien siempre nunca jamas aun tambien solo sola solos solas ante bajo cabe contra desde hacia
hasta segun sobre tras mientras pues porque aunque como cuando entonces luego despues antes ahora hoy ayer
ser estar haber tener hacer decir poder querer saber ver dar ir venir vuelve vuelvo vuelven quiero quiere sabe
es son era eran fue fueron sea sean esta estan estaba hay habia tiene tienen tengo hace hizo dice dijo puede
mas menos muy tan tanto tanta mucho mucha poco poca ese esa eso esos esas este esta esto estos estas mismo misma
sin con por para entre del las los una unos unas uno nos les sus mis tus
""".split())
_WORD = re.compile(r"[^\W\d_]+", re.UNICODE)


def _key(word):
    return fold(word)


def recurring_motifs(poems, known=(), min_poems=2, min_total=3):
    """poems: [{'writing_id', 'text'}] (text with offsets of the stored writing).
    -> {key: {'display', 'count', 'poems', 'writing_id', 'start', 'end', 'quote'}} — at most MAX_MOTIFS."""
    known = set(known)
    seen = {}
    for p in poems:
        text = p["text"]
        stanza = 0
        last_end = 0
        for m in _WORD.finditer(text):
            stanza += text.count("\n\n", last_end, m.start())
            last_end = m.end()
            w = m.group(0)
            k = _key(w)
            if len(k) < 3 or k in STOP or k in EXTRA_STOP or w[0].isupper() and m.start() > 0 and text[m.start() - 1] not in "\n":
                continue  # a capitalised word inside a verse is a name: the name rule handles names
            d = seen.setdefault(k, {"display": w.lower(), "count": 0, "poems": set(), "stanzas": set(), "first": None})
            d["count"] += 1
            d["poems"].add(p["writing_id"])
            d["stanzas"].add((p["writing_id"], stanza))
            if d["first"] is None:
                ls = text.rfind("\n", 0, m.start()) + 1
                le = text.find("\n", m.end())
                le = len(text) if le < 0 else le
                d["first"] = (p["writing_id"], m.start(), m.end(), text[ls:le].strip()[:160])
    # plurals join their singular: «olas» → «ola», «mares» → «mar»
    for k in sorted(seen, key=len, reverse=True):
        for stem in (k[:-2], k[:-1]) if k.endswith("es") else (k[:-1],) if k.endswith("s") else ():
            if stem in seen and stem != k:
                a, b = seen[stem], seen.pop(k)
                a["count"] += b["count"]
                a["poems"] |= b["poems"]
                a["stanzas"] |= b["stanzas"]
                break
    single = len({p["writing_id"] for p in poems}) == 1
    out = {}
    for k, d in seen.items():
        if k in known:
            continue
        spread = len(d["stanzas"]) if single else len(d["poems"])
        if spread >= (3 if single else min_poems) and d["count"] >= min_total:
            wid, s, e, q = d["first"]
            out[k] = {"display": d["display"], "count": d["count"], "poems": len(d["poems"]), "writing_id": wid, "start": s, "end": e, "quote": q}
    ranked = sorted(out.items(), key=lambda kv: (-kv[1]["poems"], -kv[1]["count"], kv[0]))[:MAX_MOTIFS]
    return dict(ranked)
