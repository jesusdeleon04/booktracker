"""Atlas narrativo · what kind of card a proposed name seems to be (Bloque 2, 8 Dec 2026). Pure, no database.

The name rule (text.name_candidates) finds capitalised names; until now every one landed in the inbox as
«Sin asignar», all alike and without a reason. Here each name gets a suggested kind from signals that can be
counted and shown, never from a reading of the meaning:

* the name itself (rule): a head word of time («Era», «Edad», «Siglo») → a milestone (an epoch); of an
  institution («Instituto», «Consejo», «Casa», «Red») or of geography («Río», «Puerto», «Torre») → a place;
* its neighbours in the text (heuristic), occurrence by occurrence:
  - habla: next to a verb of speech or thought («dijo», «preguntó», «pensó»), before or after the name;
  - acción: followed (perhaps after a clitic: «la miró», «lo supo») by a verb in the third person
    («llegó», «votó», «estaba»), and not preceded by an article;
  - lugar: right after a preposition of place («en Anathár», «de Anathár», «hacia Orán», «llegó a Brava»);
  - persona_a: after the personal «a» that follows a verb that is not of motion («buscó a Tomás», «vio a Lena»);
  - artículo: preceded by an article («la Memoria», «el Consejo»): a thing, a place or an idea, rarely a person;
* an abstract ending («-ción», «-dad», «-ía», «-ismo»…) with an article and no person signal → a concept.

Confidence is declared: alta (the name itself says it, or ≥ 4 points and at least twice the next kind),
media (≥ 2 points and ahead of the next kind), baja otherwise — then the card stays «Sin asignar» and says why.
The author confirms, changes the kind or dismisses; nothing here decides for them.
"""
import re
from collections import Counter

from .text import fold, quote_around

SPEECH = set("""dijo dice decia pregunto preguntaba respondio respondia contesto grito susurro murmuro penso pensaba
exclamo añadio repuso explico ordeno pidio llamo""".split())
IRREGULAR = set("""fue era estaba estuvo tuvo tenia hizo hacia dijo vino venia puso pudo podia quiso queria supo sabia
habia iba dio vio veia quedo sintio""".split())
CLITICS = set("lo la le los las les se no me te nos ya tambien nunca jamas apenas".split())
ARTICLES = set("el la los las del al un una unos unas su sus este esta aquel aquella".split())
PLACE_PREP = set("en a de desde hacia hasta por entre sobre bajo".split())
EPOCH = set("era edad epoca siglo periodo reinado dinastia".split())
INSTITUTION = set("""instituto consejo casa red orden academia gremio iglesia hermandad compañia ejercito senado tribunal
universidad colegio escuela guardia liga corte sociedad congregacion imperio reino republica ministerio banco partido
archivo biblioteca templo""".split())
GEOGRAPHY = set("""rio monte montes mar lago ciudad puerto valle bosque isla calle plaza torre castillo palacio villa sierra
cabo golfo desierto llanura cordillera""".split())
ABSTRACT = re.compile(r"(?:cion|sion|dad|tad|ia|ismo|eza|encia|ancia|ura|oria|ud)$")
_TOKEN = re.compile(r"[^\W\d_]+", re.UNICODE)
# «a» before a name is a place only after a verb of motion («llegó a Brava», «volvió a Orán»); after another verb it is
# the personal «a» of a person («buscó a Tomás», «vio a Lena»). Stems of motion verbs, folded (Bloque 3).
MOTION = ("lleg", "volv", "vuelv", "viaj", "regres", "entr", "huy", "hui", "fue", "fui", "iba", "ir", "van", "vam", "vino", "vinie", "venia", "part", "march",
          "sub", "baj", "mud", "dirig", "acerc", "torn", "emigr", "naveg", "cruz", "camin", "corrio", "corria", "escap", "retorn", "arrib")
WEIGHT = {"habla": ("personaje", 2), "accion": ("personaje", 1), "persona_a": ("personaje", 2), "lugar": ("lugar", 2)}
SIGNAL_TEXT = {
    "habla": "junto a un verbo de habla o de pensamiento («dijo», «preguntó», «pensó»)",
    "accion": "seguido de un verbo en tercera persona, sin artículo («llegó», «la miró»)",
    "lugar": "detrás de una preposición de lugar («en …», «de …», «hacia …», «llegó a …»)",
    "persona_a": "detrás de la «a» personal, tras un verbo que no es de movimiento («buscó a …», «vio a …»)",
    "articulo": "detrás de un artículo («la …», «el …»)",
}


def _verbish(word):
    w = fold(word)
    return w in IRREGULAR or w in SPEECH or (len(w) >= 4 and (w.endswith("o") and word[-1:] == "ó" or w.endswith("aba") or w.endswith("ia")))


