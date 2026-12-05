"""
"Poemas para ti" and "Porque guardaste…".

Candidates come from real searches (Wikisource, and PoetryDB for readers in
English) by the themes and poets of the unified profile, so a rated novel can
lead to a poem. They are ranked on what the search already returns (title,
author, theme, rights): opening every candidate to read its verses would break
Wikimedia's rate limits. The rights engine of the catalog applies unchanged.
The poem of the day is not touched.
"""
import threading
import time

from .. import embeddings
from ..http_client import SourceUnavailable
from ..rec_config import CONFIG
from ..recommender import _join, _stars, mmr_select
from ..taxonomy import POEM_THEME_TO_THEMES, THEME_TO_POEM_THEMES, lexicon_themes, theme_label
from ..text import fold
from . import catalog, curated

_memo = {}
_memo_lock = threading.Lock()
_MEMO_TTL = 6 * 3600
_QID_BY_NAME = {fold(v[1]): v[0] for v in curated.POETS.values()}


def _search(source, lang, jurisdiction, errors, theme=None, author=None):
    key = (source, lang, jurisdiction, theme, author)
    with _memo_lock:
        hit = _memo.get(key)
        if hit and time.time() - hit[0] < _MEMO_TTL:
            return hit[1]
    try:
        res = catalog.search("", source=source, lang=lang, jurisdiction=jurisdiction, limit=12, theme=theme,
                             author_qid=author)
    except (SourceUnavailable, catalog.NotFound):
        res = {"items": [], "errors": [catalog.source_error(source)]}
    for err in res.get("errors") or []:
        if err not in errors:
            errors.append(err)
    items = res.get("items") or []
    if items:
        with _memo_lock:
            _memo[key] = (time.time(), items)
            if len(_memo) > 120:
                _memo.pop(min(_memo, key=lambda k: _memo[k][0]))
    return items


def _contract(text):
    """Spanish contractions after joining a theme label: «de el tiempo» -> «del tiempo»."""
    return text.replace(" de el ", " del ").replace(" a el ", " al ")


def _candidates(queries, lang, jurisdiction, errors, interests=None):
    """queries: [("theme"|"author", value)]; interests: poetry theme -> the reader's theme that asked for it."""
    out = {}
    interests = interests or {}
    for kind, value in queries:
        if kind == "theme":
            found = _search("wikisource", lang, jurisdiction, errors, theme=value)
            if lang == "en":
                found = found + _search("poetrydb", lang, jurisdiction, errors, theme=value)
        else:
            found = _search("wikisource", lang, jurisdiction, errors, author=value)
        for item in found:
            c = out.setdefault(item["id"], {"item": item, "themes": [], "via": None})
            if kind == "theme" and interests.get(value):
                c["via"] = (value, interests[value])
            for theme in POEM_THEME_TO_THEMES.get(value, []) if kind == "theme" else []:
                if theme not in c["themes"]:
                    c["themes"].append(theme)
    for c in out.values():
        words = " ".join([c["item"]["title"], *(c["item"].get("preview") or [])])
        for theme in lexicon_themes(words):
            if theme not in c["themes"]:
                c["themes"].append(theme)
    return out


def _author_of(item):
    return ((item.get("author") or {}).get("name")) or ""


def _poet_queries(taste, limit):
    names = sorted(taste.poet_w, key=lambda n: -taste.poet_w[n]) + list(taste.favorite_authors)
    qids = []
    for name in names:
        qid = _QID_BY_NAME.get(fold(name))
        if qid and qid not in qids:
            qids.append(qid)
    return [("author", q) for q in qids[:limit]]


def _theme_queries(themes, limit, interests=None):
    keys = []
    for theme in themes:
        for key in THEME_TO_POEM_THEMES.get(theme, []):
            if key not in keys:
                keys.append(key)
                if interests is not None:
                    interests[key] = theme
                break  # one poetry theme per interest, so interests stay varied
        if len(keys) >= limit:
            break
    return [("theme", k) for k in keys]


def _reason(c, taste):
    author = _author_of(c["item"])
    for anchor in taste.poem_anchors:
        if author and any(fold(a) == fold(author) for a in anchor["authors"]):
            return f"De {author}, como «{anchor['title']}», que guardaste."
    for anchor in taste.poem_anchors:
        shared = [theme_label(t).lower() for t in c["themes"] if t in anchor["themes"]][:2]
        if shared:
            return f"Comparte {_join(shared)} con «{anchor['title']}», que guardaste."
    for book in taste.positive_books[:25]:
        shared = [theme_label(t).lower() for t in c["themes"] if t in (book["themes"] or [])][:2]
        if shared:
            tail = f"que valoraste con {_stars(book['rating'])}" if book.get("rating") else "de tu biblioteca"
            return f"Comparte {_join(shared)} con «{book['title']}», {tail}."
    weights = taste.blended("theme_w")
    liked = [theme_label(t).lower() for t in c["themes"] if weights.get(t, 0) > 0][:2]
    if liked:
        return f"Habla de {_join(liked)}, {'un tema que' if len(liked) == 1 else 'temas que'} te acompaña{'' if len(liked) == 1 else 'n'}."
    if c.get("via"):
        found, interest = c["via"]
        label = theme_label(POEM_THEME_TO_THEMES[found][0]).lower()
        near = theme_label(interest).lower()
        if label != near:
            book = next((b for b in taste.positive_books if interest in (b["themes"] or [])), None)
            source = f"«{book['title']}»" if book else "lo que lees"
            return f"Habla de {label}, cerca de {near} en {source}."
    return "Quizá te interese."


