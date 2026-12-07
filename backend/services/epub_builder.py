"""EPUB 3 of a Writer's Studio book, written with the standard library only.

The package is generated on demand and kept in a cache folder until the book changes (the file name
is a hash of everything that goes into it). It is never stored in the database and never kept
once the book it came from is gone.
"""
import hashlib
import json
import os
import re
import shutil
import tempfile
import zipfile
from datetime import datetime, timezone
from itertools import groupby
from xml.sax.saxutils import escape, quoteattr

import config
from services import epub_css
from services.book_meta import ROLES

GENERATOR_VERSION = "7"
MAX_MEDIA_BYTES = 60 * 1024 * 1024
CACHE_ROOT = os.path.join(config.DATA_DIR, "cache", "books")
IMAGE_EXT = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}
AUDIO_MIME = {"mp3": "audio/mpeg", "m4a": "audio/mp4", "ogg": "audio/ogg", "webm": "audio/webm"}
ROMAN = [(1000, "M"), (900, "CM"), (500, "D"), (400, "CD"), (100, "C"), (90, "XC"), (50, "L"), (40, "XL"), (10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")]


MATTER_TITLES = {"preface": "Prólogo", "acknowledgements": "Agradecimientos", "about": "Sobre quien escribe",
                 "afterword": "Epílogo", "other": "Otras obras", "credits": "", "dedication": "", "epigraph": ""}


class BookTooBig(ValueError):
    pass


def chapter_number(ed, n):
    """Same rule as editions/index.js chapterNumber."""
    if ed["numbering"] == "none" or n < 1:
        return ""
    if ed["numbering"] == "arabic":
        return str(n)
    out, rest = "", n
    for value, sym in ROMAN:
        while rest >= value:
            out += sym
            rest -= value
    return out


# ─── cache ───────────────────────────────────────────────────────────────────


def _dir(user_id, category_id):
    return os.path.join(CACHE_ROOT, str(user_id), str(category_id))


def cache_key(book, media_ids):
    """Everything that changes the file: the generator, the book and the media (token + sha/size)."""
    blob = json.dumps({"v": GENERATOR_VERSION, "book": book, "media": sorted(media_ids)}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()[:40]


def cache_path(user_id, category_id, key):
    return os.path.join(_dir(user_id, category_id), f"{key}.epub")


def purge_cache(user_id, category_id, keep=None):
    folder = _dir(user_id, category_id)
    if not os.path.isdir(folder):
        return
    if keep is None:
        shutil.rmtree(folder, ignore_errors=True)
        return
    for name in os.listdir(folder):
        if name != f"{keep}.epub":
            try:
                os.remove(os.path.join(folder, name))
            except OSError:
                pass


# ─── pages ───────────────────────────────────────────────────────────────────


def _xhtml(title, body, css="../style.css", body_class=""):
    cls = f' class="{body_class}"' if body_class else ""
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n'
        '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="es" xml:lang="es">\n'
        f'<head><meta charset="utf-8"/><title>{escape(title)}</title><link rel="stylesheet" type="text/css" href="{css}"/></head>\n'
        f"<body{cls}>\n{body}\n</body>\n</html>\n"
    )


# A scene break typed on a line of its own (the same rule as SCENE in frontend/src/lib/print/layout.js)
SCENE_RE = re.compile(r"^\s*(\*\s*\*\s*\*|⁂|\*|-{3,}|~)\s*$")
SHEET_PX = 19  # the sheet's usual letter: a size chosen there is relative to it
SCENE_MARKS = {"asterism": "* * *", "ornament": "✦"}


def scene_html(separator, ornament):
    """How a scene break is drawn: the book design's choice, else the edition's ornament."""
    if separator == "rule":
        return '<hr class="scene-break scene-rule"/>'
    if separator == "space":
        return '<div class="scene-break scene-space" role="separator"></div>'
    mark = SCENE_MARKS.get(separator) or ornament or "* * *"
    return f'<p class="scene-break" role="separator">{escape(mark)}</p>'


def _paragraphs(text, scene=None):
    out = []
    for para in re.split(r"\n{2,}", text.replace("\r\n", "\n")):
        lines = [ln.strip() for ln in para.split("\n") if ln.strip()]
        if scene and len(lines) == 1 and SCENE_RE.match(lines[0]):
            out.append(scene)
        elif lines:
            out.append("<p>" + "<br/>".join(escape(ln) for ln in lines) + "</p>")
    return "\n".join(out)


def _text_block(text, scene=None):
    return _paragraphs(text, scene)


def _run_html(text, style):
    out = escape(text)
    for flag, tag in (("s", "s"), ("u", "u"), ("i", "em"), ("b", "strong")):
        if style.get(flag):
            out = f"<{tag}>{out}</{tag}>"
    css = []
    if style.get("c"):
        css.append(f"color: {style['c']}")
    if style.get("f") in epub_css.DESIGN_STACKS:
        css.append(f"font-family: {epub_css.DESIGN_STACKS[style['f']]}".replace('"', "'"))
    if style.get("z"):
        css.append(f"font-size: {style['z'] / SHEET_PX:.2f}em")
    return f'<span style="{escape("; ".join(css))}">{out}</span>' if css else out


def _rich_paragraphs(paragraphs, lines, scene):
    """The formatted sheet (services/rich_blocks) as XHTML: boxes around quotes around lists around lines."""
    rows, gap = [], False
    for p, line in zip(paragraphs, lines):
        if not line.strip():
            gap = True
            continue
        rows.append((p, line, gap))
        gap = False

    def one(p, line, gap):
        if scene and p["k"] == "p" and SCENE_RE.match(line):
            return scene
        inner = "".join(_run_html(t, st) for t, st in p["r"])
        if p["k"] in ("h2", "h3"):
            tag = "h2" if p["k"] == "h2" else "h3"
            cls = ["sheet-head"]
        else:
            tag, cls = "p", ["sheet"]
        if p.get("a"):
            cls.append(f"al-{p['a']}")
        if p.get("in"):
            cls.append("in")
        if p.get("sp"):
            cls.append("sp")
        if gap:
            cls.append("gap")
        return f'<{tag} class="{" ".join(cls)}">{inner}</{tag}>'

    def lists(group):
        out = []
        for key, items in groupby(group, key=lambda r: (r[0].get("li"), r[0].get("ln"))):
            items = list(items)
            if not key[0]:
                out.extend(one(*r) for r in items)
                continue
            start = f' start="{items[0][0].get("n")}"' if key[0] == "ol" and items[0][0].get("n", 1) != 1 else ""
            out.append(f"<{key[0]}{start}>" + "".join(f"<li>{one(*r)}</li>" for r in items) + f"</{key[0]}>")
        return "\n".join(out)

    def quotes(group):
        return "\n".join(f"<blockquote>{lists(list(g))}</blockquote>" if quoted else lists(list(g))
                         for quoted, g in groupby(group, key=lambda r: bool(r[0].get("q"))))

    return "\n".join(f'<div class="boxed">{quotes(list(g))}</div>' if box else quotes(list(g))
                     for box, g in groupby(rows, key=lambda r: r[0].get("box")))


def _used_fonts(book):
    return {st["f"] for ch in book["chapters"] for b in ch["blocks"] for p in b.get("rich") or [] for _t, st in p["r"] if st.get("f")}


def _cover_svg(book, ed):
    paper, binding = ed["paper"], ed["binding"]
    title = escape(book["title"])
    author = escape(book["author"] or "")
    return (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1800" viewBox="0 0 1200 1800">'
        f'<rect width="1200" height="1800" fill="{binding["cover"]}"/>'
        f'<rect x="60" y="60" width="1080" height="1680" fill="none" stroke="{binding["foil"]}" stroke-width="4"/>'
        f'<text x="600" y="760" text-anchor="middle" font-family="Georgia, serif" font-size="96" fill="{binding["foil"]}">{title}</text>'
        f'<text x="600" y="900" text-anchor="middle" font-family="Georgia, serif" font-size="64" fill="{binding["foil"]}">{escape(ed["ornament"])}</text>'
        f'<text x="600" y="1500" text-anchor="middle" font-family="Georgia, serif" font-size="52" letter-spacing="6" fill="{binding["foil"]}">{author}</text>'
        "</svg>\n"
    )


def build_epub(book, load_media, dest_path, identifier=None):
    """Write the EPUB for `book` (the dict from studio_book.assemble) to `dest_path`.

    `load_media(kind, token)` -> (bytes, mime_or_ext) or None; kind is 'image' or 'audio'.
    Raises BookTooBig when the media would pass MAX_MEDIA_BYTES."""
    design = book.get("design") or {}
    ed = epub_css.with_design(epub_css.get_edition(book["edition"]), design)
    files = {}  # path inside OEBPS -> bytes
    manifest = []  # (id, href, media-type, properties)
    spine = []  # (id, linear)
    nav_entries = []  # (href, label)
    total = [0]
    media_names = {}

    def add_media(kind, token):
        key = (kind, token)
        if key in media_names:
            return media_names[key]
        got = load_media(kind, token)
        if not got:
            media_names[key] = None
            return None
        data, what = got
        if kind == "image":
            mime = what if what in IMAGE_EXT else "image/jpeg"
            ext = IMAGE_EXT[mime]
            folder = "images"
        else:
            ext = what if what in AUDIO_MIME else "mp3"
            mime = AUDIO_MIME[ext]
            folder = "audio"
        total[0] += len(data)
        if total[0] > MAX_MEDIA_BYTES:
            raise BookTooBig(f"Las imágenes y los audios del libro pesan más de {MAX_MEDIA_BYTES // 1024 // 1024} MB. Quita alguno o excluye capítulos.")
        name = f"{folder}/{token}.{ext}"
        files[name] = data
        manifest.append((f"m-{token}", name, mime, ""))
        media_names[key] = (name, mime)
        return media_names[key]

    def page(pid, href, title, body, body_class="", linear=True, nav=None):
        files[href] = _xhtml(title, body, body_class=body_class).encode("utf-8")
        manifest.append((pid, href, "application/xhtml+xml", ""))
        spine.append((pid, linear))
        if nav:
            nav_entries.append((href, nav))

    title, author = book["title"] or "Sin título", book["author"] or ""
    front = book["front"]

    # cover
    cover = front.get("cover")
    got = add_media("image", cover["token"]) if cover and cover.get("token") else None
    if got:
        cover_href, cover_mime = got
        for i, m in enumerate(manifest):
            if m[1] == cover_href:
                manifest[i] = (m[0], m[1], m[2], "cover-image")
        cover_body = f'<section epub:type="cover" class="cover"><img src="../{cover_href}" alt="{escape(title)}"/></section>'
    else:
        files["images/cover.svg"] = _cover_svg(book, ed).encode("utf-8")
        manifest.append(("cover-img", "images/cover.svg", "image/svg+xml", "cover-image"))
        cover_body = '<section epub:type="cover" class="cover"><img src="../images/cover.svg" alt="' + escape(title) + '"/></section>'
    page("cover", "text/cover.xhtml", title, cover_body, body_class="cover", nav="Portada")

    sub = f'<p class="subtitle">{escape(book["subtitle"])}</p>' if book.get("subtitle") else ""
    au = f'<p class="author">{escape(author)}</p>' if author else ""
    page("titlepage", "text/title.xhtml", title, f'<section epub:type="titlepage" class="title-page"><h1>{escape(title)}</h1>{sub}{au}</section>', nav="Portadilla")
    def pieces(items):
        for m in items:
            kind = m["kind"]
            heading = m.get("title") or MATTER_TITLES.get(kind, "")
            body = _text_block(m["text"])
            if kind in ("credits", "dedication", "epigraph"):
                page(m["id"], f"text/{m['id']}.xhtml", heading or "Créditos", f'<section class="{kind}">{body}</section>',
                     nav=heading or None)
            else:
                head = f'<div class="chapter-head"><h1>{escape(heading)}</h1></div>' if heading else ""
                page(m["id"], f"text/{m['id']}.xhtml", heading or title, f"<section>{head}{body}</section>", nav=heading or None)

    items = front.get("items") or []
    pieces([m for m in items if m["kind"] == "credits"])
    if front.get("dedication"):
        page("dedication", "text/dedication.xhtml", "Dedicatoria", f'<section epub:type="dedication" class="dedication">{_text_block(front["dedication"])}</section>', nav="Dedicatoria")
    if front.get("epigraph"):
        page("epigraph", "text/epigraph.xhtml", "Epígrafe", f'<section epub:type="epigraph" class="epigraph">{_text_block(front["epigraph"])}</section>', nav="Epígrafe")

    pieces([m for m in items if m["kind"] in ("dedication", "epigraph")])

    # the index page itself is written once we know every entry (below); reserve its place in the spine
    spine.append(("nav", True))
    if front.get("preface"):
        page("preface", "text/preface.xhtml", "Prólogo", f'<section epub:type="preface"><div class="chapter-head"><h1>Prólogo</h1></div>{_text_block(front["preface"])}</section>', nav="Prólogo")

    pieces([m for m in items if m["kind"] not in ("credits", "dedication", "epigraph")])

    rule = ed["separator"] == "rule"
    scene = scene_html(design.get("separator"), ed.get("ornament"))
    for i, ch in enumerate(book["chapters"], start=1):
        subheads = ""
        for part in ch.get("parts") or []:
            if part.get("depth", 1) == 1:  # a «Parte» opens on a page of its own
                number = f'<span class="part-num">Parte {escape(part["number"])}</span>' if part.get("number") else ""
                page(part["id"], f"text/{part['id']}.xhtml", part["title"] or "Parte",
                     f'<section epub:type="part" class="part-page">{number}<h1>{escape(part["title"])}</h1></section>', nav=part["title"] or "Parte")
            else:
                subheads += f'<p class="part-sub">{escape(part["title"])}</p>'

        num = chapter_number(ed, i)
        blocks = []
        for b in ch["blocks"]:
            if b["type"] == "text":
                if b.get("rich"):
                    blocks.append(_rich_paragraphs(b["rich"], b["text"].split("\n"), scene))
                else:
                    blocks.append(_text_block(b["text"], scene))
            elif b["type"] == "break":
                blocks.append('<div class="page-break"></div>')
            elif b["type"] == "image":
                got = add_media("image", b["token"])
                if got:
                    cap = f"<figcaption>{escape(b['caption'])}</figcaption>" if b.get("caption") else ""
                    blocks.append(f'<figure><img src="../{got[0]}" alt="{escape(b.get("caption") or "")}"/>{cap}</figure>')
            elif b["type"] == "audio":
                got = add_media("audio", b["token"])
                label = b.get("title") or "Audio"
                if got:
                    href = f"../{got[0]}"
                    blocks.append(
                        '<div class="audio-block">'
                        f'<audio controls="controls" src="{href}"><p>{escape(label)}</p></audio>'
                        f'<p><a href="{href}">Escuchar: {escape(label)}</a></p></div>'
                    )
                else:
                    blocks.append(f'<div class="audio-block"><p>[Audio: {escape(label)}]</p></div>')
        orn = '<span class="ornament-rule"></span>' if rule else (f'<span class="ornament" aria-hidden="true">{escape(ed["ornament"])}</span>' if ed["separator"] != "none" else "")
        head = (
            '<header class="chapter-head">'
            + (f'<span class="chapter-num">{escape(num)}</span>' if num else "")
            + f'<h1>{escape(ch["title"])}</h1>{orn}</header>'
        )
        if ch.get("date"):
            head += f'<p class="entry-date">{escape(ch["date"])}</p>'
        label = f"{num}. {ch['title']}" if num else ch["title"]
        page(f"ch{i:03d}", f"text/ch{i:03d}.xhtml", ch["title"], f'<section epub:type="chapter">{subheads}{head}\n' + "\n".join(blocks) + "</section>", nav=label)

    pieces((book.get("back") or {}).get("items") or [])
    if design.get("aboutText"):
        page("about-author", "text/about-author.xhtml", "Sobre quien escribe",
             f'<section><div class="chapter-head"><h1>Sobre quien escribe</h1></div>{_text_block(design["aboutText"])}</section>', nav="Sobre quien escribe")
    if design.get("backText"):
        page("back-cover", "text/back-cover.xhtml", "Contraportada", f'<section class="back-cover">{_text_block(design["backText"])}</section>')

    # index (nav document, also a readable page)
    toc = "\n".join(f'<li><a href="{escape(h)}">{escape(label)}</a></li>' for h, label in nav_entries if label not in ("Portada",))
    nav_doc = (
        '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n'
        '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="es" xml:lang="es">\n'
        '<head><meta charset="utf-8"/><title>Índice</title><link rel="stylesheet" type="text/css" href="style.css"/></head>\n'
        f'<body><nav epub:type="toc" id="toc"><h1>Índice</h1><ol>\n{toc}\n</ol></nav>'
        '<nav epub:type="landmarks" hidden="hidden"><ol><li><a epub:type="cover" href="text/cover.xhtml">Portada</a></li></ol></nav></body></html>\n'
    )
    files["nav.xhtml"] = nav_doc.encode("utf-8")
    manifest.append(("nav", "nav.xhtml", "application/xhtml+xml", "nav"))

    ncx_points = "".join(
        f'<navPoint id="np{i}" playOrder="{i}"><navLabel><text>{escape(label)}</text></navLabel><content src="{escape(h)}"/></navPoint>'
        for i, (h, label) in enumerate(nav_entries, start=1)
    )
    if identifier:
        uid = identifier
    else:  # a stable, well-formed UUID (version 4 layout) derived from the content
        h = hashlib.sha256(json.dumps(book, sort_keys=True).encode()).hexdigest()
        uid = "urn:uuid:" + f"{h[:8]}-{h[8:12]}-4{h[13:16]}-{'89ab'[int(h[16], 16) % 4]}{h[17:20]}-{h[20:32]}"
    files["toc.ncx"] = (
        '<?xml version="1.0" encoding="utf-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">'
        f'<head><meta name="dtb:uid" content={quoteattr(uid)}/></head><docTitle><text>{escape(title)}</text></docTitle><navMap>{ncx_points}</navMap></ncx>\n'
    ).encode("utf-8")
    manifest.append(("ncx", "toc.ncx", "application/x-dtbncx+xml", ""))

    # style + fonts
    def font_href(fname):
        return f"fonts/{fname}"

    families = epub_css.edition_families(ed, _used_fonts(book))
    for fam in families:
        for fname, _w, _s in epub_css.FONT_FILES[fam]:
            with open(os.path.join(epub_css.FONT_DIR, fname), "rb") as fh:
                files[f"fonts/{fname}"] = fh.read()
            manifest.append((f"f-{fname.split('.')[0].lower()}", f"fonts/{fname}", "font/ttf", ""))
    files["style.css"] = (epub_css.font_faces(ed, font_href, families) + "\n" + epub_css.edition_css(ed) + "\n" + epub_css.design_css(design)).encode("utf-8")
    manifest.append(("css", "style.css", "text/css", ""))

    # package document
    modified = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    man = "\n".join(
        f'<item id={quoteattr(i)} href={quoteattr(h)} media-type="{t}"' + (f' properties="{p}"' if p else "") + "/>"
        for i, h, t, p in manifest
    )
    sp = "\n".join(f'<itemref idref="{i}"' + ('' if lin else ' linear="no"') + "/>" for i, lin in spine)
    creator = f"<dc:creator>{escape(author)}</dc:creator>" if author else ""
    meta = book.get("meta") or {}
    if meta.get("description"):
        creator += f"<dc:description>{escape(meta['description'])}</dc:description>"
    creator += "".join(f"<dc:subject>{escape(t)}</dc:subject>" for t in meta.get("tags") or [])
    for n, person in enumerate(meta.get("collaborators") or [], start=1):
        code = ROLES.get(person.get("role"), ROLES["other"])[1]
        creator += (f'<dc:contributor id="c{n}">{escape(person["name"])}</dc:contributor>'
                    f'<meta refines="#c{n}" property="role" scheme="marc:relators">{code}</meta>')
    opf = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="es">\n'
        '<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">'
        f'<dc:identifier id="bookid">{escape(uid)}</dc:identifier><dc:title>{escape(title)}</dc:title>{creator}<dc:language>es</dc:language>'
        f'<meta property="dcterms:modified">{modified}</meta></metadata>\n'
        f"<manifest>\n{man}\n</manifest>\n<spine toc=\"ncx\">\n{sp}\n</spine>\n</package>\n"
    )
    files["content.opf"] = opf.encode("utf-8")

    tmp = dest_path + ".part"
    os.makedirs(os.path.dirname(dest_path), exist_ok=True)
    with zipfile.ZipFile(tmp, "w") as zf:
        zf.writestr(zipfile.ZipInfo("mimetype"), "application/epub+zip", compress_type=zipfile.ZIP_STORED)
        zf.writestr(
            "META-INF/container.xml",
            '<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">'
            '<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>\n',
            compress_type=zipfile.ZIP_DEFLATED,
        )
        for name, data in files.items():
            stored = name.startswith(("audio/", "fonts/")) or name.endswith((".jpg", ".png", ".webp", ".gif"))
            zf.writestr(f"OEBPS/{name}", data, compress_type=zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED)
    os.replace(tmp, dest_path)
    return dest_path
