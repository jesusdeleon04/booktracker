"""A .docx, .pdf or .epub read as the chapters of a book.

The author's words are never rewritten: no spelling, punctuation or spacing is "improved". Each format is
first turned into the same thing, a list of lines (one line = one block of the sheet, see richDoc.js), and
the lines are then cut into chapters. The one exception is a PDF read as prose: a PDF has no paragraphs,
only printed lines, so those are joined back (and a word split by a hyphen at the end of a line is mended).
Reading it "as verses" keeps every printed line.
"""
import io
import json
import posixpath
import re
import statistics
import warnings as _warnings
import zipfile
from collections import Counter
from urllib.parse import unquote
from xml.etree import ElementTree as ET

from bs4 import BeautifulSoup, Comment, NavigableString, Tag

MAX_BYTES = 20 * 1024 * 1024
MAX_XML = 40 * 1024 * 1024  # one part of a document once inflated
MAX_TOTAL = 200 * 1024 * 1024
MAX_CHARS = 5_000_000
MAX_CHAPTERS = 400
MAX_PDF_PAGES = 1500
FORMATS = ("docx", "pdf", "epub")
MODES = ("titulos", "paginas", "uno")
LINE_MODES = ("prosa", "versos")

CHAPTER_RE = re.compile(
    r"^\s*(?:(?:cap[ií]tulo|chapter|parte|libro|canto)\s+(?:\d+|[ivxlcdm]+|primer[oa]?|segund[oa]|tercer[oa]?)\b.{0,70}"
    r"|(?:pr[oó]logo|ep[ií]logo|pre[aá]mbulo|introducci[oó]n)(?:\s*[:.—-].{0,60})?)\s*$", re.IGNORECASE)
ROMAN_RE = re.compile(r"^\s*[IVXL]{1,7}\.?\s*$")
SALTO = "[[salto]]"
OUTSIDE_PARTS = re.compile(r"^(?:parte\b|agradecimientos|sobre |ep[ií]logo|notas?\b|ap[eé]ndice)", re.IGNORECASE)


class ImportProblem(ValueError):
    """The message is shown to the person."""


class Line:
    __slots__ = ("runs", "align", "level", "page", "title_style")

    def __init__(self, runs=None, align=None, level=0, page=False, title_style=False):
        self.runs = runs or []  # [(text, frozenset of marks)]
        self.align = align
        self.level = level  # 1.. for a heading, 0 for text
        self.page = page  # a page break stands right before this line
        self.title_style = title_style  # the document's own "Title" style

    @property
    def text(self):
        return "".join(t for t, _ in self.runs)

    @property
    def blank(self):
        return not self.text.strip()


def _plain(text, **kw):
    return Line([(text, frozenset())] if text else [], **kw)


# ── .docx ─────────────────────────────────────────────────────────────────

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
MC_FALLBACK = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"
ALIGN = {"center": "center", "right": "right", "end": "right", "both": "justify"}


def _open_zip(data, what):
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise ImportProblem(f"El {what} está dañado.")
    if sum(i.file_size for i in zf.infolist()) > MAX_TOTAL or any(i.file_size > MAX_XML for i in zf.infolist()):
        raise ImportProblem(f"El {what} se descomprime a un tamaño demasiado grande.")
    return zf


def _xml(zf, name, what):
    raw = zf.read(name)
    if b"<!ENTITY" in raw:
        raise ImportProblem(f"El {what} tiene un contenido que no se admite.")
    try:
        return ET.fromstring(raw)
    except ET.ParseError:
        raise ImportProblem(f"El {what} está dañado.")


def _val(el, tag):
    found = el.find(W + tag) if el is not None else None
    return found.get(W + "val") if found is not None else None


def _flag(rpr, tag):
    el = rpr.find(W + tag) if rpr is not None else None
    if el is None:
        return None
    return el.get(W + "val") not in ("0", "false", "none")


RUN_FLAGS = (("b", "bold"), ("i", "italic"), ("u", "underline"), ("strike", "strike"))


def _docx_styles(zf):
    """{style id: {level, align, marks, title, toc}} with what each style inherits from the one it is based on."""
    if "word/styles.xml" not in zf.namelist():
        return {}
    raw = {s.get(W + "styleId"): s for s in _xml(zf, "word/styles.xml", "documento").findall(W + "style")}
    done = {}

    def resolve(sid, seen=()):
        if sid in done:
            return done[sid]
        s = raw.get(sid)
        if s is None or sid in seen:
            return {"level": 0, "align": None, "marks": set(), "title": False, "toc": False}
        base = resolve(_val(s, "basedOn"), (*seen, sid))
        out = {"level": base["level"], "align": base["align"], "marks": set(base["marks"]), "title": False, "toc": False}
        name = (_val(s, "name") or "").lower()
        ppr, rpr = s.find(W + "pPr"), s.find(W + "rPr")
        m = re.match(r"^(?:heading|título|titulo|encabezado) ?([1-9])$", name)
        outline = _val(ppr, "outlineLvl")
        if m:
            out["level"] = int(m.group(1))
        elif outline is not None and outline.isdigit() and int(outline) < 9:
            out["level"] = int(outline) + 1
        out["title"] = name in ("title", "puesto")
        out["toc"] = name.startswith("toc ") or name == "toc heading"
        out["align"] = ALIGN.get(_val(ppr, "jc"), out["align"])
        for tag, mark in RUN_FLAGS:
            on = _flag(rpr, tag)
            if on is not None:
                (out["marks"].add if on else out["marks"].discard)(mark)
        done[sid] = out
        return out

    return {sid: resolve(sid) for sid in raw}