def _rank(candidates, taste, exclude, size):
    weights = taste.blended("theme_w")
    top_theme = max([v for v in weights.values() if v > 0] or [1.0])
    top_poet = max([v for v in taste.poet_w.values() if v > 0] or [1.0])
    centre = taste.centroids.get(embeddings.LEX)
    scored = []
    for pid, c in candidates.items():
        if pid in exclude or pid in taste.seen_poems:
            continue
        item, author = c["item"], _author_of(c["item"])
        vector = embeddings.lexical(item["title"], c["themes"])
        theme_fit = max([max(0.0, weights.get(t, 0.0)) / top_theme for t in c["themes"]] or [0.0])
        if c.get("via"):  # found through a neighbouring theme: counts, a bit less than a direct match
            theme_fit = max(theme_fit, 0.8 * max(0.0, weights.get(c["via"][1], 0.0)) / top_theme)
        similar = max(0.0, embeddings.similarity(vector, centre)) if centre else 0.0
        poet = max(0.0, taste.poet_w.get(author, 0.0)) / top_poet
        free = 1.0 if (item.get("rights") or {}).get("allowsFullText") else 0.0
        score = 0.45 * theme_fit + 0.25 * similar + 0.2 * poet + 0.1 * free
        subject = c["via"][0] if c.get("via") else (c["themes"] or ["_"])[0]  # repeated subjects count against
        book_like = {"title": item["title"], "authors": [author], "genres": [subject], "vector": vector}
        scored.append((score, book_like, c))
    scored.sort(key=lambda x: (-x[0], x[2]["item"]["id"]))
    picked = mmr_select(scored, size, max_per_author=CONFIG.poem_max_per_author, genre_penalty=CONFIG.poem_theme_penalty,
                        lam=CONFIG.mmr_lambda)
    return [(c, score) for _, score, _, c in picked]


def _public(c, reason):
    return {**c["item"], "themes": c["themes"], "reasons": [_contract(reason)]}


def for_you(taste, jurisdiction="intl"):
    lang = taste.lang if taste.lang in ("es", "en") else "es"
    errors = []
    out = {"forYou": {"title": "Poemas para ti", "items": []}, "because": None, "errors": errors}
    kept = {a["key"] for a in taste.poem_anchors}
    interests = {}
    queries = _theme_queries(taste.top_themes(6), CONFIG.poem_theme_queries, interests)
    queries += _poet_queries(taste, CONFIG.poem_author_queries)
    shown = set()
    if queries:
        ranked = _rank(_candidates(queries, lang, jurisdiction, errors, interests), taste, kept,
                       CONFIG.poem_shelf_size)
        out["forYou"]["items"] = [_public(c, _reason(c, taste)) for c, _ in ranked]
        shown = {c["item"]["id"] for c, _ in ranked}

    for anchor in [a for a in taste.poem_anchors if a["kind"] in ("favorite", "save")][:3]:
        author = next((a for a in anchor["authors"] if fold(a) in _QID_BY_NAME), None)
        queries = _theme_queries(anchor["themes"], 1) + ([("author", _QID_BY_NAME[fold(author)])] if author else [])
        if not queries:
            continue
        found = _candidates(queries, lang, jurisdiction, errors)
        related = {pid: c for pid, c in found.items()
                   if set(c["themes"]) & set(anchor["themes"]) or (author and fold(_author_of(c["item"])) == fold(author))}
        ranked = _rank(related, taste, kept | shown, CONFIG.poem_shelf_size)
        if not ranked:
            continue
        items = []
        for c, _ in ranked:
            shared = [theme_label(t).lower() for t in c["themes"] if t in anchor["themes"]][:2]
            if author and fold(_author_of(c["item"])) == fold(author):
                reason = f"De {_author_of(c['item'])}, como el poema que guardaste."
            else:
                reason = f"Por el poema que guardaste: comparte {_join(shared)}."
            items.append(_public(c, reason))
        out["because"] = {"title": f"Porque guardaste «{anchor['title']}»",
                          "anchor": {"id": anchor["key"], "title": anchor["title"]}, "items": items}
        break
    return out
