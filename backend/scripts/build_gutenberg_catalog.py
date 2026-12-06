"""
Build services/poetry/catalogs/gutenberg_catalog.json from Project Gutenberg's
official catalog feed and Wikidata. Run by hand, offline once downloaded:

    python backend/scripts/build_gutenberg_catalog.py pg_catalog.csv.gz pg_authors.csv [countries.csv]

* pg_catalog.csv.gz: https://gutenberg.pglaf.org/cache/epub/feeds/pg_catalog.csv.gz
  (or the gutenberg.org copy). Updated weekly.
* pg_authors.csv: Wikidata Query Service, CSV with columns
  p,pg,label,birth,death,langs for every item with a Gutenberg author id (P1938).
* countries.csv (optional): columns p,countries ("Colombia|España").

Only books that may be used from Colombia get in (life + 80: everyone involved
died in 1945 or earlier). Any doubt leaves a book out; the reasons are counted.
"""
import collections
import csv
import gzip
import io
import json
import os
import re
import sys
from datetime import date

BACKEND = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BACKEND)

from services.poetry import curated, rights  # noqa: E402
from services.text import fold  # noqa: E402

OUT = os.path.join(BACKEND, "services", "poetry", "catalogs", "gutenberg_catalog.json")
LANGS = ("es", "pt", "it", "fr", "de", "ca", "gl", "en")
VERSE_SUBJECT = re.compile(r"poetry|poems|poesía|sonnets|ballads", re.I)
VERSE_TITLE = {
    "es": r"poes[ií]a|poemas?\b|versos|rimas|sonetos|romancero|cantos|odas|coplas|cantares",
    "pt": r"poesias?|poemas?\b|versos|rimas|sonetos|cantos|odes",
    "it": r"poesie|poemi|rime|versi|sonetti|canti|odi\b",
    "fr": r"po[ée]sies|po[èe]mes|vers\b|rimes|sonnets|chansons",
    "ca": r"poesies|versos|cants|poemes", "gl": r"cantares|versos|poes",
    "de": r"gedichte|lieder|balladen", "en": r"poems|poetry|verses|sonnets|ballads",
}
# Known books of verse the catalog doesn't mark as such (the parser still only keeps verse).
EXTRA_BOOKS = {47650, 51711, 52894, 53867, 70984, 72665, 75703}
# Found by reading them: not books of verse, or prose that looks like verse. Left out.
NOT_VERSE = {36573: "novela", 63525: "ensayo", 67092: "traducción en prosa", 14795: "teatro",
             57303: "traducción en prosa", 46201: "traducción en prosa", 49063: "traducción en prosa"}
# Roles that add protected material or edit the text itself.
EDITING_ROLES = {"Editor", "Annotator", "Commentator", "Compiler", "Author of introduction, etc.", "Contributor"}


def free_in_colombia(death):
    return death is not None and rights.classify(author_death=death, source_declares_pd=True,
                                                 jurisdiction="co")["status"] == "public_domain"


def people(raw):
    for part in filter(None, (p.strip() for p in raw.split(";"))):
        role = re.search(r"\[([^\]]+)\]$", part)
        clean = re.sub(r"\s*\[[^\]]+\]$", "", part)
        years = re.search(r",\s*(\d{3,4})\??\s*-\s*(\d{3,4})?\??$", clean)
        name = clean[: years.start()] if years else clean
        name = re.sub(r"\s*\([^)]*\)", "", name).strip(" ,")
        yield {"name": name, "role": role.group(1) if role else None,
               "birth": int(years.group(1)) if years else None,
               "death": int(years.group(2)) if years and years.group(2) else None}


def display_name(name):
    parts = [p.strip() for p in name.split(",")]
    return f"{parts[1]} {parts[0]}" if len(parts) == 2 and parts[1] else parts[0]


def load_wikidata(path):
    """{(birth, death): [(qid, label tokens, languages)]}"""
    merged = {}
    with open(path, encoding="utf-8", newline="") as fh:
        for r in csv.DictReader(fh):
            qid = r["p"].rsplit("/", 1)[-1]
            entry = merged.setdefault(qid, {"tokens": set(fold(r["label"]).split()), "years": set(), "langs": set()})
            entry["langs"].update(x for x in r["langs"].split(",") if x)
            if r["death"].isdigit():
                entry["years"].add((int(r["birth"]) if r["birth"].isdigit() else None, int(r["death"])))
    by_years = collections.defaultdict(list)
    for qid, e in merged.items():
        for years in e["years"]:
            by_years[years].append((qid, e["tokens"], e["langs"]))
    return by_years


