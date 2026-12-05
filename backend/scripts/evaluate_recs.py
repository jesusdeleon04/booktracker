"""
Old recommender vs new on synthetic readers. Offline; touches no database.

    python backend/scripts/evaluate_recs.py [--readers 120] [--seed 7]

The old system is loaded exactly as it was, from git (commit b5e2acd). Each
synthetic reader has a long-standing taste (over themes and genres) and, in the
"drift" scenario, a different interest during the last days. The library shows
the first; recent opens, searches and saved poems show both.

What it measures
  precision@12  share of the shelf among the reader's truly 40 best books
  diversity     1 - mean similarity between the books of a shelf (true features)
  coverage      share of the catalog recommended to at least one reader

Caveat: the data are generated with the very structure the new system models
(decay, a recent interest, shared themes). It checks that the mechanisms do what
they claim; it does not show that real readers will like the results more.
"""
import argparse
import importlib
import math
import os
import random
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from services import catalog, recommender, taste as new_taste  # noqa: E402
from services.taxonomy import GENRES, THEMES, detect_themes  # noqa: E402
from services.text import dedupe_key, subject_terms  # noqa: E402

BASELINE_COMMIT = "b5e2acd"
SIZE, RELEVANT = 12, 40
GENRE_KEYS = [g["key"] for g in GENRES]
THEME_KEYS = ["existencialismo", "memoria", "muerte", "amor", "soledad", "mente", "poder", "guerra", "naturaleza",
              "familia", "viajes", "mitos", "crimen", "cosmos", "tiempo", "libertad"]
NOW = datetime.utcnow()


def load_baseline():
    root = tempfile.mkdtemp(prefix="bt-baseline-")
    package = os.path.join(root, "baseline_services")
    os.makedirs(package)
    for name in ("__init__", "taste", "recommender", "taxonomy", "text", "catalog", "sources", "http_client"):
        source = subprocess.run(["git", "show", f"{BASELINE_COMMIT}:backend/services/{name}.py"], cwd=BACKEND,
                                capture_output=True, check=True).stdout
        with open(os.path.join(package, name + ".py"), "wb") as fh:
            fh.write(source)
    sys.path.insert(0, root)
    return (importlib.import_module("baseline_services.taste"),
            importlib.import_module("baseline_services.recommender"),
            importlib.import_module("baseline_services.catalog"))


def make_catalog(rng, size=500):
    theme_words = {t["key"]: t["match"] for t in THEMES}
    genre_words = {g["key"]: g["strong"] for g in GENRES}
    books = []
    for i in range(size):
        genre = rng.choice(GENRE_KEYS)
        themes = rng.sample(THEME_KEYS, 2)
        subjects = [rng.choice(genre_words[genre]).title()] + [rng.choice(theme_words[t]).title() for t in themes]
        terms = subject_terms(subjects)
        author = f"Autora {rng.randrange(size // 3)}"
        title = f"Libro {i:04d}"
        books.append({
            "id": f"ol:{i}", "title": title, "authors": [author], "categories": subjects, "terms": terms,
            "genres": [genre], "themes": detect_themes(terms) or themes, "description": " ".join(subjects),
            "coverUrl": "x", "popularity": rng.randrange(5, 3000), "year": rng.randrange(1850, 2025),
            "dedupeKey": dedupe_key(title, [author]),
            "truth": {("g", genre): 1.0, **{("t", t): 0.8 for t in themes}},
        })
    return books


def make_interest(rng, themes=2, genres=2):
    out = {("t", t): rng.uniform(0.7, 1.0) for t in rng.sample(THEME_KEYS, themes)}
    out.update({("g", g): rng.uniform(0.6, 1.0) for g in rng.sample(GENRE_KEYS, genres)})
    return out


def match(book, interest):
    norm = math.sqrt(sum(v * v for v in book["truth"].values())) * math.sqrt(sum(v * v for v in interest.values()))
    return sum(v * interest.get(k, 0.0) for k, v in book["truth"].items()) / norm if norm else 0.0


