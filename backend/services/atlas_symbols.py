"""Atlas narrativo · a hypothesis of what a symbol does in the story (Refinamiento, ajuste 2, 9 Dec 2026).

Not a reading: a fixed template filled with measured data, each datum saying where it comes from, and the passages it
rests on, literal. For every symbol card the engine proposed (and every symbol of the author's that has no meaning
written yet), on the paragraphs where it is named:

* how many places and in how many writings (the one count of every view: services/atlas_query.places_by_writing);
* the cards it goes with: named in the same paragraph in at least MIN_TOGETHER paragraphs and in at least SHARE of its
  paragraphs (statistics on the mentions);
* the words that repeat in its sentences (at least MIN_WORD times; empty words, its own name and the cards' names aside);
* the states of the declared lexicon (services/atlas/roles.STATES: sleep, memory, absence, death…) named in its paragraphs.

With fewer than MIN_PLACES places in MIN_WRITINGS writings, or nothing that repeats, there is no basis: no finding (the
stats say how many were left quiet). The finding `hipotesis_simbolo` is unconfirmed, method estadistica, with its rule and
confidence; «Aceptar» confirms a proposed card and keeps the filled template as a SUGGESTED reading (attrs.significadoSugerido,
marked generated): never as the author's text, which stays in attrs.significado.
"""
from collections import Counter, defaultdict

from atlas_models import AtlasEntity, AtlasMention
from services import atlas_query
from services.atlas import reconcile, source
from services.atlas import text as T
from services.atlas.roles import states_in
from services.atlas.themes import STOP

CODE = "hipotesis_simbolo"
MIN_PLACES, MIN_WRITINGS, MIN_TOGETHER, SHARE, MIN_WORD = 3, 2, 2, 0.3, 2
RULE = (f"plantilla con datos medidos: lugares y escritos (la cuenta única); fichas nombradas en el mismo párrafo en {MIN_TOGETHER} o más "
        f"párrafos y en el {int(SHARE * 100)} % o más de los suyos; palabras que se repiten {MIN_WORD} o más veces en sus frases (sin "
        f"palabras vacías ni nombres); estados del léxico declarado en sus párrafos. Si no hay {MIN_PLACES} lugares en {MIN_WRITINGS} "
        f"escritos o nada se repite, no se propone nada.")


