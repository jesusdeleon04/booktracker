"""Atlas narrativo · figures without a name (Bloque 5, 8 Dec 2026). Pure, no database.

Many books keep a character unnamed for chapters: «la mujer», «el caminante», «el viejo», «la niña». The name rule never
sees them. Here a role is an article + a noun used as the AGENT of the sentence, counted, never interpreted:

* agent (rule): «la mujer dijo…», «el viejo se levantó…» — the article and noun open the clause and a third-person verb
  follows (perhaps after a clitic); or a verb of speech comes right before («—Vete —dijo la mujer»);
* a role (heuristic, declared): a noun of the person lexicon (PERSON) with ROLE_MIN_AGENT or more agent uses, or any noun
  with ROLE_MIN_SPEECH or more uses next to a verb of speech (only people speak), in ROLE_MIN_UNITS or more different
  paragraphs. Nouns of things that act («la puerta se abrió») never reach the threshold of speech and are not in PERSON.

`candidates(role, cards)` orders the author's cards that have no mention yet (a «Fia» the text does not write) by the
signals they share with the role — never asserting they are the same:
* the role's noun or its words appear in the card's notes (+3);
* the grammatical gender of the role («la» / «el») agrees with the card's name ending (-a / other) (+1);
* the card is a character or a seed (+1).
"""
import re
from collections import Counter

from .text import fold, quote_around

PERSON = set("""mujer hombre niña nino niño niña vieja viejo anciana anciano muchacha muchacho chica chico joven señora señor
caminante extranjera extranjero desconocida desconocido forastera forastero soldado capitan capitana madre padre hija hijo
hermana hermano abuela abuelo viuda viudo monja monje sacerdote cura medica medico maestra maestro reina rey princesa principe
dama caballero criada criado sirvienta sirviente mendiga mendigo vagabunda vagabundo pescadora pescador guardia centinela
mensajera mensajero viajera viajero bruja brujo loca loco ciega ciego enferma enfermo""".split())
SPEECH = set("dijo dice decia pregunto preguntaba respondio respondia contesto grito susurro murmuro exclamo repuso pidio".split())
IRREGULAR = set("fue era estaba estuvo tuvo tenia hizo hacia vino venia puso pudo podia quiso queria supo sabia habia iba dio vio "
                "veia quedo sintio dijo".split())
CLITICS = set("lo la le los las les se no me te nos ya tambien nunca".split())
ROLE_MIN_AGENT = 3
ROLE_MIN_SPEECH = 2
ROLE_MIN_UNITS = 2
_ROLE = re.compile(r"(?<![\w])(el|la)\s+([a-záéíóúüñ]{3,})(?![\w])", re.IGNORECASE)
_TOKEN = re.compile(r"[^\W\d_]+", re.UNICODE)


def _verbish(word):
    w = fold(word)
    return w in IRREGULAR or w in SPEECH or (len(w) >= 4 and (word.endswith("ó") or w.endswith(("aba", "ia", "aron", "ieron"))))


