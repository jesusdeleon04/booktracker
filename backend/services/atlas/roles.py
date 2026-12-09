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
                                      "units": set(), "chapters": set(), "quotes": [], "first": None, "context": Counter(),
                                      "states": Counter()})
            d["agent"] += 1
            d["speech"] += speech
            para = text.rfind(chr(10), 0, m.start())
            end = text.find(chr(10), m.end())
            end = len(text) if end < 0 else end
            d["units"].add((w["writing_id"], para + 1))
            near = _TOKEN.findall(text[max(0, m.start() - 80):m.end() + 80])
            d["context"].update(fold(t) for t in near if len(t) > 3 and fold(t) not in CLITICS and fold(t) != fold(noun))
            for st, _w in states_in(text[para + 1:end]):
                d["states"][st] += 1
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
            out[key] = {**{k: v for k, v in d.items() if k not in ("units", "chapters", "context", "states")}, "units": len(d["units"]),
                        "unitKeys": sorted(d["units"]), "chapters": sorted(d["chapters"]), "person": person, "rule": rule,
                        "context": dict(d["context"].most_common(40)), "states": dict(d["states"])}
    return out


def candidates(role, cards, limit=3, together=None):
    """cards: [{'id', 'name', 'kind', 'stage', 'notes', 'related': set of card ids}] of the author with no mention yet.
    together: {card id: paragraphs shared with the role} — cards named in the same paragraphs as the role.
    -> [{'id', 'name', 'score', 'signals': [text], 'breakdown': [{'signal', 'points', 'detail'}]}] ordered, never asserted.

    Signals and points (declared): notes say the role's noun (+3); notes share words with the role's surroundings (+1 each,
    up to +2); the role is named with a card the author related to the candidate (+2 each, up to +4); the notes name a
    state the role goes through — sueño, recuerdo… (+1); the article agrees with the name's ending (+1); a character or a
    seed (+1); a frequent figure, 5 or more acts (+1). A candidate needs 2 points; the article disagreeing removes it."""
    together = together or {}
    out = []
    for c in cards:
        b = []
        notes = fold(c.get("notes") or "")
        words = set(_TOKEN.findall(notes))
        if role["noun"] in words or role["noun"] in notes:
            b.append(("notas", 3, f"tus notas de «{c['name']}» dicen «{role['noun']}»"))
        shared = [w for w in role.get("context", {}) if w in words and w != role["noun"]][:2]
        if shared:
            b.append(("contexto", len(shared), f"tus notas y los pasajes de «{role['display']}» comparten {', '.join(f'«{w}»' for w in shared)}"))
        rel = [x for x in (c.get("related") or ()) if together.get(x)]
        if rel:
            names = c.get("relatedNames", {})
            b.append(("compañía", min(4, 2 * len(rel)), f"«{role['display']}» aparece con {', '.join(f'«{names.get(x, x)}»' for x in rel[:2])}, "
                                                         f"a quien relacionaste con «{c['name']}»"))
        st = [k for k in role.get("states", {}) if any(fold(v) in notes for v in STATES[k])]
        if st:
            b.append(("estado", 1, f"tus notas y la figura comparten estado: {', '.join(st)}"))
        name = fold(c["name"]).split()[-1] if c["name"].strip() else ""
        agree = (role["article"] == "la") == name.endswith("a")
        if agree:
            b.append(("genero", 1, f"«{role['article']}» concuerda con «{c['name']}»"))
        if c.get("kind") == "personaje" or c.get("stage") == "semilla":
            b.append(("tipo", 1, "es un personaje o una semilla" if c.get("kind") == "personaje" else "es una semilla"))
        if role.get("agent", 0) >= 5:
            b.append(("frecuencia", 1, f"figura frecuente: {role['agent']} acciones"))
        score = sum(p for _k, p, _t in b)
        strong = any(k in ("notas", "compañía", "contexto") for k, _p, _t in b)
        if score >= 2 and (agree or strong):
            out.append({"id": c["id"], "name": c["name"], "score": score, "signals": [t for _k, _p, t in b],
                        "breakdown": [{"signal": k, "points": p, "detail": t} for k, p, t in b]})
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
