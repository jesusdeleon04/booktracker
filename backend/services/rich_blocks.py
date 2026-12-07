"""The formatted sheet as the exports read it: one small paragraph per line of the text.

`content` (plain text) is the writing; `content_rich` (the editor's JSON) only gives it shape. Both follow the
rule of frontend/src/lib/richDoc.js — every line is exactly one block — and the text may have changed since the
document was saved (a replacement across the book), so the shape is put back onto the text line by line.

A paragraph:  {"k": "p"|"h2"|"h3", "r": [[text, {b,i,u,s,c,f,z}]], "a": align, "in", "sp", "q", "box": n,
               "li": "ul"|"ol", "n": number, "ln": list id}
Only what is set is present. Colours are #rrggbb, fonts the ids of a book's design, sizes the sheet's pixels.
"""
import json
import re
from difflib import SequenceMatcher

from services.studio_blocks import BREAK_RE, MARKER_RE, parse_blocks

CONTAINERS = ("blockquote", "callout", "bulletList", "orderedList")
FONT_NAMES = (("EB Garamond", "eb"), ("Cormorant", "cormorant"), ("Instrument", "sans"), ("Courier", "courier"))
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
RGB_RE = re.compile(r"^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$")
MAX_DEPTH = 12


def _color(value):
    value = str(value or "").strip()
    if HEX_RE.match(value):
        return value.lower()
    m = RGB_RE.match(value)
    if m and all(int(x) < 256 for x in m.groups()):
        return "#%02x%02x%02x" % tuple(int(x) for x in m.groups())
    return None


def _style(marks):
    out = {}
    for m in marks if isinstance(marks, list) else []:
        if not isinstance(m, dict):
            continue
        kind, attrs = m.get("type"), m.get("attrs") if isinstance(m.get("attrs"), dict) else {}
        flag = {"bold": "b", "italic": "i", "underline": "u", "strike": "s"}.get(kind)
        if flag:
            out[flag] = True
        if kind != "textStyle":
            continue
        color = _color(attrs.get("color"))
        if color:
            out["c"] = color
        family = str(attrs.get("fontFamily") or "")
        font = next((i for name, i in FONT_NAMES if name in family), None)
        if font:
            out["f"] = font
        size = re.match(r"^(\d{1,2})(?:\.\d+)?px$", str(attrs.get("fontSize") or ""))
        if size and 8 <= int(size.group(1)) <= 72:
            out["z"] = int(size.group(1))
    return out


def _runs(node):
    return [[str(c.get("text") or ""), _style(c.get("marks"))] for c in node.get("content") or [] if isinstance(c, dict) and c.get("text")]


def _entries(doc):
    """[(line of text, paragraph or None)] in reading order."""
    out = []
    counter = [0]

    def para(node, shape, prefix=""):
        runs = _runs(node)
        attrs = node.get("attrs") if isinstance(node.get("attrs"), dict) else {}
        p = {"k": "p", "r": runs}
        if node.get("type") == "heading":
            p["k"] = "h3" if attrs.get("level") == 3 else "h2"
        if attrs.get("textAlign") in ("left", "center", "right", "justify"):
            p["a"] = attrs["textAlign"]
        if attrs.get("indent") is True:
            p["in"] = True
        if attrs.get("spaced") is True:
            p["sp"] = True
        p.update(shape)
        out.append((prefix + "".join(r[0] for r in runs), p))

    def walk(nodes, shape, depth):
        if depth > MAX_DEPTH or not isinstance(nodes, list):
            return
        for node in nodes:
            if not isinstance(node, dict):
                continue
            kind = node.get("type")
            attrs = node.get("attrs") if isinstance(node.get("attrs"), dict) else {}
            if kind in CONTAINERS:
                counter[0] += 1
                if kind == "blockquote":
                    walk(node.get("content"), dict(shape, q=True), depth + 1)
                elif kind == "callout":
                    walk(node.get("content"), dict(shape, box=counter[0]), depth + 1)
                else:
                    ordered = kind == "orderedList"
                    start = attrs.get("start") if isinstance(attrs.get("start"), int) else 1
                    lid = counter[0]
                    for number, item in enumerate([i for i in node.get("content") or [] if isinstance(i, dict)], start=start):
                        mark = f"{number}. " if ordered else "• "
                        inner = dict(shape, li="ol" if ordered else "ul", n=number, ln=lid)
                        for k, child in enumerate([c for c in item.get("content") or [] if isinstance(c, dict)]):
                            if child.get("type") in CONTAINERS:
                                walk([child], shape, depth + 1)
                            else:
                                para(child, inner if k == 0 else shape, mark if k == 0 else "")
            elif kind == "pageBreak":
                out.append(("[[salto]]", None))
            elif kind == "media":
                label = str(attrs.get("label") or "")
                out.append((f"[[{attrs.get('kind')}:{attrs.get('token')}{'|' + label if label else ''}]]", None))
                pad = attrs.get("pad") if isinstance(attrs.get("pad"), int) else 0
                out.extend([("", None)] * max(0, min(pad, 20)))
            elif kind == "sceneBreak":
                out.append((str(attrs.get("raw") or "* * *"), None))
            else:
                para(node, shape)

    walk(doc.get("content"), {}, 0)
    return out


