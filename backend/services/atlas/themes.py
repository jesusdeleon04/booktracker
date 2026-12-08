"""
Análisis temático de los escritos.

Capa determinista (siempre disponible, Python puro, milisegundos):

* Términos característicos por escrito con TF-IDF (Sparck Jones, 1972).
* Motivos recurrentes: palabras y expresiones de 2–3 palabras que vuelven en
  varios escritos, con su reparto por capítulos.
* Temas del vocabulario de la app (`services/taxonomy.py`): cuenta palabras de
  una lista. Detecta que aparece «muerte» o «tumba», no qué dice el texto de ellas.
* Presencia de personajes por capítulo (por nombre y alias) y cruce con el Atlas.
* Nombres propios no registrados (heurística de mayúsculas: se equivoca).

Capa de ML local (opcional, `ml=True`): un modelo de *sentence embeddings*
multilingüe (ONNX en CPU vía FastEmbed) convierte cada pasaje en un vector.
Con esos vectores se agrupan pasajes cercanos (clustering aglomerativo) y se
detectan «ecos» entre capítulos. El modelo aprendió de textos ajenos qué frases
suelen parecerse; produce cercanía numérica, no interpretación literaria. Las
etiquetas de cada grupo salen de TF-IDF, no del modelo.

Privacidad: nada sale del proceso. El modelo se descarga una vez (solo pesos,
de entrada) y se ejecuta localmente; con HF_HUB_OFFLINE=1 no toca la red.
"""
import math
import os
import re
import threading
import time
import unicodedata
from collections import Counter

from .findings import Finding

# Palabras vacías para prosa literaria en español (no se reutiliza text.STOPWORDS,
# pensada para catálogos, que descarta «tiempo», «vida» o «historia»).
STOP = set("""
a al algo algun alguna algunas alguno algunos ante antes aquel aquella aquellas aquello aquellos aqui asi aun aunque
bajo bien cada casi como con contra cual cuales cualquier cuando cuanto de del desde donde dos el ella ellas ello ellos
en entonces entre era eran eras eres es esa esas ese eso esos esta estaba estaban estado estar estas este esto estos
estoy fue fueron fui ha habia habian haber habra han has hasta hay he hizo hubo la las le les lo los mas me mi mia mias
mientras mio mios mis misma mismas mismo mismos mucho muchos muy nada ni ningun ninguna no nos nosotros nuestra nuestro
o otra otras otro otros para pero poco por porque pues que quien quienes se sea segun ser si sido siempre sin sino sobre
solo son su sus tal tambien tan tanto te ti tiene tienen todo todos toda todas tras tu tus un una unas uno unos usted
vez y ya yo dijo decia dice hacia hacer hecho puede podia tenia tener cosa cosas alli ahi ahora luego despues
mismo igual otra vez todavia nunca alguien nadie año años dia dias cuya cuyo the and of to in que esa eso estaban sabia sabian iba iban
""".split())

_WORD = re.compile(r"[^\W\d_]+", re.UNICODE)
_SENT_END = re.compile(r"[.!?¡¿…:;\n—]")


def fold(text):
    """Minúsculas y sin tildes, pero conservando la ñ (año ≠ ano)."""
    text = (text or "").lower().replace("ñ", "\x00")
    text = unicodedata.normalize("NFKD", text)
    return "".join(c for c in text if not unicodedata.combining(c)).replace("\x00", "ñ")


def tokens(text):
    return _WORD.findall(fold(text))


def _content(words, banned):
    return [w for w in words if len(w) > 2 and w not in STOP and w not in banned]


def _merge_plurals(counter):
    """«relojes» -> «reloj», «campanas» -> «campana», solo si la forma singular aparece."""
    mapping = {}
    for w in counter:
        if w.endswith("s") and w[:-1] in counter:
            mapping[w] = w[:-1]
        elif w.endswith("es") and w[:-2] in counter:
            mapping[w] = w[:-2]
    return mapping


_TITLES = {"el", "la", "los", "las", "don", "dona", "senor", "senora", "capitan", "doctor", "doctora", "padre",
           "madre", "tio", "tia", "san", "santa"}


def _names(atlas):
    """Formas plegadas de nombre y alias de cada personaje -> id. El nombre de pila
    cuenta como alias automático si ningún otro personaje lo comparte."""
    out, first = {}, {}
    for c in atlas["characters"].values():
        for n in [c["name"], *c["aliases"]]:
            if n:
                out[fold(n).strip()] = c["id"]
        words = [w for w in tokens(c["name"]) if w not in _TITLES]
        if len(words) > 1:
            first.setdefault(words[0], set()).add(c["id"])
    for word, ids in first.items():
        if len(ids) == 1 and word not in out:
            out[word] = next(iter(ids))
    return out


