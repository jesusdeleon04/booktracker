"""
Split a book of verse from Project Gutenberg into poems.

Pure functions (no network). HTML is preferred: it marks stanzas and
indentation; plain text is the fallback. The Project Gutenberg header and
licence, footnotes, page and line numbers, tables of contents, prologues and
notes are left out. A book the header marks as copyrighted raises `Restricted`.

A poem is {"title", "section", "lines"}; stanza breaks are empty lines.
"""
import re

from bs4 import BeautifulSoup, NavigableString, Tag

from .wikidata import fold

MAX_INDENT = 24


class Restricted(Exception):
    """The book may not be reused (copyrighted, or a translation we can't attribute)."""


_SKIP_SECTION = re.compile(
    r"^(prologo|prefacio|prefazione|preface|prefacio|avant propos|introduccion|introduction|introducao|"
    r"introduzione|einleitung|vorwort|notas?|notes?|note|anmerkungen|indice|index|table des matieres|table|"
    r"contents|inhalt|erratas?|errata|vocabulario|glosario|glossaire|glossary|apendice|appendix|appendice|"
    r"obras del autor|del mismo autor|colophon|colofon|transcriber s notes?|nota del transcriptor|footnotes)\b"
)
_IMPRINT = re.compile(r"\b(libreria|imprenta|editorial|editor|ediciones|tipografia|livraria|typographia|editeur|"
                      r"imprimerie|tipografico|editore|verlag|publishers?|printed)\b")
_ROMAN = re.compile(r"^[IVXLC]+\.?$")
_CANTO = re.compile(r"^[IVXLC]{1,7}(\.?\s*[-—–]\s*\S.{0,50}|\.?)$")
# Prose set in a narrow column breaks after articles and prepositions far more often than verse does.
_DANGLING = re.compile(r"\b(el|la|los|las|un|una|de|del|al|a|en|con|por|para|que|y|su|sus|se|lo)$", re.I)
_JUNK = "style, script, .pagenum, .linenum, .footnote, .footnotes, .fnanchor, sup, figure, .figcenter, " \
        ".figcentertop, img, .pg-boilerplate, #pg-header, #pg-footer, .transnote, .tnote"
_STANZA = {"stanza", "estrofa", "strophe", "strofa"}
_CONTAINER = {"poem", "poetry", "poetry-container", "versos", "verse", "poesia", "gedicht"}
_TITLEISH = re.compile(r"center|centra|^ic$|^c$|subh|poemtitle|^title")


def header_facts(text):
    """{"year", "translator"} from the ebook header; raises Restricted when copyrighted."""
    head = text[:6000]
    if re.search(r"copyrighted project gutenberg|this is a copyrighted|copyrighted ebook", head, re.I):
        raise Restricted("El libro figura como protegido en Project Gutenberg.")
    year = re.search(r"Original publication:[^\n]*?\b(1[5-9]\d\d|20\d\d)\b", head)
    translator = re.search(r"^\s*Translator:\s*(.+)$", head, re.M)
    return {"year": int(year.group(1)) if year else None,
            "translator": translator.group(1).strip() if translator else None}


def _classes(el):
    return {c.lower() for c in el.get("class") or []}


_INDENT_CLASS = re.compile(r"(?:i|indent|vind)(\d{1,2})")


def _is_line(el):
    return any(_INDENT_CLASS.fullmatch(c) for c in _classes(el)) or bool(_classes(el) & {"line", "verse"})


def _indent(el):
    for c in _classes(el):
        m = _INDENT_CLASS.fullmatch(c)
        if m:
            return " " * min(int(m.group(1)), MAX_INDENT)
    m = re.search(r"(?:margin|padding)-left\s*:\s*([\d.]+)em", el.get("style") or "")
    return " " * min(int(round(float(m.group(1)) * 2)), MAX_INDENT) if m else ""


def _clean(line):
    line = line.replace("\xa0", " ").replace(" ", " ").replace(" ", " ").rstrip()
    lead = len(line) - len(line.lstrip(" "))
    return " " * min(lead, MAX_INDENT) + re.sub(r"\s{2,}", " ", line.strip())