def read_docx(data):
    zf = _open_zip(data, "documento")
    if "word/document.xml" not in zf.namelist():
        raise ImportProblem("Este archivo no es un documento de Word (.docx).")
    styles = _docx_styles(zf)
    body = _xml(zf, "word/document.xml", "documento").find(W + "body")
    if body is None:
        raise ImportProblem("El documento está vacío.")
    lines, notes = [], set()
    pending_page = [False]
    plain_style = {"level": 0, "align": None, "marks": set(), "title": False, "toc": False}

    def paragraph(p):
        ppr = p.find(W + "pPr")
        style = styles.get(_val(ppr, "pStyle"), plain_style)
        if style["toc"]:
            notes.add("El índice automático del documento no se importa: la aplicación hace el suyo.")
            return
        level = style["level"]
        outline = _val(ppr, "outlineLvl")
        if outline is not None and outline.isdigit() and int(outline) < 9:
            level = int(outline) + 1
        align = ALIGN.get(_val(ppr, "jc"), style["align"])
        if _flag(ppr, "pageBreakBefore"):
            pending_page[0] = True
        current = []
        broke = [False]

        def end_line():
            lines.append(Line(list(current), align=align, level=level, page=pending_page[0], title_style=style["title"]))
            pending_page[0] = False
            current.clear()

        def walk(el):
            for child in el:
                tag = child.tag
                if tag in (W + "del", W + "moveFrom", W + "pPr", W + "rPr", MC_FALLBACK, W + "instrText"):
                    continue
                if tag == W + "r":
                    run(child)
                elif tag in (W + "drawing", W + "pict", W + "object"):
                    notes.add("Las imágenes y los cuadros de texto del documento no se importan.")
                else:
                    walk(child)

        def run(r):
            rpr = r.find(W + "rPr")
            marks = set(style["marks"]) if not level else set()
            for tag, mark in RUN_FLAGS:
                on = _flag(rpr, tag)
                if on is not None:
                    (marks.add if on else marks.discard)(mark)
            marks = frozenset(marks)
            if _flag(rpr, "vanish"):
                return
            for child in r:
                tag = child.tag
                if tag == W + "t":
                    if child.text:
                        current.append((child.text, marks))
                elif tag == W + "tab":
                    current.append(("\t", marks))
                elif tag == W + "noBreakHyphen":
                    current.append(("‑", marks))
                elif tag in (W + "br", W + "cr"):
                    if child.get(W + "type") in ("page", "column"):
                        if current:
                            end_line()
                        pending_page[0] = True
                        broke[0] = True
                    else:
                        end_line()
                elif tag in (W + "footnoteReference", W + "endnoteReference"):
                    notes.add("Las notas al pie no se importan.")
                elif tag in (W + "drawing", W + "pict", W + "object", "{http://schemas.openxmlformats.org/markup-compatibility/2006}AlternateContent"):
                    notes.add("Las imágenes y los cuadros de texto del documento no se importan.")

        walk(p)
        if current or not broke[0]:  # a paragraph that only held a page break is not an empty line
            end_line()
        if ppr is not None and ppr.find(W + "sectPr") is not None:
            kind = _val(ppr.find(W + "sectPr"), "type")
            if kind != "continuous":
                pending_page[0] = True

    def blocks(el):
        for child in el:
            if child.tag == W + "p":
                paragraph(child)
            elif child.tag != W + "sectPr":
                blocks(child)  # tables, content controls, tracked insertions

    blocks(body)
    title = ""
    if "docProps/core.xml" in zf.namelist():
        el = _xml(zf, "docProps/core.xml", "documento").find("{http://purl.org/dc/elements/1.1/}title")
        title = (el.text or "").strip() if el is not None else ""
    named = next((ln.text.strip() for ln in lines if ln.title_style and not ln.blank), "")
    return lines, named or title, sorted(notes)


# ── .epub ─────────────────────────────────────────────────────────────────

BLOCKS = {"p", "div", "section", "article", "body", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "ul", "ol", "li", "pre",
          "table", "tr", "td", "th", "tbody", "thead", "header", "footer", "aside", "figure", "figcaption", "nav", "dl", "dt", "dd", "hr", "center"}