def _plain(line):
    return {"k": "p", "r": [[line, {}]] if line else []}


def _retext(p, old, line):
    """The paragraph with new text: what stayed the same at both ends keeps its style."""
    mark = len(old) - sum(len(r[0]) for r in p["r"])
    if mark and not line.startswith(old[:mark]):
        return _plain(line)
    chars = [(ch, r[1]) for r in p["r"] for ch in r[0]]
    new = line[mark:]
    a = 0
    while a < len(chars) and a < len(new) and chars[a][0] == new[a]:
        a += 1
    b = 0
    while b < len(chars) - a and b < len(new) - a and chars[-1 - b][0] == new[-1 - b]:
        b += 1
    if a < len(chars) - b:
        style = chars[a][1]
    else:
        style = chars[a - 1][1] if a else {}
    merged = chars[:a] + [(ch, style) for ch in new[a:len(new) - b]] + chars[len(chars) - b:]
    runs = []
    for ch, st in merged:
        if runs and runs[-1][1] == st:
            runs[-1][0] += ch
        else:
            runs.append([ch, st])
    return dict(p, r=runs)


def line_paragraphs(content, rich):
    """One paragraph per line of `content`, or None when there is no usable format."""
    try:
        doc = json.loads(rich) if rich else None
    except (ValueError, RecursionError):
        doc = None
    if not isinstance(doc, dict) or doc.get("type") != "doc":
        return None
    entries = _entries(doc)
    lines = (content or "").replace("\r\n", "\n").split("\n")
    old = [e[0] for e in entries]
    out = []
    for op, i1, i2, j1, j2 in SequenceMatcher(None, old, lines, autojunk=False).get_opcodes():
        for k, j in enumerate(range(j1, j2)):
            i = i1 + k
            p = entries[i][1] if i < i2 else None
            if op == "equal":
                out.append(p or _plain(lines[j]))
            elif p is not None:
                out.append(_retext(p, old[i], lines[j]))
            else:
                out.append(_plain(lines[j]))
    if all(p["k"] == "p" and len(p) == 2 and not any(style for _t, style in p["r"]) for p in out):
        return None  # nothing is formatted: the exports treat it as the typewriter's text
    return out


def formatted_blocks(content, rich):
    """`parse_blocks(content)`, each text block also carrying `rich` (a paragraph per line of its `text`).
    Without a formatted document it is exactly `parse_blocks`."""
    blocks = parse_blocks(content or "")
    paragraphs = line_paragraphs(content, rich)
    if paragraphs is None:
        return blocks
    lines = [ln.rstrip("\r") for ln in (content or "").split("\n")]
    if len(paragraphs) != len(lines):
        return blocks
    segments, current = [], []
    for line, p in zip(lines, paragraphs):
        if MARKER_RE.match(line) or BREAK_RE.match(line):
            segments.append(current)
            current = []
        else:
            current.append((line, p))
    segments.append(current)
    shaped = []
    for seg in segments:
        while seg and not seg[0][0]:
            seg = seg[1:]
        while seg and not seg[-1][0]:
            seg = seg[:-1]
        if "".join(line for line, _ in seg).strip():
            shaped.append([p for _, p in seg])
    texts = [b for b in blocks if b["type"] == "text"]
    if len(texts) == len(shaped):
        for block, rich_lines in zip(texts, shaped):
            block["rich"] = rich_lines
    return blocks
