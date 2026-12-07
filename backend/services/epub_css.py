"""An edition (paper, type, ornaments) as the stylesheet of a generated EPUB.

The editions are the ones of the reading room: `assets/editions.json` is written from
`frontend/src/reading/editions/index.js` (`node scripts/export-editions.mjs`), so the book looks the same
in the room, in the PDF and in an e-reader. This module is the Python port of `editions/toEpubCss.js`
plus the rules for the pages only a generated book has (cover, title page, index, audio).
"""
import json
import os
import re

ASSETS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets")
FONT_DIR = os.path.join(ASSETS, "fonts")

with open(os.path.join(ASSETS, "editions.json"), encoding="utf-8") as _fh:
    _DATA = json.load(_fh)

EDITIONS = _DATA["editions"]
DEFAULT_EDITION = _DATA["default"]


def get_edition(edition_id):
    return EDITIONS.get(edition_id) or EDITIONS[DEFAULT_EDITION]


# CSS family name (as the editions write it) -> [(file, weight, style)]. Only OFL fonts.
FONT_FILES = {
    "EB Garamond Variable": [("EBGaramond_400Regular.ttf", "400", "normal"), ("EBGaramond_400Regular_Italic.ttf", "400", "italic")],
    "Cormorant Garamond": [("CormorantGaramond_500Medium.ttf", "100 900", "normal")],
    "Courier Prime": [
        ("CourierPrime_400Regular.ttf", "400", "normal"),
        ("CourierPrime_700Bold.ttf", "700", "normal"),
        ("CourierPrime_400Regular_Italic.ttf", "400", "italic"),
    ],
    "Instrument Sans Variable": [("InstrumentSans_400Regular.ttf", "400", "normal"), ("InstrumentSans_400Regular_Italic.ttf", "400", "italic")],
}


# the font ids of a book's design (frontend/src/lib/print/design.js) -> the family stacks of the editions
DESIGN_STACKS = {
    "eb": '"EB Garamond Variable", Georgia, serif',
    "cormorant": '"Cormorant Garamond", "EB Garamond Variable", Georgia, serif',
    "sans": '"Instrument Sans Variable", ui-sans-serif, system-ui, sans-serif',
    "courier": '"Courier Prime", "Courier New", ui-monospace, monospace',
}


def with_design(ed, design):
    """The edition with what the author chose for this book. Page size and margins are the e-reader's."""
    design = design or {}
    out = dict(ed, type=dict(ed["type"]))
    if design.get("bodyFont") in DESIGN_STACKS:
        out["type"]["body"] = DESIGN_STACKS[design["bodyFont"]]
    if design.get("titleFont") in DESIGN_STACKS:
        out["type"]["display"] = DESIGN_STACKS[design["titleFont"]]
    if design.get("numbering") in ("arabic", "roman", "none"):
        out["numbering"] = design["numbering"]
    if "justify" in design:
        out["type"]["justify"] = out["type"]["hyphens"] = bool(design["justify"])
    if "dropcap" in design:
        out["dropcap"] = (ed["dropcap"] if ed["dropcap"] != "none" else "plain") if design["dropcap"] else "none"
    return out


def design_css(design):
    design = design or {}
    out = [
        ".part-page { text-align: center; margin-top: 30%; }",
        ".part-page h1 { font-size: 2.1em; }",
        ".part-page .part-num { display: block; text-align: center; text-indent: 0; font-style: italic; }",
        ".part-sub { text-align: center; text-indent: 0; font-style: italic; margin: 2em 0 0; }",
        ".credits { margin-top: 40%; font-size: .85em; }",
        ".credits p, .back-cover p { text-indent: 0; text-align: start; }",
    ]
    if "indent" in design:
        out.append("p { text-indent: %s; }" % ("1.3em" if design["indent"] else "0"))
    return "\n".join(out)


def edition_families(ed, extra=()):
    """The font families an edition uses, in the order they appear (body first)."""
    names = []
    for stack in (ed["type"]["body"], ed["type"]["display"], *[DESIGN_STACKS[f] for f in sorted(extra) if f in DESIGN_STACKS]):
        # the first family of each stack is the one the edition means; the rest are fallbacks
        fam = next(iter(re.findall(r'"([^"]+)"', stack)), None)
        if fam in FONT_FILES and fam not in names:
            names.append(fam)
    return names


def font_faces(ed, href_for, families=None):
    """@font-face rules for the families of this edition; `href_for(filename)` is the path inside the package."""
    out = []
    for fam in families or edition_families(ed):
        for fname, weight, style in FONT_FILES[fam]:
            out.append(
                f'@font-face {{ font-family: "{fam}"; font-weight: {weight}; font-style: {style}; src: url("{href_for(fname)}") format("truetype"); }}'
            )
    return "\n".join(out)