INLINE_MARKS = {"em": "italic", "i": "italic", "cite": "italic", "strong": "bold", "b": "bold", "u": "underline", "s": "strike", "del": "strike", "strike": "strike"}
SPACES = re.compile(r"[ \t\r\n\f]+")  # HTML's own white space; a hard space (verse indents) is not touched
STANZA_RE = re.compile(r"stanza|estrofa|verse|poem", re.IGNORECASE)


def _soup(raw):
    with _warnings.catch_warnings():
        _warnings.simplefilter("ignore")
        return BeautifulSoup(raw, "html.parser")


def _html_lines(raw):
    """(lines, {anchor id: index of the first line at or after it})."""
    soup = _soup(raw)
    root = soup.body or soup
    lines, anchors = [], {}
    current, state = [], {"level": 0, "align": None, "brs": False, "prev_brs": False}

    def flush(force=False):
        runs = _trim(current)
        current.clear()
        if not runs and not force:
            return
        lines.append(Line(runs, align=state["align"], level=state["level"]))

    def blank():
        if lines and not lines[-1].blank:
            lines.append(Line())

    def walk(node, marks, pre):
        for child in node.children:
            if isinstance(child, Comment):
                continue
            if isinstance(child, NavigableString):
                if type(child) is not NavigableString:
                    continue
                text = str(child)
                if pre:
                    for k, part in enumerate(text.split("\n")):
                        if k:
                            flush(force=True)
                        if part:
                            current.append((part, marks))
                    continue
                text = SPACES.sub(" ", text)
                if text:
                    current.append((text, marks))
                continue
            if not isinstance(child, Tag):
                continue
            name = child.name.lower()
            if name in ("script", "style", "head", "svg", "math") or child.get("hidden") is not None:
                continue
            for key in ("id", "name"):
                if child.get(key):
                    anchors.setdefault(child[key], len(lines))
            if name == "br":
                state["brs"] = True
                flush(force=True)
                continue
            if name not in BLOCKS:
                mark = INLINE_MARKS.get(name)
                walk(child, marks | {mark} if mark else marks, pre)
                continue
            flush()
            if name == "hr":
                lines.append(_plain("* * *", align="center"))
                continue
            stanza = name == "div" and STANZA_RE.search(" ".join(child.get("class") or []))
            if stanza:
                blank()
            before = dict(state)
            if re.match(r"h[1-6]$", name):
                state["level"] = int(name[1])
            style = f"{child.get('style') or ''} {' '.join(child.get('class') or [])}"
            found = re.search(r"text-align:\s*(center|right|justify)", style) or re.search(r"\b(center|centered|centrado)\b", style)
            if name == "center" or found:
                state["align"] = found.group(1) if found and found.group(1) in ("center", "right", "justify") else "center"
            if name == "p":
                state["brs"] = False
                if state["prev_brs"] and child.find("br"):
                    blank()  # two paragraphs made of broken lines are two stanzas
            start = len(lines)
            walk(child, marks, pre or name == "pre")
            if name == "p":
                # an empty paragraph, or one with only a hard space, is a blank line the author left
                flush(force=len(lines) == start)
                state["prev_brs"] = state["brs"]
            else:
                flush()
            if stanza:
                blank()
            state["level"], state["align"] = before["level"], before["align"]

    walk(root, frozenset(), False)
    flush()
    for ln in lines:
        if ln.text.strip("\xa0 ") == "":
            ln.runs = []
    return lines, anchors


def _trim(runs):
    """Drop the white space the markup leaves at both ends of a line (never hard spaces)."""
    runs = list(runs)
    while runs and not runs[0][0].lstrip(" "):
        runs.pop(0)
    while runs and not runs[-1][0].rstrip(" "):
        runs.pop()
    if runs:
        runs[0] = (runs[0][0].lstrip(" "), runs[0][1])
        runs[-1] = (runs[-1][0].rstrip(" "), runs[-1][1])
    return runs


def _join(base, href):
    return posixpath.normpath(posixpath.join(base, unquote(href))) if href else ""


def _epub_toc(zf, opf_dir, manifest, spine_el, names):
    """[(document, anchor, title, depth)] from the navigation document, or from the older NCX."""
    out = []
    nav = next((m for m in manifest.values() if "nav" in m["properties"]), None)
    if nav and nav["path"] in names:
        soup = _soup(zf.read(nav["path"]))
        navs = soup.find_all("nav")
        toc = next((n for n in navs if "toc" in (n.get("epub:type") or "")), navs[0] if navs else None)
        if toc is not None:
            base = posixpath.dirname(nav["path"])
            for a in toc.find_all("a", href=True):
                path, _, frag = a["href"].partition("#")
                depth = len(a.find_parents("ol"))
                out.append((_join(base, path) if path else nav["path"], frag, " ".join(a.get_text().split()), max(1, depth)))
    if out:
        return out
    ncx_id = spine_el.get("toc") if spine_el is not None else None
    ncx = manifest.get(ncx_id) or next((m for m in manifest.values() if m["type"] == "application/x-dtbncx+xml"), None)
    if not ncx or ncx["path"] not in names:
        return out
    ns = "{http://www.daisy.org/z3986/2005/ncx/}"
    nav_map = _xml(zf, ncx["path"], "EPUB").find(ns + "navMap")
    base = posixpath.dirname(ncx["path"])

    def walk(el, depth):
        for point in el.findall(ns + "navPoint"):
            content, label = point.find(ns + "content"), point.find(f"{ns}navLabel/{ns}text")
            if content is not None:
                path, _, frag = (content.get("src") or "").partition("#")
                out.append((_join(base, path), frag, " ".join(((label.text if label is not None else "") or "").split()), depth))
            walk(point, depth + 1)

    if nav_map is not None:
        walk(nav_map, 1)
    return out