def match_author(person, wikidata):
    """(qid, languages) of the Wikidata person with the same years and surname, or (None, set())."""
    surname = set(fold(person["name"].split(",")[0]).split())
    hits = [(q, langs) for q, tokens, langs in wikidata.get((person["birth"], person["death"]), [])
            if surname & tokens]
    return hits[0] if len(hits) == 1 else (None, set())


def judge(row, wikidata):
    """(book entry, None) or (None, reason it stays out)."""
    lang = row["Language"]
    persons = list(people(row["Authors"]))
    main = [p for p in persons if p["role"] is None]
    if len(main) != 1 or main[0]["name"] in ("Various", "Anonymous", "Unknown"):
        return None, "sin autor único"
    author = main[0]
    if author["death"] is None:
        return None, "sin fecha de muerte"
    if not free_in_colombia(author["death"]):
        return None, "autor protegido en Colombia"
    if any(p["role"] in EDITING_ROLES and not free_in_colombia(p["death"]) for p in persons):
        return None, "editor o prologuista protegido o sin fechas"
    qid, languages = match_author(author, wikidata)
    translators = [p for p in persons if p["role"] == "Translator"]
    if translators:
        if any(not free_in_colombia(t["death"]) for t in translators):
            return None, "traductor protegido o sin fecha"
    else:
        if "Translations" in row["Subjects"]:
            return None, "traducción sin traductor"
        if not languages:
            return None, "idioma original del autor sin verificar"
        if lang not in languages:
            return None, "posible traducción sin traductor"
    translator = max(translators, key=lambda t: t["death"]) if translators else None
    key = curated.BY_QID.get(qid)
    return [int(row["Text#"]), " ".join(row["Title"].split()),
            curated.POETS[key][1] if key else display_name(author["name"]), qid, author["birth"], author["death"], lang,
            display_name(translator["name"]) if translator else None, translator["death"] if translator else None], None


def main(catalog_csv, authors_csv, countries_csv=None):
    wikidata = load_wikidata(authors_csv)
    books, excluded = [], collections.defaultdict(collections.Counter)
    with io.TextIOWrapper(gzip.open(catalog_csv), encoding="utf-8", newline="") as fh:
        for row in csv.DictReader(fh):
            lang = row["Language"]
            if row["Type"] != "Text" or lang not in LANGS:
                continue
            verse = (int(row["Text#"]) in EXTRA_BOOKS
                     or VERSE_SUBJECT.search(row["Subjects"] + " " + row["Bookshelves"])
                     or (row["LoCC"].startswith("P") and re.search(VERSE_TITLE[lang], row["Title"], re.I)))
            if not verse:
                continue
            if int(row["Text#"]) in NOT_VERSE:
                excluded[lang]["no es poesía (revisado)"] += 1
                continue
            entry, reason = judge(row, wikidata)
            if entry:
                books.append(entry)
            else:
                excluded[lang][reason] += 1
    countries = {}
    if countries_csv:
        wanted = {b[3] for b in books if b[3]}
        with open(countries_csv, encoding="utf-8", newline="") as fh:
            for r in csv.DictReader(fh):
                qid = r["p"].rsplit("/", 1)[-1]
                if qid in wanted and r["countries"]:
                    countries[qid] = r["countries"].split("|")[:3]
    books.sort(key=lambda b: (b[6], fold(b[2]), b[0]))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="\n") as fh:
        fh.write('{"generated": "%s",\n"columns": ["id","title","author","qid","birth","death","lang","translator",'
                 '"translatorDeath"],\n' % date.today().isoformat())
        fh.write('"excluded": %s,\n' % json.dumps({k: dict(v) for k, v in excluded.items()}, ensure_ascii=False))
        fh.write('"countries": %s,\n"books": [\n' % json.dumps(countries, ensure_ascii=False, sort_keys=True))
        fh.write(",\n".join(json.dumps(b, ensure_ascii=False) for b in books))
        fh.write("\n]}\n")
    for lang in LANGS:
        mine = [b for b in books if b[6] == lang]
        print(f"{lang}: {len(mine):5d} libros, {len({b[2] for b in mine}):4d} autores | fuera: {dict(excluded[lang])}")
    print("total", len(books), "bytes", os.path.getsize(OUT))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main(*sys.argv[1:])