def context_signals(text, display):
    """Counter of signals for every occurrence of `display` in `text`, plus the first quote of each signal.
    -> (Counter, {signal: (start, end, quote)})"""
    counts, first = Counter(), {}
    pat = re.compile(r"(?<!\w)" + r"\s+".join(re.escape(p) for p in display.split()) + r"(?!\w)")
    for m in pat.finditer(text):
        before = _TOKEN.findall(text[max(0, m.start() - 60):m.start()])[-2:] or [""]
        after = _TOKEN.findall(text[m.end():m.end() + 60])[:3]
        prev = fold(before[-1])
        prev2 = before[-2] if len(before) > 1 else ""
        hits = []
        if prev in SPEECH:
            hits.append("habla")
        if prev in ARTICLES:
            hits.append("articulo")
        elif prev == "a" and _verbish(prev2) and not fold(prev2).startswith(MOTION):
            hits.append("persona_a")
        elif prev in PLACE_PREP:
            hits.append("lugar")
        nxt = list(after)
        while nxt and fold(nxt[0]) in CLITICS:
            nxt.pop(0)
        if nxt and nxt[0][:1].islower():
            if fold(nxt[0]) in SPEECH:
                hits.append("habla")
            elif prev not in ARTICLES and _verbish(nxt[0]):
                hits.append("accion")
        for h in hits:
            counts[h] += 1
            if h not in first:
                first[h] = (m.start(), m.end(), quote_around(text, m.start(), m.end()))
    return counts, first


def classify(name, signals, quotes=None):
    """name: the display; signals: Counter of context signals (summed over the book); quotes: {signal: quote}.
    -> {'kind': str | None, 'confianza', 'method', 'señales': {...}, 'motivo': str, 'cita': str}"""
    quotes = quotes or {}
    words = [fold(w) for w in name.split()]
    sig = {k: int(v) for k, v in signals.items() if v}
    out = {"señales": sig, "cita": ""}
    lex = next((w for w in words if w in EPOCH), None)
    if lex:
        return {**out, "kind": "hito", "confianza": "alta", "method": "regla", "rasgo": "época",
                "motivo": f"El nombre lleva «{lex}», una palabra de tiempo: se propone como hito (una época, un intervalo)."}
    lex = next((w for w in words if w in INSTITUTION), None)
    if lex:
        return {**out, "kind": "lugar", "confianza": "alta" if sig.get("articulo") or sig.get("lugar") else "media", "method": "regla",
                "rasgo": "institución", "cita": quotes.get("articulo") or quotes.get("lugar") or "",
                "motivo": f"El nombre lleva «{lex}», una palabra de institución: se propone como lugar (institución)."}
    lex = next((w for w in words if w in GEOGRAPHY), None)
    if lex:
        return {**out, "kind": "lugar", "confianza": "alta", "method": "regla", "rasgo": "geografía", "cita": quotes.get("lugar") or "",
                "motivo": f"El nombre lleva «{lex}», una palabra de geografía: se propone como lugar."}
    score = Counter()
    for s, n in sig.items():
        if s in WEIGHT:
            kind, w = WEIGHT[s]
            score[kind] += w * n
    person = sig.get("habla", 0) + sig.get("accion", 0) + sig.get("persona_a", 0)
    if sig.get("articulo") and not person and ABSTRACT.search(words[0]):
        score["concepto"] += 2 + sig["articulo"]
    ranked = score.most_common()
    best, pts = ranked[0] if ranked else (None, 0)
    second = ranked[1][1] if len(ranked) > 1 else 0
    if best and pts >= 4 and pts >= 2 * second:
        conf = "alta"
    elif best and pts >= 2 and pts > second:
        conf = "media"
    else:
        conf = "baja"
    used = {"personaje": ("habla", "accion", "persona_a"), "lugar": ("lugar",), "concepto": ("articulo",)}.get(best, ())
    parts = [f"{sig[s]} {'vez' if sig[s] == 1 else 'veces'} {SIGNAL_TEXT[s]}" for s in used if sig.get(s)]
    if best == "concepto":
        parts.append(f"termina en «-{ABSTRACT.search(words[0]).group(0)}», una terminación de nombre abstracto")
    cita = next((quotes[s] for s in used if quotes.get(s)), "")
    if conf == "baja":
        seen = "; ".join(f"{n} {SIGNAL_TEXT[s].split(' (')[0]}" for s, n in sig.items() if s in SIGNAL_TEXT) or "ninguna señal en su entorno"
        return {**out, "kind": None, "confianza": "baja", "method": "heuristica", "cita": cita or next(iter(quotes.values()), ""),
                "motivo": f"Señal débil para decidir el tipo ({seen}). Queda sin asignar: elige tú."}
    label = {"personaje": "personaje", "lugar": "lugar", "concepto": "concepto"}[best]
    return {**out, "kind": best, "confianza": conf, "method": "heuristica", "cita": cita,
            "motivo": f"Se propone como {label}: " + "; ".join(parts) + "."}