def read_epub(data):
    """(chapters, book title, notes). An EPUB already says where its chapters are: its own table of contents."""
    zf = _open_zip(data, "EPUB")
    names = set(zf.namelist())
    if "META-INF/container.xml" not in names:
        raise ImportProblem("Este archivo no es un EPUB válido.")
    if "META-INF/encryption.xml" in names and b"EncryptedData" in zf.read("META-INF/encryption.xml"):
        enc = zf.read("META-INF/encryption.xml")
        if b"http://www.idpf.org/2008/embedding" not in enc and b"http://ns.adobe.com/pdf/enc#RC" not in enc:
            raise ImportProblem("Este EPUB está protegido (DRM) y no se puede leer.")
    root = _xml(zf, "META-INF/container.xml", "EPUB").find(".//{urn:oasis:names:tc:opendocument:xmlns:container}rootfile")
    opf_path = root.get("full-path") if root is not None else None
    if opf_path not in names:
        raise ImportProblem("Este archivo no es un EPUB válido.")
    opf = _xml(zf, opf_path, "EPUB")
    o, opf_dir = "{http://www.idpf.org/2007/opf}", posixpath.dirname(opf_path)
    manifest = {i.get("id"): {"path": _join(opf_dir, i.get("href")), "type": i.get("media-type") or "",
                              "properties": (i.get("properties") or "").split()} for i in opf.findall(f"{o}manifest/{o}item")}
    spine_el = opf.find(f"{o}spine")
    spine = [manifest[r.get("idref")] for r in (spine_el.findall(f"{o}itemref") if spine_el is not None else []) if r.get("idref") in manifest]
    title_el = opf.find(f"{o}metadata/{{http://purl.org/dc/elements/1.1/}}title")
    book_title = " ".join(((title_el.text if title_el is not None else "") or "").split())

    toc = _epub_toc(zf, opf_dir, manifest, spine_el, names)
    by_doc = {}
    for path, frag, label, depth in toc:
        by_doc.setdefault(path, []).append((frag, label, depth))

    chapters, notes, total = [], set(), 0
    for item in spine:
        if "nav" in item["properties"] or item["path"] not in names:
            continue
        raw = zf.read(item["path"])
        if b"<img" in raw or b"<image" in raw:
            notes.add("Las imágenes del EPUB no se importan.")
        lines, anchors = _html_lines(raw)
        total += sum(len(ln.text) for ln in lines)
        if total > MAX_CHARS:
            raise ImportProblem("El libro tiene demasiado texto para importarlo de una vez.")
        cuts = {}
        for frag, label, depth in by_doc.get(item["path"], []):
            at = anchors.get(frag, 0) if frag else 0
            cuts.setdefault(at, (label, depth))
        edges = sorted(cuts) or [0]
        if edges[0] != 0:
            edges.insert(0, 0)
        for k, start in enumerate(edges):
            end = edges[k + 1] if k + 1 < len(edges) else len(lines)
            piece = lines[start:end]
            if start in cuts:
                label, depth = cuts[start]
                chapters.append({"title": label, "depth": depth, "lines": _drop_title(piece, label), "listed": True})
            elif not any(not ln.blank for ln in piece):
                continue
            elif not by_doc:  # no table of contents at all: one document, one chapter
                head = next((ln.text.strip() for ln in piece if ln.level and not ln.blank), "")
                chapters.append({"title": head, "depth": 1, "lines": _drop_title(piece, head), "listed": True})
            elif k == 0 and chapters and chapters[-1]["listed"]:
                chapters[-1]["lines"] += piece  # a chapter that runs over into a second file
            else:
                head = next((ln.text.strip() for ln in piece if ln.level and not ln.blank), "")
                chapters.append({"title": head or "Preliminares", "depth": 1, "lines": _drop_title(piece, head), "listed": False})
    return chapters, book_title, sorted(notes)


def _norm(text):
    return re.sub(r"\W+", "", text or "").casefold()