def _split_br(el):
    """The element's text as lines, one per <br>."""
    lines, buf = [], []

    def walk(node):
        for child in node.children:
            if isinstance(child, NavigableString):
                if child.__class__.__name__ not in ("Comment", "Doctype"):
                    buf.append(str(child).replace("\r", "").replace("\n", " "))
            elif child.name == "br":
                lines.append("".join(buf))
                buf.clear()
            else:
                if _indent(child) and not "".join(buf).strip():
                    buf.append(_indent(child))
                walk(child)

    walk(el)
    if "".join(buf).strip():
        lines.append("".join(buf))
    # A newline in the source before each verse is not indentation.
    return [l[1:] if l.startswith(" ") and not l.startswith("  ") else l for l in lines]


def _keep(lines):
    """Verse lines only: no stanza numbers, ornaments or licence text."""
    out = []
    for line in (_clean(l) for l in lines):
        bare = line.strip()
        if not bare or bare.isdigit() or re.fullmatch(r"[\W_]+", bare) or "gutenberg" in bare.lower():
            continue
        out.append(line)
    return out


def _stanza_lines(el):
    items = [c for c in el.find_all(["span", "div", "p"], recursive=False) if _is_line(c) or c.name == "p"]
    if items:
        lines = []
        for item in items:
            parts = _split_br(item)
            lines += [_indent(item) + p.strip() if i == 0 else p for i, p in enumerate(parts)]
        return _keep(lines)
    return _keep(_split_br(el))


def _looks_like_verse(lines):
    lengths = [len(l.strip()) for l in lines if l.strip()]
    dangling = sum(1 for l in lines if _DANGLING.search(l.strip()))
    return (len(lengths) >= 2 and max(lengths) <= 62 and sum(lengths) / len(lengths) <= 50
            and dangling <= max(1, len(lengths) * 0.12))


def _title_text(text):
    """'1 ROMANCE…' and 'III AL REY OSCAR' lose their number; a lone number stays."""
    text = " ".join(text.split())
    text = re.sub(r"^\d{1,3}\s+(?=\S)", "", text).strip(" .")
    m = re.match(r"^([IVXLC]{1,7})[.\s]+(.{3,})$", text)
    if m and m.group(2) == m.group(2).upper() and not (m.group(1) == "I" and "." not in text[:3]):
        return m.group(2)
    return text


def _heading_text(el):
    return _title_text(el.get_text(" ", strip=True))


def _groups(lines):
    """Split on blank lines, so a paragraph holding several stanzas keeps them."""
    group = []
    for line in lines:
        if line.strip():
            group.append(line)
        elif group:
            yield group
            group = []
    if group:
        yield group


class _Collector:
    def __init__(self):
        self.poems, self.headings, self.title, self.current = [], {}, None, None
        self.pending = []  # headings seen since the last verse
        self.skip = False

    def heading(self, level, text):
        if not text:
            return
        for deeper in [k for k in self.headings if k >= level]:
            del self.headings[deeper]
        self.headings[level] = text
        self.skip = any(_SKIP_SECTION.match(fold(h)) for h in self.headings.values())
        self.pending.append((level, text))
        self.current = None

    def stanza(self, lines):
        if self.skip or not lines:
            return
        if self.current is None:
            self.current = self._new_poem(lines)
            self.poems.append(self.current)
        if self.current["lines"]:
            self.current["lines"].append("")
        self.current["lines"].extend(lines)

    def _new_poem(self, first):
        seen = [t for _, t in self.pending if re.search(r"\w", t)]
        self.pending = []
        levels = sorted(self.headings)
        section = self.headings[levels[-2]] if len(levels) > 1 else None
        title = seen[-1] if seen else None
        if title and len(seen) > 1 and _ROMAN.match(seen[-2]):
            title = f"{seen[-2]} · {title}"
        if title and _ROMAN.match(title):
            above = [self.headings[k] for k in levels if self.headings[k] != title]
            title = f"{above[-1]} · {title}" if above else f"{title.rstrip('.')} · {_incipit(first)}"
        return {"title": title or _incipit(first), "section": section, "lines": []}

    def result(self):
        out = [p for p in self.poems if sum(1 for l in p["lines"] if l) >= 2]
        # A title page ("Buenos Aires, Librería…, 1879") is laid out like verse.
        return [p for p in out if len(p["lines"]) > 6 or not _IMPRINT.search(fold(" ".join(p["lines"])))]