def analyze_themes(atlas, ml=False):
    writings = [w for w in atlas["writings"] if w["content"].strip()]
    findings, metrics = [], {"writings": len(writings)}
    if not writings:
        return findings, metrics

    names = _names(atlas)
    # Los nombres de personajes dominarían cualquier recuento: se cuentan aparte (presencia).
    # Los de lugares se quedan: «faro» o «muelle» pueden ser motivos.
    name_words = {p for n in names for p in n.split()}
    docs = [_content(tokens(w["title"] + "\n" + w["content"]), name_words) for w in writings]
    total = Counter(w for d in docs for w in d)
    plural = _merge_plurals(total)
    docs = [[plural.get(w, w) for w in d] for d in docs]

    # ── TF-IDF por escrito ──────────────────────────────────────────────────
    n = len(docs)
    df = Counter(w for d in docs for w in set(d))
    per_writing = []
    for w, d in zip(writings, docs):
        tf = Counter(d)
        size = max(1, len(d))
        scored = {t: (c / size) * (math.log((n + 1) / (df[t] + 1)) + 1) for t, c in tf.items()}
        top = sorted(scored, key=lambda t: (-scored[t], t))[:6]
        per_writing.append({"id": w["id"], "title": w["title"], "chapter": w["chapter"], "words": size,
                            "terms": top})
    metrics["perWriting"] = per_writing

    # ── motivos recurrentes (palabras y expresiones) ────────────────────────
    min_df = 2 if n < 4 else max(2, math.ceil(n * 0.4))
    counts = Counter(w for d in docs for w in d)
    motifs = [t for t in df if df[t] >= min_df and counts[t] >= 3]
    motifs.sort(key=lambda t: (-df[t], -counts[t], t))
    phrase_df, phrase_count = Counter(), Counter()
    for w in writings:
        seq = tokens(w["content"])
        seen = set()
        for size in (2, 3):
            for i in range(len(seq) - size + 1):
                gram = seq[i:i + size]
                if gram[0] in STOP or gram[-1] in STOP or len(gram[0]) < 3 or len(gram[-1]) < 3:
                    continue
                if any(g in name_words for g in gram):
                    continue
                key = " ".join(gram)
                phrase_count[key] += 1
                seen.add(key)
        phrase_df.update(seen)
    phrases = [p for p in phrase_df if phrase_df[p] >= 2]
    phrases.sort(key=lambda p: (-phrase_df[p], -phrase_count[p], p))
    # quita bigramas contenidos en un trigrama igual de frecuente
    phrases = [p for p in phrases if not any(p != q and p in q and phrase_df[q] == phrase_df[p] for q in phrases)]

    def spread(term, phrase=False):
        out = []
        for w, d in zip(writings, docs):
            hits = fold(w["content"]).count(term) if phrase else d.count(term)
            out.append({"chapter": w["chapter"], "title": w["title"], "hits": hits})
        return out

    # una palabra que solo vuelve dentro de una expresión recurrente ya está representada por ella
    covered = {w for p in phrases[:10] for w in p.split() if w in df and df[w] <= phrase_df[p]}
    motifs = [t for t in motifs if t not in covered]
    metrics["motifs"] = [{"term": t, "writings": df[t], "count": counts[t], "spread": spread(t)} for t in motifs[:12]]
    metrics["phrases"] = [{"phrase": p, "writings": phrase_df[p], "count": phrase_count[p]} for p in phrases[:10]]
    for m in metrics["motifs"][:6]:
        findings.append(Finding("motivo_recurrente", "dato", "estadistica", "temas",
                                f"«{m['term']}» vuelve en {m['writings']} de {n} escritos ({m['count']} veces).",
                                [], [f"cap. {s['chapter']}: {s['hits']}" for s in m["spread"]]))
    for p in metrics["phrases"][:4]:
        findings.append(Finding("expresion_recurrente", "dato", "estadistica", "temas",
                                f"La expresión «{p['phrase']}» se repite en {p['writings']} escritos. "
                                f"¿Leitmotiv buscado o muletilla?", []))

    # ── temas del vocabulario de la app ─────────────────────────────────────
    try:
        from services.taxonomy import THEMES, lexicon_themes
    except ImportError:  # ejecución fuera del backend
        THEMES, lexicon_themes = [], (lambda _t: {})
    labels = {t["key"]: t["label"] for t in THEMES}
    arc = {}
    for i, w in enumerate(writings):
        for theme, hits in lexicon_themes(w["content"]).items():
            arc.setdefault(theme, [0] * n)[i] = hits
    metrics["lexiconThemes"] = sorted(
        ({"theme": k, "label": labels.get(k, k), "byWriting": v, "total": sum(v)} for k, v in arc.items()),
        key=lambda r: (-r["total"], r["theme"]))
    for r in metrics["lexiconThemes"][:4]:
        findings.append(Finding("tema_por_vocabulario", "dato", "estadistica", "temas",
                                f"Vocabulario asociado a «{r['label']}» en {sum(1 for x in r['byWriting'] if x)} "
                                f"escritos ({r['total']} palabras). Es un recuento de palabras de una lista, no una "
                                f"lectura del tema.", []))

    # ── personajes en el texto frente al Atlas ──────────────────────────────
    findings += _presence(atlas, writings, names, metrics)
    findings += _unregistered_names(atlas, writings, names)

    if ml:
        try:
            findings_ml, metrics_ml = _ml_layer(writings, name_words)
            findings += findings_ml
            metrics["ml"] = metrics_ml
        except Exception as exc:  # sin paquete, sin modelo o sin memoria: el análisis sigue
            metrics["ml"] = {"available": False, "error": str(exc)[:300]}
            findings.append(Finding("ml_no_disponible", "dato", "regla", "temas",
                                    "La capa de ML no está disponible en este entorno; se muestra solo el análisis "
                                    "determinista.", []))
    return findings, metrics