def _drop_title(lines, title):
    """The heading that gave a chapter its name is its title, not its first line."""
    lines = list(lines)
    first = next((i for i, ln in enumerate(lines) if not ln.blank), None)
    if first is None or not title:
        return lines
    seen = ""
    for i in range(first, min(first + 4, len(lines))):  # "II" and "La casa" may be two headings
        if lines[i].blank:
            continue
        if not lines[i].level and i != first:
            break
        seen += _norm(lines[i].text)
        if seen == _norm(title):
            del lines[first:i + 1]
            return lines
        if not _norm(title).startswith(seen):
            break
    if lines[first].level and _norm(title).endswith(_norm(lines[first].text)) and _norm(lines[first].text):
        del lines[first]
    return lines


# ── .pdf ──────────────────────────────────────────────────────────────────

SENTENCE_END = re.compile(r"[.!?…:;»”\"')\]]\s*$")
PAGE_NUMBER = re.compile(r"^\W*(?:p[aá]g(?:ina|\.)?\s*)?(?:\d{1,4}|[ivxl]{1,7})\W*(?:(?:de|/)\s*\d{1,4}\W*)?$", re.IGNORECASE)


def _pdf_pages(data):
    try:
        from pypdf import PdfReader
    except ImportError:
        raise ImportProblem("Al servidor le falta la librería para leer PDF (pip install pypdf).")
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise ImportProblem("Este PDF está protegido con contraseña.")
        if len(reader.pages) > MAX_PDF_PAGES:
            raise ImportProblem(f"El PDF tiene más de {MAX_PDF_PAGES} páginas.")
        pages, total = [], 0
        for page in reader.pages:
            text = (page.extract_text(extraction_mode="layout", layout_mode_strip_rotated=False) or "") if "/Contents" in page else ""
            total += len(text)
            if total > MAX_CHARS * 2:
                raise ImportProblem("El PDF tiene demasiado texto para importarlo de una vez.")
            pages.append([ln.rstrip() for ln in text.replace("\r", "").replace("\x00", "").split("\n")])
        return reader, pages
    except ImportProblem:
        raise
    except Exception:  # pypdf raises many kinds of errors on a broken file
        raise ImportProblem("No se pudo leer este PDF. Puede estar dañado.")


def _strip_furniture(pages):
    """Running heads, feet and page numbers are the printer's, not the author's. Returns True if any went."""
    def key(line):
        return re.sub(r"\d+", "#", " ".join(line.split())).casefold()

    def apart(page):
        """The first and last lines of a page when white space separates them from the rest."""
        filled = [i for i, ln in enumerate(page) if ln.strip()]
        if len(filled) < 2:
            return set()
        out = set()
        if filled[1] > filled[0] + 1:
            out.add(key(page[filled[0]]))
        if filled[-1] > filled[-2] + 1:
            out.add(key(page[filled[-1]]))
        return out

    seen = Counter()
    for page in pages:
        seen.update(apart(page))
    repeated = {k for k, n in seen.items() if len(pages) >= 4 and n >= max(3, len(pages) * 0.15)}
    removed = False
    for page in pages:
        for from_end in (False, True):
            for _ in range(2):
                filled = [i for i, ln in enumerate(page) if ln.strip()]
                if not filled:
                    break
                i = filled[-1] if from_end else filled[0]
                if not (PAGE_NUMBER.match(page[i].strip()) and len(pages) > 1) and key(page[i]) not in repeated:
                    break
                page[i] = ""
                removed = True
    return removed


def _tidy_page(page):
    """Without the page's blank top and bottom and its common left margin."""
    while page and not page[0].strip():
        page = page[1:]
    while page and not page[-1].strip():
        page = page[:-1]
    margin = min((len(ln) - len(ln.lstrip()) for ln in page if ln.strip()), default=0)
    return [ln[margin:] for ln in page]


LEADERS = re.compile(r"(?:\.\s?){5,}\s*(?:\d{1,4}|[ivxl]{1,7})\s*$", re.IGNORECASE)


def _take_contents(pages):
    """Removes the printed table of contents and returns the names it lists."""
    names = set()
    for page in pages:
        entries = [ln for ln in page if LEADERS.search(ln)]
        if len(entries) < 2:
            continue
        for ln in entries:
            name = " ".join(LEADERS.sub("", ln).split())
            names.update({_norm(name), _norm(re.sub(r"^\d{1,3}\s*[.)·-]\s*", "", name))})
        page[:] = [ln for ln in page if not LEADERS.search(ln) and ln.strip().casefold() not in ("índice", "indice", "contenido", "sumario")]
    return names - {""}