def edition_css(ed):
    """Port of editionToCss(edition) with the default settings."""
    paper, typ = ed["paper"], ed["type"]
    size = f"{typ['size'] * 100:.1f}%"
    justify = typ["justify"]
    if ed["separator"] == "rule":
        separator = f"hr {{ border: 0; border-top: 1px solid {paper['rule']}; margin: 2em 25%; }}"
    else:
        separator = (
            f"hr {{ border: 0; height: 1.6em; margin: 1.4em 0; text-align: center; color: {paper['accent']}; }}\n"
            f'hr::after {{ content: "{ed["ornament"]}"; letter-spacing: .4em; }}'
        )
    if ed["dropcap"] == "none":
        dropcap = ""
    else:
        dc_size = "3.6em" if ed["dropcap"] == "illuminated" else "3em"
        dropcap = (
            "[data-dc]::first-letter {\n"
            f"  float: left; font-family: {typ['display']}; font-weight: 500; line-height: .82; padding: .06em .09em 0 0;\n"
            f"  font-size: {dc_size}; color: {paper['accent']};\n}}"
        )
    return f"""html, body {{ background: {paper['bg']}; color: {paper['ink']}; }}
a:any-link {{ color: {paper['accent']}; }}
::selection {{ background: {paper['accent']}; color: {'#10151f' if paper['night'] else '#fff7ea'}; }}
html {{ font-size: {size}; }}
body, p, li, blockquote, dd, td, th {{
  font-family: {typ['body']};
  line-height: {typ['leading']};
  {'text-align: justify; text-justify: inter-word;' if justify else 'text-align: start;'}
  hyphens: {'auto' if typ['hyphens'] else 'manual'}; -webkit-hyphens: {'auto' if typ['hyphens'] else 'manual'};
  font-variant-numeric: lining-nums;
  orphans: 2; widows: 2;
}}
body {{ margin: 0 5%; }}
p {{ margin: 0 0 .7em; text-indent: {'0' if ed['id'] == 'moderna' else '1.3em'}; }}
h1, h2, h3, h4, h5, h6 {{ font-family: {typ['display']}; font-weight: 500; line-height: 1.15; text-align: center; text-wrap: balance; hyphens: manual; color: {paper['ink']}; }}
h1 + p, h2 + p, h3 + p, hr + p, .chapter-head + p {{ text-indent: 0; }}
blockquote {{ margin: 1em 1.4em; font-style: italic; color: {paper['soft']}; }}
img, svg, video {{ max-width: 100%; height: auto; }}
figure {{ margin: 1.4em 0; text-align: center; page-break-inside: avoid; }}
figure img {{ max-height: 90vh; }}
figcaption {{ font-size: .86em; color: {paper['soft']}; font-style: italic; text-indent: 0; }}
{separator}
{dropcap}
/* pages of a generated book */
.chapter-head {{ text-align: center; margin: 3em 0 1.6em; }}
.chapter-num {{ display: block; font-size: .8em; letter-spacing: .2em; color: {paper['accent']}; margin-bottom: .4em; }}
.chapter-head h1 {{ font-size: 1.7em; margin: 0; }}
.ornament {{ display: block; color: {paper['accent']}; margin-top: .7em; letter-spacing: .4em; text-align: center; }}
.ornament-rule {{ display: block; width: 4em; height: 1px; margin: .8em auto 0; background: {paper['rule']}; }}
.title-page {{ text-align: center; margin-top: 22%; }}
.title-page h1 {{ font-size: 2.4em; }}
.title-page .subtitle {{ font-style: italic; color: {paper['soft']}; text-indent: 0; text-align: center; }}
.title-page .author {{ margin-top: 3em; letter-spacing: .12em; text-indent: 0; text-align: center; }}
.dedication {{ text-align: right; font-style: italic; margin: 30% 0 0 30%; }}
.dedication p {{ text-indent: 0; text-align: right; }}
.epigraph {{ margin: 25% 10% 0 20%; font-style: italic; color: {paper['soft']}; }}
.epigraph p {{ text-indent: 0; text-align: left; }}
.cover {{ text-align: center; margin: 0; }}
.cover img {{ max-height: 98vh; margin: 0 auto; }}
nav ol {{ list-style: none; padding: 0; margin: 1.5em 0; }}
nav li {{ margin: .5em 0; text-align: left; }}
nav a {{ text-decoration: none; }}
.audio-block {{ margin: 1.4em 0; text-align: center; text-indent: 0; }}
.audio-block audio {{ width: 100%; max-width: 24em; }}
.audio-block p {{ text-indent: 0; text-align: center; font-style: italic; color: {paper['soft']}; margin: .3em 0; }}
.page-break {{ break-before: page; page-break-before: always; height: 0; margin: 0; }}
.scene-break {{ text-indent: 0; text-align: center; margin: 1.2em 0; color: {paper['soft']}; letter-spacing: .3em; }}
hr.scene-rule {{ width: 4em; margin: 1.6em auto; border: 0; border-top: 1px solid {paper['soft']}; }}
.scene-space {{ height: 1.6em; }}
.entry-date {{ text-indent: 0; text-align: center; font-style: italic; color: {paper['soft']}; margin: 0 0 1.4em; }}
p.sheet.in {{ text-indent: 1.5em; }}
.al-left {{ text-align: left; }}
.al-center {{ text-align: center; text-indent: 0; }}
.al-right {{ text-align: right; text-indent: 0; }}
.al-justify {{ text-align: justify; }}
.sp {{ margin-bottom: .9em; }}
.gap {{ margin-top: .9em; }}
h2.sheet-head {{ font-size: 1.35em; margin: 1em 0 .4em; }}
h3.sheet-head {{ font-size: 1.12em; margin: .8em 0 .3em; }}
blockquote {{ margin: .8em 0 .8em 1.4em; font-style: italic; }}
blockquote p, li p, .boxed p {{ text-indent: 0; }}
li p {{ margin: 0; }}
.boxed {{ margin: 1em 0; padding: .6em 1em; border: 1px solid {paper['soft']}; border-radius: .3em; }}
"""