def _mentions(text_folded, form):
    return len(re.findall(r"(?<!\w)" + re.escape(form) + r"(?!\w)", text_folded))


def _presence(atlas, writings, names, metrics):
    out, chars = [], atlas["characters"]
    table = {cid: [0] * len(writings) for cid in chars}
    for i, w in enumerate(writings):
        body = fold(w["title"] + "\n" + w["content"])
        for form, cid in names.items():
            table[cid][i] += _mentions(body, form)
    metrics["presence"] = [{"id": cid, "name": chars[cid]["name"], "byWriting": v} for cid, v in table.items()]

    by_chapter = {w["chapter"]: i for i, w in enumerate(writings) if w["chapter"] is not None}
    for e in atlas["events"].values():
        i = by_chapter.get(e["chapter"])
        if i is None:
            continue
        for p in e["participants"]:
            if (p["role"] or "") in ("recuerdo", "mencion", "mencionado"):
                continue
            if table[p["id"]][i] == 0:
                out.append(Finding("participante_no_nombrado", "sugerencia", "heuristica", "temas",
                                   f"Según el Atlas, {chars[p['id']]['name']} participa en «{e['title']}» (capítulo "
                                   f"{e['chapter']}), pero su nombre no aparece en el texto de ese capítulo. Puede "
                                   f"que se le nombre de otra forma: añade el alias.", [p["id"], e["id"]]))
    for cid, row in table.items():
        if sum(row) == 0 and any(p["id"] == cid for e in atlas["events"].values() for p in e["participants"]):
            out.append(Finding("personaje_sin_mencion", "sugerencia", "heuristica", "temas",
                               f"{chars[cid]['name']} está en el Atlas pero no se le nombra en ningún escrito.", [cid]))
    return out


def _unregistered_names(atlas, writings, names):
    """Palabras con mayúscula que no abren frase, repetidas y ausentes del Atlas."""
    known = {p for n in names for p in n.split()}
    known |= {p for pl in atlas["places"].values() for p in tokens(pl["name"])}
    seen = Counter()
    for w in writings:
        text = w["content"]
        for m in re.finditer(r"[^\W\d_]+", text):
            word = m.group(0)
            if not word[0].isupper() or len(word) < 3:
                continue
            before = text[:m.start()].rstrip()
            if not before or _SENT_END.match(before[-1]):
                continue
            key = fold(word)
            if key in known or key in STOP:
                continue
            seen[word] += 1
    return [Finding("nombre_no_registrado", "sugerencia", "heuristica", "temas",
                    f"«{w}» aparece {c} veces con mayúscula a mitad de frase y no está en el Atlas. "
                    f"¿Es un personaje o un lugar?", []) for w, c in seen.most_common(5) if c >= 2]


# ─── capa de ML local ───────────────────────────────────────────────────────

DEFAULT_MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
_model, _model_name, _model_lock = None, None, threading.Lock()


