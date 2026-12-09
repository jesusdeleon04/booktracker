"""Atlas narrativo · the labelled test corpus of Bloque C (lineage, causes, time) and its measures. Pure, no database.

Synthetic Spanish sentences written for the test (not anyone's manuscript), each labelled by hand with what a careful
reader takes from it. `evaluate()` runs the very rules the Atlas uses (kinship.kin_links, equivalence.causal_links and
causal_links_across, chronology.time_expressions) and counts, per method:
  tp = proposed and right, fp = proposed and wrong, fn = in the labels and not proposed;
  precision = tp / (tp + fp), recall = tp / (tp + fn).
The corpus includes cases the rules are known to miss (pronouns, «como» causal, two characters before a possessive) and
cases that fool them («la mujer de la limpieza»), on purpose: the figures are a measure, not an advertisement.
The result is kept in corpus_c.json (a test checks it is current) and shown in the Atlas next to each view.
"""
import re

from . import chronology, equivalence, kinship
from . import text as T

PEOPLE = ["Lena", "Aedo", "Tomás", "Ruth", "Elías", "Nilo", "Ana", "Fia"]
IDS = {n: i + 1 for i, n in enumerate(PEOPLE)}

KIN = [  # (text, {(source, target, subtype)} a careful reader takes from it)
    ("Lena, hija de Aedo, cruzó el río.", {("Aedo", "Lena", "progenitor")}),
    ("Tomás es el hermano de Lena.", {("Tomás", "Lena", "hermano")}),
    ("Ruth, viuda de Elías, calló.", {("Ruth", "Elías", "pareja_viudo")}),
    ("Aedo abrazó a su madre, Ruth.", {("Ruth", "Aedo", "progenitor")}),
    ("Nilo se casó con Ana en primavera.", {("Nilo", "Ana", "pareja_casados")}),
    ("Fia, la esposa de Nilo, no vino.", {("Fia", "Nilo", "pareja_casados")}),
    ("Ana era la tutora de Tomás.", {("Ana", "Tomás", "tutor")}),
    ("Elías, el padre de Ana, murió joven.", {("Elías", "Ana", "progenitor")}),
    ("Lena, que no era hija de Aedo, lo sabía.", set()),
    ("Lena vio a Tomás con su madre, Ruth.", {("Ruth", "Tomás", "progenitor")}),         # two before the possessive: missed
    ("Ella era hija de Aedo, aunque nadie lo dijo.", {("Aedo", "Fia", "progenitor")}),   # a pronoun (C6): missed
    ("Nilo saludó a la mujer de la limpieza, Ana.", set()),                              # «mujer de»: may fool the rule
    ("Fia, la mujer de Elías, sonrió.", {("Fia", "Elías", "pareja_casados")}),
    ("Aedo y Lena hablaron del río.", set()),
]

CAUSES = [  # (text, {(source, target)})
    ("Lena lloró porque Aedo se fue.", {("Aedo", "Lena")}),
    ("Aedo perdió el tren. Por eso Lena llegó tarde.", {("Aedo", "Lena")}),
    ("Tomás calló, así que Ruth habló.", {("Tomás", "Ruth")}),
    ("Nilo trabajó para que Ana estudiara.", {("Nilo", "Ana")}),
    ("Como Aedo se fue, Lena lloró.", {("Aedo", "Lena")}),                                 # «como» is not in the list: missed
    ("Fia llegó tarde. Elías estaba solo. Por eso Ana se quedó.", {("Fia", "Ana")}),          # two sentences away: missed
    ("Aedo y Lena cantaron, y Tomás bailó porque sí con Ruth.", set()),                     # «porque sí»: no cause between cards
    ("Ruth sonrió. Por eso, dijo Nilo, todo cambió.", set()),
]