def find_roles(writings):
    """writings: [{'writing_id', 'chapter' (number), 'text'}] -> {role key: {...}} for the roles past the threshold."""
    seen = {}
    for w in writings:
        text = w["text"]
        for m in _ROLE.finditer(text):
            art, noun = m.group(1).lower(), m.group(2)
            if not noun[0].islower():
                continue  # «la Mujer» is a name, the name rule sees it
            key = f"{art} {fold(noun)}"
            before = _TOKEN.findall(text[max(0, m.start() - 30):m.start()])[-1:] or [""]
            after = _TOKEN.findall(text[m.end():m.end() + 50])[:3]
            while after and fold(after[0]) in CLITICS:
                after.pop(0)
            speech = fold(before[0]) in SPEECH or bool(after and fold(after[0]) in SPEECH)
            agent = speech or bool(after and after[0][:1].islower() and _verbish(after[0]))
            if not agent:
                continue
            d = seen.setdefault(key, {"display": f"{art} {noun.lower()}", "noun": fold(noun), "article": art, "agent": 0, "speech": 0,
                                      "units": set(), "chapters": set(), "quotes": [], "first": None})
            d["agent"] += 1
            d["speech"] += speech
            para = text.rfind("\n", 0, m.start())
            d["units"].add((w["writing_id"], para))
            d["chapters"].add(w["chapter"])
            if len(d["quotes"]) < 3:
                d["quotes"].append({"writingId": w["writing_id"], "start": m.start(), "end": m.end(), "quote": quote_around(text, m.start(), m.end())})
    out = {}
    for key, d in seen.items():
        person = d["noun"] in PERSON
        ok = (person and d["agent"] >= ROLE_MIN_AGENT) or d["speech"] >= ROLE_MIN_SPEECH
        if ok and len(d["units"]) >= ROLE_MIN_UNITS:
            rule = (f"«{d['display']}» actúa {d['agent']} veces como sujeto" + (f" ({d['speech']} junto a un verbo de habla)" if d["speech"] else "")
                    + f" en {len(d['units'])} párrafos de {len(d['chapters'])} capítulo{'s' if len(d['chapters']) != 1 else ''}")
            out[key] = {**{k: v for k, v in d.items() if k not in ("units", "chapters")}, "units": len(d["units"]),
                        "chapters": sorted(d["chapters"]), "person": person, "rule": rule}
    return out


def candidates(role, cards, limit=3):
    """cards: [{'id', 'name', 'kind', 'stage', 'notes'}] of the author with no mention yet -> [{'id', 'name', 'score', 'signals'}]."""
    out = []
    for c in cards:
        signals = []
        notes = fold(c.get("notes") or "")
        if role["noun"] in notes.split() or role["noun"] in notes:
            signals.append(("notas", 3, f"tus notas de «{c['name']}» dicen «{role['noun']}»"))
        name = fold(c["name"]).split()[-1] if c["name"].strip() else ""
        fem = name.endswith("a")
        if (role["article"] == "la") == fem:
            signals.append(("genero", 1, f"«{role['article']}» concuerda con «{c['name']}»"))
        if c.get("kind") == "personaje" or c.get("stage") == "semilla":
            signals.append(("tipo", 1, "es un personaje o una semilla" if c.get("kind") == "personaje" else "es una semilla"))
        score = sum(s for _k, s, _t in signals)
        if score >= 2:
            out.append({"id": c["id"], "name": c["name"], "score": score, "signals": [t for _k, _s, t in signals]})
    out.sort(key=lambda x: (-x["score"], x["name"]))
    return out[:limit]


STATES = {
    "sueño": ("soñó", "soñaba", "sueño", "dormía", "durmió", "dormida", "dormido", "despertó", "despertar", "pesadilla"),
    "trance": ("trance", "aturdida", "aturdido", "inconsciente", "desmayó", "desvanecida", "desvanecido"),
    "recuerdo": ("recordó", "recordaba", "recuerdo", "memoria", "evocó", "evocaba", "olvidó", "olvidaba"),
    "ausencia": ("desapareció", "ausente", "ausencia", "se fue", "partió", "huyó", "no volvió"),
    "muerte": ("murió", "muerto", "muerta", "muerte", "cadáver", "entierro", "tumba"),
}
_STATE_RE = {k: re.compile(r"(?<!\w)(?:" + "|".join(re.escape(fold(x)) for x in v) + r")(?!\w)") for k, v in STATES.items()}


def states_in(passage):
    """The states of the declared lexicon (STATES) a passage names -> [(state, word as written)]."""
    f = fold(passage)
    out = []
    for k, rx in _STATE_RE.items():
        m = rx.search(f)
        if m:
            out.append((k, passage[m.start():m.end()]))
    return out


def counter(roles):
    return Counter({k: r["agent"] for k, r in roles.items()})