def _openers(pages):
    """{page number: (title, lines used)}: a page that opens with one or two short lines and then a good
    stretch of white is the start of a chapter."""
    found = {}
    for number, page in enumerate(pages):
        head, i = [], 0
        if number == 0:
            continue  # the title page
        while i < len(page) and page[i].strip() and len(head) < 3:
            head.append(" ".join(page[i].split()))
            i += 1
        gap = 0
        while i < len(page) and not page[i].strip():
            gap += 1
            i += 1
        if not 1 <= len(head) <= 2 or gap < 2 or i >= len(page):
            if not (head and re.match(r"^parte\s+\S+$", head[0], re.IGNORECASE) and len(head) <= 2 and i >= len(page)):
                continue
        if any(len(h) > 60 or re.search(r"[.,;:]$", h) for h in head):
            continue
        sep = ". " if head[0].isdigit() else " · "
        found[number] = (sep.join(head), len(head))
    return found


def _drop_caps(page):
    """A large first letter is read on the second line: put it back in front of its word."""
    for i in range(len(page) - 1):
        first, second = page[i].strip(), page[i + 1]
        m = re.match(r"^([A-ZÁÉÍÓÚÑ¿¡—«])\s{2,}(\S.*)$", second)
        if m and first[:1].islower() and (i == 0 or not page[i - 1].strip()):
            indent = page[i + 1][: len(m.group(1))].replace(m.group(1), "")
            page[i] = indent + m.group(1) + first
            page[i + 1] = m.group(2)


def _looks_like_prose(pages):
    lengths = [len(" ".join(ln.split())) for page in pages for ln in page if ln.strip()]
    if len(lengths) < 6:
        return False
    full = sorted(lengths)[int(len(lengths) * 0.9)]
    return full >= 45 and sum(n >= full * 0.82 for n in lengths) / len(lengths) > 0.4


def _pdf_lines(pages, line_mode, headings, listed=frozenset()):
    """Lines of the whole document. `headings` = {page number: {normalised title: depth}} from its bookmarks;
    `listed` = the names in its printed table of contents."""
    openers = _openers(pages)
    has_parts = any(re.match(r"^parte\b", title, re.IGNORECASE) for title, _ in openers.values())
    out = []
    widths = [len(" ".join(ln.split())) for page in pages for ln in page if ln.strip()]
    full = sorted(widths)[int(len(widths) * 0.9)] if widths else 0
    open_paragraph = None  # prose: the line that may still be continued
    for number, page in enumerate(pages):
        wanted = dict(headings.get(number, {}))
        fresh_page = True
        indents = [len(ln) - len(ln.lstrip()) for ln in page if ln.strip()]
        base = statistics.mode(indents) if indents else 0
        previous_blank = False
        if number in openers and not wanted:
            title, used = openers[number]
            level = 1 if not has_parts or OUTSIDE_PARTS.match(title) else 2
            out.append(_plain(title, level=level, page=True))
            page = page[used:]
            open_paragraph, fresh_page = None, False
        for raw in page:
            if not raw.strip():
                if out and not previous_blank and not fresh_page:
                    open_paragraph = None
                    if line_mode == "versos":
                        out.append(Line())
                previous_blank = True
                continue
            previous_blank = False
            collapsed = " ".join(raw.split())
            level = wanted.pop(_norm(collapsed), 0)
            if not level and _norm(collapsed) in listed:
                level = 2 if has_parts else 1
            if not level and (CHAPTER_RE.match(collapsed) or ROMAN_RE.match(collapsed)):
                level = 1
            if line_mode == "versos":
                # inner runs of spaces come from how the page was laid out; the indent of a verse is the author's
                indent = raw[: len(raw) - len(raw.lstrip())]
                out.append(_plain(indent + re.sub(r" {2,}", " ", raw.strip()), page=fresh_page, level=level))
                fresh_page = False
                continue
            indented = len(raw) - len(raw.lstrip()) >= base + 2
            if fresh_page and open_paragraph is not None and not collapsed[:1].islower() and len(open_paragraph[1]) < full * 0.8:
                open_paragraph = None  # a short last line and a capital on the next page: another paragraph
            if open_paragraph is not None and not level and not indented:
                ln, last = open_paragraph
                text = ln.text
                if re.search(r"[^\W\d_]-$", text) and collapsed[:1].islower():
                    text = text[:-1] + collapsed
                else:
                    text = f"{text} {collapsed}"
                ln.runs = [(text, frozenset())]
            else:
                ln = _plain(collapsed, page=fresh_page and open_paragraph is None, level=level)
                out.append(ln)
            fresh_page = False
            # a short line that ends a sentence ends its paragraph; so does a heading
            ends = level or (SENTENCE_END.search(collapsed) and len(collapsed) < full * 0.9)
            open_paragraph = None if ends else (ln, collapsed)
        # a paragraph may run over to the next page
    return out


def _pdf_headings(reader):
    found = {}

    def walk(items, depth):
        for item in items:
            if isinstance(item, list):
                walk(item, depth + 1)
                continue
            try:
                page = reader.get_destination_page_number(item)
                if page is not None and page >= 0 and item.title:
                    found.setdefault(page, {})[_norm(item.title)] = min(depth, 3)
            except Exception:  # a bookmark that points nowhere
                continue

    try:
        walk(reader.outline, 1)
    except Exception:
        pass
    return found