TIME = [  # (sentence, {field: expected value})
    ("Lena tenía doce años aquel invierno.", {"age": 12, "season": "invierno"}),
    ("A los treinta años Aedo volvió.", {"age": 30}),
    ("Durante tres inviernos esperó.", {"duration": True}),
    ("Hacía dos años que no llovía.", {"before": True}),
    ("Cada primavera el faro se encendía.", {"cycle": True, "season": "primavera"}),
    ("El martes llegó el barco.", {"weekday": "martes"}),
    ("No sé si antes o después de la tormenta.", {"disjunction": True}),
    ("Tres meses después volvió.", {"after": True}),
    ("Era viernes y hacía frío.", {"weekday": "viernes"}),
    ("Pasaron muchos inviernos sin verla.", {"duration": True}),                            # not «durante»: missed
    ("Con quince años se fue de casa.", {"age": 15}),
    ("El verano de su vida fue breve.", {}),                                                # a metaphor: the season fools the rule
]


def _hits(text):
    out = []
    for name, i in IDS.items():
        for m in re.finditer(r"(?<!\w)" + re.escape(name) + r"(?!\w)", text):
            out.append((m.start(), m.end(), i))
    return sorted(out)


def _score(tp, fp, fn, label):
    return {"label": label, "tp": tp, "fp": fp, "fn": fn,
            "precision": round(tp / (tp + fp), 3) if tp + fp else 0.0, "recall": round(tp / (tp + fn), 3) if tp + fn else 0.0}


def evaluate():
    back = {i: n for n, i in IDS.items()}
    k = {"regla": [0, 0], "heuristica": [0, 0]}
    kfn = 0
    for text, want in KIN:
        got = {(back[x["src"]], back[x["dst"]], x["key"]): x["method"] for x in kinship.kin_links(text, T.sentences(text), _hits(text))}
        for g, method in got.items():
            k[method][0 if g in want else 1] += 1
        kfn += len(want - set(got))
    c = {"frase": [0, 0], "contiguas": [0, 0]}
    cfn = 0
    for text, want in CAUSES:
        sents, paras, hits = T.sentences(text), T.paragraphs(text), _hits(text)
        got = {}
        for src, dst, *_ in equivalence.causal_links(text, sents, hits):
            got.setdefault((back[src], back[dst]), "frase")
        for src, dst, *_ in equivalence.causal_links_across(text, sents, paras, hits):
            got.setdefault((back[src], back[dst]), "contiguas")
        for g, how in got.items():
            c[how][0 if g in want else 1] += 1
        cfn += len(want - set(got))
    t = [0, 0, 0]
    for sentence, want in TIME:
        x = chronology.time_expressions(sentence)
        found = {"age": x["age"], "season": x["season"], "weekday": x["weekday"], "duration": bool(x["duration"]) or None,
                 "cycle": bool(x["cycle"]) or None, "disjunction": bool(x["disjunction"]) or None,
                 "after": bool(x["after"]) or None, "before": bool(x["before"]) or None}
        for field, value in found.items():
            if value is None:
                if field in want:
                    t[2] += 1
                continue
            if want.get(field) == value:
                t[0] += 1
            else:
                t[1] += 1
                if field in want:
                    t[2] += 1
    kin_tp, kin_fp = k["regla"][0] + k["heuristica"][0], k["regla"][1] + k["heuristica"][1]
    cau_tp, cau_fp = c["frase"][0] + c["contiguas"][0], c["frase"][1] + c["contiguas"][1]
    return {"corpus": {"parentesco": len(KIN), "causa": len(CAUSES), "tiempo": len(TIME)},
            "methods": {
                "parentesco": _score(kin_tp, kin_fp, kfn, "la lectura de parentescos"),
                "parentesco_regla": {**_score(*k["regla"], 0, "parentescos por regla"), "recall": None},
                "parentesco_heuristica": {**_score(*k["heuristica"], 0, "parentescos por heurística (posesivo, «mujer de»)"), "recall": None},
                "causa": _score(cau_tp, cau_fp, cfn, "la lectura de causas"),
                "causa_frase": {**_score(*c["frase"], 0, "conector dentro de una frase"), "recall": None},
                "causa_contiguas": {**_score(*c["contiguas"], 0, "conector entre frases seguidas"), "recall": None},
                "tiempo": _score(t[0], t[1], t[2], "la lectura de marcas de tiempo"),
            },
            "note": "Corpus sintético etiquetado a mano (services/atlas/corpus.py). Por método, la precisión cuenta las propuestas; "
                    "la cobertura, solo en el total (las etiquetas no dicen qué regla debía encontrar cada caso)."}