def _incipit(lines):
    text = lines[0].strip().rstrip(",;:.")
    return text if len(text) <= 60 else text[:57].rsplit(" ", 1)[0] + "…"


def parse_html(html):
    """(poems, facts) from the HTML edition."""
    soup = BeautifulSoup(html, "html.parser")
    body = soup.body or soup
    header = soup.select_one("#pg-header, .pgheader")
    facts = header_facts((header or body).get_text("\n"))
    for el in body.select(_JUNK):
        el.decompose()
    for table in body.find_all("table"):
        if not table.decomposed and not table.select_one(".stanza, .verse, .poem, .poetry, .estrofa"):
            table.decompose()
    marked = len(body.select(".stanza, .estrofa, .poetry, .poem")) >= 3
    out = _Collector()

    def visit(node):
        for child in node.children:
            if not isinstance(child, Tag):
                continue
            classes = _classes(child)
            if re.fullmatch(r"h[1-6]", child.name):
                out.heading(int(child.name[1]), _heading_text(child))
            elif classes & _STANZA:
                out.stanza(_stanza_lines(child))
            elif classes & _CONTAINER:
                if child.find(class_=lambda c: c and c.lower() in _STANZA | _CONTAINER) or child.find(["h2", "h3", "h4", "p"]):
                    visit(child)
                else:
                    out.stanza(_stanza_lines(child))
            elif child.name == "p":
                inside = child.find_parent(class_=lambda c: c and c.lower() in _CONTAINER | _STANZA)
                if inside is not None:
                    text = " ".join(child.get_text(" ", strip=True).split())
                    if text and len(text) <= 70 and any(_TITLEISH.search(c) for c in classes):
                        out.heading(7, _title_text(text))  # number or title set above the verses
                        continue
                    for group in _groups(_split_br(child)):
                        out.stanza(_keep(group))
                    continue
                text = " ".join(child.get_text(" ", strip=True).split())
                if text and len(text) <= 60 and any(_TITLEISH.search(c) for c in classes):
                    out.heading(7, _title_text(text))  # a centred line used as the poem's title or number
                elif not marked and _CANTO.match(text):
                    out.heading(7, text.strip(" ."))  # «I - Cantor y gaucho.»
                elif not marked:
                    raw = child.get_text().split("\n") if not child.find("br") else _split_br(child)
                    lines = _keep(raw)
                    if _looks_like_verse(lines):
                        out.stanza(lines)
            else:
                visit(child)

    visit(body)
    return out.result(), facts


def parse_text(text):
    """(poems, facts) from the plain-text edition."""
    text = text.replace("\r\n", "\n")
    facts = header_facts(text)
    start = re.search(r"\*\*\* ?START OF (?:THE|THIS) PROJECT GUTENBERG[^\n]*\n", text)
    end = re.search(r"\*\*\* ?END OF (?:THE|THIS) PROJECT GUTENBERG", text)
    body = text[start.end() if start else 0 : end.start() if end else len(text)]
    out = _Collector()
    for block in re.split(r"\n\s*\n", body):
        raw = [l.rstrip() for l in block.split("\n") if l.strip()]
        if not raw:
            continue
        only = raw[0].strip()
        if len(raw) == 1 and len(only) <= 60 and (only.isupper() or _ROMAN.match(only)):
            out.heading(3 if _ROMAN.match(only) else 2, only.strip(" ."))
            continue
        lines = _keep(raw)
        if _looks_like_verse(lines):
            out.stanza(lines)
    return out.result(), facts