def _hypothesis(sym, chapters, by_writing, places, names):
    total = sum(places.values())
    if total < MIN_PLACES or len(places) < MIN_WRITINGS:
        return None
    col = {c["writing_id"]: c for c in chapters}
    paras, sents = [], []
    for wid, hits in by_writing.items():
        ch = col.get(wid)
        if ch is None:
            continue
        pspans, sspans = T.paragraphs(ch["text"]), T.sentences(ch["text"])
        for s, e, eid in hits:
            if eid != sym.id:
                continue
            p, q = T.unit_of(pspans, s), T.unit_of(sspans, s)
            if p >= 0:
                paras.append((wid, pspans[p]))
            if q >= 0:
                sents.append((wid, sspans[q]))
    paras, sents = sorted(set(paras)), sorted(set(sents))
    with_cards = Counter()
    states = Counter()
    for wid, (ps, pe) in paras:
        others = {eid for s, e, eid in by_writing[wid] if ps <= s < pe and eid != sym.id and eid in names}
        with_cards.update(others)
        states.update({k for k, _w in states_in(col[wid]["text"][ps:pe])})
    banned = set(T.fold_key(sym.name).split()) | {w for n in names.values() for w in T.fold_key(n).split()}
    words = Counter()
    for wid, (s, e) in sents:
        seen = set()
        for w in T.fold_key(col[wid]["text"][s:e]).split():
            w = w.strip(".,;:¡!¿?«»\"'()—-")
            if len(w) >= 4 and w not in STOP and w not in banned and w not in seen:
                seen.add(w)
                words[w] += 1
    n = len(paras)
    cards = [(eid, k) for eid, k in with_cards.most_common() if k >= MIN_TOGETHER and k / max(1, n) >= SHARE][:2]
    rep = [(w, k) for w, k in words.most_common() if k >= MIN_WORD][:3]
    st = [(s, k) for s, k in states.most_common() if k >= MIN_WORD][:1]
    if not (cards or rep or st):
        return None
    parts = [f"«{sym.name}» aparece {total} {'vez' if total == 1 else 'veces'} en {len(places)} escritos ({n} párrafos)."]
    if cards:
        parts.append("Suele ir con " + " y ".join(f"«{names[e]}» ({k} de {n} párrafos)" for e, k in cards) + ".")
    if rep:
        parts.append("En sus frases se repiten " + ", ".join(f"«{w}» ({k})" for w, k in rep) + ".")
    if st:
        parts.append(f"En sus párrafos aparece el estado «{st[0][0]}» ({st[0][1]} veces).")
    anchors = [f"«{names[cards[0][0]]}»"] if cards else []
    anchors += [f"«{rep[0][0]}»"] if rep else []
    anchors += [f"el estado «{st[0][0]}»"] if st else []
    reading = "Lectura por plantilla: su función podría estar ligada a " + " y a ".join(anchors) + "."
    quotes, picked = [], list(sents[:1])
    if cards:  # and the first sentence that shares a paragraph with the card it goes with most
        top = cards[0][0]
        for wid, (s, e) in sents:
            if any(ps <= s < pe and any(ps <= h[0] < pe and h[2] == top for h in by_writing[wid]) for w2, (ps, pe) in paras if w2 == wid):
                picked.append((wid, (s, e)))
                break
    for wid, (s, e) in picked:
        q = col[wid]["text"][s:e].strip()[:T.QUOTE_MAX]
        if q and q not in [x["quote"] for x in quotes]:
            quotes.append({"kind": "texto", "quote": q, "writingId": wid, "start": s, "end": e})
    conf = round(min(0.8, 0.3 + 0.1 * len(cards) + 0.05 * len(rep) + 0.1 * len(st) + 0.02 * min(total, 10)), 2)
    data = {"lugares": total, "escritos": len(places), "parrafos": n, "con": [{"id": e, "name": names[e], "parrafos": k} for e, k in cards],
            "palabras": [{"palabra": w, "veces": k} for w, k in rep], "estados": [{"estado": s, "veces": k} for s, k in st]}
    return {"message": " ".join(parts) + " " + reading, "reading": reading, "quotes": quotes, "confidence": conf, "data": data}


def analyze(user_id, book_id, run_id=None, book=None):
    book = book or source.read_book(user_id, book_id, with_text=True)
    ents = {e.id: e for e in AtlasEntity.query.filter_by(book_id=book_id).all()}
    syms = [e for e in ents.values() if e.kind == "simbolo" and (e.origin == "generated_unconfirmed" or not (e.attrs or {}).get("significado"))]
    stats = {"hipotesis": 0, "sin_base": 0}
    proposals = []
    if syms:
        names = {i: e.name for i, e in ents.items() if e.kind in ("personaje", "lugar", "hito", "simbolo", "tema")}
        by_writing = defaultdict(list)
        for m in AtlasMention.query.filter_by(book_id=book_id).all():
            by_writing[m.writing_id].append((m.start_pos, m.end_pos, m.entity_id))
        places = atlas_query.places_by_writing(book_id, [s.id for s in syms])
        for sym in syms:
            h = _hypothesis(sym, book["chapters"], by_writing, places.get(sym.id, {}), names)
            if h is None or not h["quotes"]:
                stats["sin_base"] += 1
                continue
            evidence = h["quotes"] + [{"kind": "regla", "rule": RULE, "method": "estadistica", "confidence": h["confidence"], "datos": h["data"],
                                       "lectura": h["reading"]}]
            proposals.append({"code": CODE, "severity": "sugerencia", "method": "estadistica", "area": "fichas",
                              "message": "Hipótesis por plantilla, sin confirmar: " + h["message"], "entity_ids": [sym.id], "evidence": evidence,
                              "fingerprint": reconcile.fingerprint(CODE, sym.id)})
            stats["hipotesis"] += 1
    reconcile.sync_findings(user_id, book_id, [CODE], proposals, run_id)
    return stats