def _get_model():
    global _model, _model_name
    name = os.environ.get("ATLAS_ML_MODEL", DEFAULT_MODEL)
    with _model_lock:
        if _model is None or _model_name != name:
            from fastembed import TextEmbedding  # dependencia opcional

            _model, _model_name = TextEmbedding(model_name=name, threads=1), name
    return _model, name


def passages(writings, min_words=25, max_words=160):
    out = []
    for w in writings:
        buf = []
        for para in re.split(r"\n\s*\n|\n(?=\S)", w["content"]):
            words = para.split()
            if not words:
                continue
            buf += words
            if len(buf) >= min_words:
                while buf:
                    out.append({"writing": w["id"], "chapter": w["chapter"], "text": " ".join(buf[:max_words])})
                    buf = buf[max_words:]
        if buf:
            if out and out[-1]["writing"] == w["id"] and len(buf) < min_words:
                out[-1]["text"] += " " + " ".join(buf)
            else:
                out.append({"writing": w["id"], "chapter": w["chapter"], "text": " ".join(buf)})
    return out


def _ml_layer(writings, banned=frozenset(), threshold=0.42, echo=0.62):
    import numpy as np

    t0 = time.perf_counter()
    model, name = _get_model()
    t_load = time.perf_counter() - t0
    chunks = passages(writings)
    t1 = time.perf_counter()
    vecs = np.array(list(model.embed([c["text"] for c in chunks])), dtype=np.float32)
    t_embed = time.perf_counter() - t1
    vecs /= np.linalg.norm(vecs, axis=1, keepdims=True) + 1e-9
    sim = vecs @ vecs.T

    # Clustering aglomerativo de enlace medio, umbral de similitud coseno.
    clusters = [[i] for i in range(len(chunks))]
    while len(clusters) > 1:
        best, pair = -1.0, None
        for a in range(len(clusters)):
            for b in range(a + 1, len(clusters)):
                s = float(sim[np.ix_(clusters[a], clusters[b])].mean())
                if s > best:
                    best, pair = s, (a, b)
        if best < threshold:
            break
        a, b = pair
        clusters[a] += clusters.pop(b)

    # Etiquetas por c-TF-IDF (las palabras más propias de cada grupo).
    groups = [c for c in clusters if len(c) > 1]
    bags = [Counter(_content(tokens(" ".join(chunks[i]["text"] for i in g)), banned)) for g in groups]
    gdf = Counter(t for b in bags for t in b)
    findings, out_groups = [], []
    for g, bag in zip(groups, bags):
        size = sum(bag.values()) or 1
        score = {t: c / size * math.log(1 + len(bags) / gdf[t]) for t, c in bag.items()}
        label = sorted(score, key=lambda t: (-score[t], t))[:5]
        chapters = sorted({chunks[i]["chapter"] for i in g if chunks[i]["chapter"] is not None})
        cohesion = float(sim[np.ix_(g, g)][np.triu_indices(len(g), 1)].mean())
        out_groups.append({"passages": len(g), "chapters": chapters, "label": label, "cohesion": round(cohesion, 3),
                           "samples": [chunks[i]["text"][:140] for i in g[:3]]})
        if len(chapters) >= 2:
            findings.append(Finding("grupo_semantico", "dato", "modelo", "temas",
                                    f"Pasajes de los capítulos {', '.join(map(str, chapters))} quedan cerca en el "
                                    f"espacio del modelo (similitud media {cohesion:.2f}). Palabras más propias del "
                                    f"grupo: {', '.join(label)}. Es cercanía estadística, no una interpretación.",
                                    [], [chunks[i]["text"][:120] + "…" for i in g[:3]]))

    echoes = []
    for i in range(len(chunks)):
        for j in range(i + 1, len(chunks)):
            if chunks[i]["writing"] != chunks[j]["writing"] and sim[i, j] >= echo:
                echoes.append((float(sim[i, j]), i, j))
    echoes.sort(reverse=True)
    for s, i, j in echoes[:4]:
        findings.append(Finding("eco_entre_capitulos", "dato", "modelo", "temas",
                                f"Un pasaje del capítulo {chunks[i]['chapter']} y otro del capítulo "
                                f"{chunks[j]['chapter']} se parecen mucho para el modelo (similitud {s:.2f}).", [],
                                [chunks[i]["text"][:120] + "…", chunks[j]["text"][:120] + "…"]))
    return findings, {"available": True, "model": name, "passages": len(chunks), "groups": out_groups,
                      "seconds": {"load": round(t_load, 2), "embed": round(t_embed, 2)},
                      "dims": int(vecs.shape[1]) if len(chunks) else 0}