def read_pdf(data, line_mode=None):
    reader, pages = _pdf_pages(data)
    notes = ["Un PDF solo guarda cómo se imprime la página: revisa los párrafos y los versos antes de dar el libro por bueno.",
             "La negrita, la cursiva y las imágenes de un PDF no se importan."]
    if _strip_furniture(pages):
        notes.append("Se quitaron los números de página y los encabezados que se repiten.")
    listed = _take_contents(pages)
    if listed:
        notes.append("El índice impreso del PDF no se importa: la aplicación hace el suyo.")
    pages = [_tidy_page(p) for p in pages]
    for page in pages:
        _drop_caps(page)
    if not any(ln.strip() for p in pages for ln in p):
        raise ImportProblem("Este PDF no tiene texto: parece escaneado (son fotos de las páginas).")
    if line_mode not in LINE_MODES:
        line_mode = "prosa" if _looks_like_prose(pages) else "versos"
    title = ""
    try:
        title = " ".join(str((reader.metadata or {}).get("/Title") or "").split())
    except Exception:
        pass
    return _pdf_lines(pages, line_mode, _pdf_headings(reader), listed), title, notes, line_mode


# ── cutting into chapters ─────────────────────────────────────────────────


def _short(line):
    text = line.text.strip()
    return 0 < len(text) <= 80 and not re.search(r"[.,;]$", text)


def _guess_headings(lines):
    """A document without heading styles: «Capítulo 3», roman numerals, or short lines all in bold."""
    if any(ln.level for ln in lines):
        return
    named = [ln for ln in lines if not ln.blank and (CHAPTER_RE.match(ln.text) or ROMAN_RE.match(ln.text))]
    if len(named) >= 2:
        for ln in named:
            ln.level = 1
        return
    bold = [ln for i, ln in enumerate(lines)
            if _short(ln) and all("bold" in m for t, m in ln.runs if t.strip()) and (i == 0 or lines[i - 1].blank or ln.page)]
    if len(bold) >= 2:
        for ln in bold:
            ln.level = 1


def _cut(lines, mode):
    chapters = []
    current = None

    def start(title, depth=1, listed=True):
        nonlocal current
        current = {"title": title, "depth": depth, "lines": [], "listed": listed}
        chapters.append(current)

    if mode == "uno":
        start("")
        current["lines"] = [ln for ln in lines if not ln.title_style]
        return chapters

    if mode == "paginas":
        pages = []
        for ln in lines:
            if ln.page or not pages:
                pages.append([])
            pages[-1].append(ln)
        for page in pages:
            filled = [i for i, ln in enumerate(page) if not ln.blank]
            if not filled:
                continue
            first = page[filled[0]]
            title = first.text.strip()
            set_apart = len(filled) > 1 and (first.level or filled[1] > filled[0] + 1 or all("bold" in m for t, m in first.runs if t.strip()))
            body = page[filled[0] + 1:] if _short(first) and set_apart else page
            start(title if len(title) <= 80 else title[:77].rsplit(" ", 1)[0] + "…")
            current["lines"] = list(body)
        return chapters

    previous_heading = None
    for ln in lines:
        if ln.title_style:
            continue  # the name of the book, not a chapter
        if ln.level and not ln.blank:
            # "CAPÍTULO 1" right followed by its name, both as headings of one level, is one chapter
            if previous_heading is not None and ln.level == previous_heading and current and not any(not x.blank for x in current["lines"]) \
                    and (CHAPTER_RE.match(current["title"]) or ROMAN_RE.match(current["title"])):
                current["title"] = f"{current['title']} · {ln.text.strip()}"
                current["lines"] = []
            else:
                start(" ".join(ln.text.split()), ln.level)
            previous_heading = ln.level
            continue
        if current is None:
            if ln.blank:
                continue
            start("Preliminares", listed=False)
        if ln.page and current["lines"]:
            current["lines"].append(_plain(SALTO))
        current["lines"].append(ln)
    return chapters


# ── the result ────────────────────────────────────────────────────────────


def _trim_blank(lines):
    lines = list(lines)
    while lines and (lines[0].blank or lines[0].text == SALTO):
        lines.pop(0)
    while lines and (lines[-1].blank or lines[-1].text == SALTO):
        lines.pop()
    return lines


def _text_of(lines):
    return "\n".join(ln.text if not ln.blank else ("" if not ln.text else ln.text) for ln in lines)