def make_reader(rng, books, drift):
    lasting = make_interest(rng)
    recent = make_interest(rng, themes=1, genres=1) if drift else lasting
    utility = {b["id"]: (0.65 * match(b, lasting) + 0.35 * match(b, recent)) + rng.gauss(0, 0.03) for b in books}

    def pick(interest, n, taken):
        pool = sorted((b for b in books if b["id"] not in taken), key=lambda b: -(match(b, interest) + rng.gauss(0, 0.15)))
        chosen = pool[:n]
        taken.update(b["id"] for b in chosen)
        return chosen

    taken = set()
    library = []
    for b in pick(lasting, 14, taken):
        score = match(b, lasting)
        library.append({**b, "status": "read", "rating": 5 if score > 0.6 else 4 if score > 0.4 else 3,
                        "finishedAt": (NOW - timedelta(days=rng.randrange(20, 700))).date().isoformat()})
    for b in pick(make_interest(rng), 3, taken):  # a few things that did not land
        library.append({**b, "status": "read", "rating": 2,
                        "finishedAt": (NOW - timedelta(days=rng.randrange(100, 700))).date().isoformat()})

    def event(kind, b, days, item_type="book", **kw):
        return {"itemKey": kw.pop("key", b["id"]), "itemType": item_type, "kind": kind, "value": None,
                "shelf": kw.pop("shelf", None), "at": NOW - timedelta(days=days), "title": b["title"],
                "authors": b["authors"], "genres": b["genres"], "themes": b["themes"], "terms": b["terms"],
                "vector": None, "vectorModel": None}

    events = []
    for b in pick(recent, 5, set(taken)):  # opened, not added: still recommendable
        events.append(event("open", b, rng.uniform(0, 4), shelf="for-you"))
    top = max((k for k in recent if k[0] == "g"), key=recent.get)
    events.append(event("explore", {"title": "", "authors": [], "genres": [], "themes": [], "terms": [], "id": ""},
                        rng.uniform(0, 3), "topic", key=f"genre:{top[1]}"))
    poem_themes = [k[1] for k in lasting if k[0] == "t"]
    events.append(event("save", {"title": "Un poema", "authors": [], "genres": [], "themes": poem_themes,
                                 "terms": [], "id": "ws.es.x"}, rng.uniform(1, 40), "poem"))
    profile = {"genres": [], "preferences": {"language": "es"}, "favoriteAuthors": []}
    return profile, library, events, utility, taken


def diversity(items, by_id):
    pairs = [1 - match(by_id[a], by_id[b]["truth"]) for i, a in enumerate(items) for b in items[i + 1:]]
    return sum(pairs) / len(pairs) if pairs else 0.0


def run(readers, seed, drift, baseline):
    old_taste, old_recommender, old_catalog = baseline
    rng = random.Random(seed)
    books = make_catalog(rng)
    by_id = {b["id"]: b for b in books}
    catalog.describe_many = old_catalog.describe_many = lambda found, limit=12: found
    totals = {name: {"p": 0.0, "d": 0.0, "seen": set()} for name in ("anterior", "nuevo sin gestos", "nuevo")}
    for _ in range(readers):
        profile, library, events, utility, taken = make_reader(rng, books, drift)
        pool = [b for b in books if b["id"] not in taken]
        best = set(sorted((b["id"] for b in pool), key=lambda i: -utility[i])[:RELEVANT])
        systems = {
            "anterior": (old_recommender, old_taste.build_taste(profile, library, [])),
            "nuevo sin gestos": (recommender, new_taste.build_taste(profile, library, [], None, now=NOW)),
            "nuevo": (recommender, new_taste.build_taste(profile, library, [], events, now=NOW)),
        }
        for name, (module, model) in systems.items():
            shelf = module._rank([dict(b) for b in pool], model, lambda b: module.score_book(b, model),
                                 max_per_author=1)
            ids = [item["id"] for item in shelf]
            totals[name]["p"] += len(best & set(ids)) / SIZE
            totals[name]["d"] += diversity(ids, by_id)
            totals[name]["seen"].update(ids)
    return {name: (t["p"] / readers, t["d"] / readers, len(t["seen"]) / len(books)) for name, t in totals.items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--readers", type=int, default=120)
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args()
    baseline = load_baseline()
    for drift, label in ((False, "Gusto estable"), (True, "Con interés reciente distinto")):
        print(f"\n{label} ({args.readers} lectores, semilla {args.seed})")
        print(f"{'sistema':<20}{'precisión@12':>14}{'diversidad':>12}{'cobertura':>11}")
        for name, (p, d, c) in run(args.readers, args.seed, drift, baseline).items():
            print(f"{name:<20}{p:>14.3f}{d:>12.3f}{c:>11.1%}")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