def _rich_of(lines):
    """The formatted sheet's document, or None when there is no shape to keep. One line, one block."""
    if not any(ln.align or any(m for _, m in ln.runs) for ln in lines):
        return None
    content = []
    for ln in lines:
        if ln.text == SALTO:
            content.append({"type": "pageBreak"})
            continue
        if re.match(r"^\s*(\*\s*\*\s*\*|⁂|\*|-{3,}|~)\s*$", ln.text):
            content.append({"type": "sceneBreak", "attrs": {"raw": ln.text}})
            continue
        node = {"type": "paragraph"}
        if ln.align:
            node["attrs"] = {"textAlign": ln.align}
        parts = []
        for text, marks in ln.runs:
            part = {"type": "text", "text": text}
            if marks:
                part["marks"] = [{"type": m} for m in sorted(marks)]
            if parts and parts[-1].get("marks") == part.get("marks"):
                parts[-1]["text"] += text
            else:
                parts.append(part)
        if parts:
            node["content"] = parts
        content.append(node)
    return json.dumps({"type": "doc", "content": content}, ensure_ascii=False)


def _clean_line_breaks(lines):
    """Characters that would split one block into two lines of the text."""
    for ln in lines:
        ln.runs = [(re.sub("[\r\n\x0b\x0c  ]", " ", t).replace("\x00", ""), m) for t, m in ln.runs if t]


def format_of(filename, data):
    ext = (filename or "").rsplit(".", 1)[-1].lower()
    if data[:5] == b"%PDF-":
        return "pdf"
    if data[:4] == b"PK\x03\x04":
        try:
            names = set(zipfile.ZipFile(io.BytesIO(data)).namelist())
        except zipfile.BadZipFile:
            raise ImportProblem("El archivo está dañado.")
        if "word/document.xml" in names:
            return "docx"
        if "META-INF/container.xml" in names:
            return "epub"
    if ext == "doc":
        raise ImportProblem("Los .doc antiguos no se pueden leer. Guárdalo como .docx desde Word e impórtalo de nuevo.")
    raise ImportProblem("Solo se pueden importar documentos .docx, .pdf y .epub.")


def parse(filename, data, mode=None, line_mode=None):
    """{format, title, mode, modes, lineMode, notes, chapters: [{title, content, contentRich, part, listed}]}"""
    if not data:
        raise ImportProblem("El archivo está vacío.")
    if len(data) > MAX_BYTES:
        raise ImportProblem(f"El archivo supera el máximo de {MAX_BYTES // (1024 * 1024)} MB.")
    kind = format_of(filename, data)
    used_lines, modes = None, list(MODES)
    if kind == "epub":
        raw, title, notes = read_epub(data)
        mode = mode if mode == "uno" else "titulos"
        modes = ["titulos", "uno"]
        if mode == "uno":
            joined = []
            for ch in raw:
                if ch["title"] and ch["listed"]:
                    joined += [Line(), _plain(ch["title"]), Line()]
                joined += ch["lines"]
            raw = [{"title": "", "depth": 1, "lines": joined, "listed": True}]
    else:
        if kind == "docx":
            lines, title, notes = read_docx(data)
        else:
            lines, title, notes, used_lines = read_pdf(data, line_mode)
        if sum(len(ln.text) for ln in lines) > MAX_CHARS:
            raise ImportProblem("El documento tiene demasiado texto para importarlo de una vez.")
        _guess_headings(lines)
        if not any(ln.page for ln in lines[1:]):
            modes.remove("paginas")
        if mode not in modes:
            mode = "titulos" if any(ln.level for ln in lines) else ("paginas" if "paginas" in modes and kind == "docx" else "uno")
        if kind == "pdf" and mode != "paginas":
            for ln in lines:
                ln.page = False  # where a PDF happens to turn the page is the printer's choice
        raw = _cut(lines, mode)

    stem = re.sub(r"\.[A-Za-z0-9]{1,5}$", "", (filename or "").replace("\\", "/").rsplit("/", 1)[-1]).strip()
    title = (title or stem or "Libro importado").strip()

    chapters = []
    parts = []  # open headings that hold other chapters: [(depth, title)]
    for i, ch in enumerate(raw):
        _clean_line_breaks(ch["lines"])
        lines = _trim_blank(ch["lines"])
        deeper = i + 1 < len(raw) and raw[i + 1]["depth"] > ch["depth"]
        while parts and parts[-1][0] >= ch["depth"]:
            parts.pop()
        if deeper and not any(not ln.blank for ln in lines):
            parts.append((ch["depth"], ch["title"]))  # a heading with only chapters under it is a part
            continue
        if not any(not ln.blank for ln in lines) and not ch["title"]:
            continue
        chapters.append({
            "title": (ch["title"] or (title if len(raw) == 1 else f"Capítulo {len(chapters) + 1}"))[:300],
            "content": _text_of(lines),
            "contentRich": _rich_of(lines),
            "part": [t for _, t in parts][:2],
            "listed": ch["listed"],
        })
    if not any(c["content"].strip() for c in chapters):
        raise ImportProblem("No se encontró texto en el archivo.")
    if len(chapters) > MAX_CHAPTERS:
        raise ImportProblem(f"Salen más de {MAX_CHAPTERS} capítulos. Elige otra forma de dividirlo.")
    return {"format": kind, "title": title[:200], "mode": mode, "modes": modes, "lineMode": used_lines, "notes": notes, "chapters": chapters}
