"""Media markers inside a writing.

A writing is still plain text. An image or an audio is one line of its own:

    [[imagen:<token32>|Pie de foto]]
    [[audio:<token32>|Título]]

The caption/title is optional and never contains `]` or line breaks. Old writings have no marker
and are read exactly as before. The same pattern lives in frontend/src/lib/studioBlocks.js.

Words, characters, excerpts and anything frozen into a publication or a letter count only the
text: `strip_media` removes the marker lines.
"""
import json
import re

NL, CR = chr(10), chr(13)
MARKER_RE = re.compile(r"^[ \t]*\[\[(imagen|audio):([0-9a-f]{32})(?:\|([^\]\r\n]*))?\]\][ \t]*$", re.MULTILINE)
# A page break is a line of its own too: [[salto]]. It is not text: it never counts as a word.
BREAK_RE = re.compile(r"^[ \t]*\[\[salto\]\][ \t]*$")


def _is_marker(line):
    return bool(MARKER_RE.match(line) or BREAK_RE.match(line))


def strip_media(content):
    """The text without its media lines. The empty lines the editor reserves under a marker (room for the
    picture on the page) go with it, leaving one paragraph break so the text around does not run together."""
    text = content or ""
    if "[[" not in text:
        return text
    lines = text.split(NL)
    kept, i = [], 0
    while i < len(lines):
        if not _is_marker(lines[i].rstrip(CR)):
            kept.append(lines[i])
            i += 1
            continue
        i += 1
        skipped = 0
        while i < len(lines) and not lines[i].strip():
            skipped += 1
            i += 1
        if skipped and i < len(lines) and kept and kept[-1].strip():
            kept.append("")
    return NL.join(kept)


def media_tokens(content, kind=None):
    """Tokens referenced by a writing, in order of appearance. `kind` is 'imagen' or 'audio'."""
    return [m.group(2) for m in MARKER_RE.finditer(content or "") if kind in (None, m.group(1))]


def parse_blocks(content):
    """[{type:'text', text}, {type:'image', token, caption}, {type:'audio', token, title}]
    (the shape StudioBookAdapter reads). Text blocks keep their own blank lines.
    A page break is {type:'break', text:''}: the empty text lets a reader that does not know it draw nothing.
    A break at the very start or end of the writing, or twice in a row, means nothing and is left out."""
    blocks, buf = [], []

    def flush():
        text = "\n".join(buf).strip("\n")
        if text.strip():
            blocks.append({"type": "text", "text": text})
        buf.clear()

    for line in (content or "").split("\n"):
        if BREAK_RE.match(line.rstrip("\r")):
            flush()
            if blocks and blocks[-1]["type"] != "break":
                blocks.append({"type": "break", "text": ""})
            continue
        m = MARKER_RE.match(line.rstrip("\r"))
        if not m:
            buf.append(line.rstrip("\r"))
            continue
        flush()
        kind, token, label = m.group(1), m.group(2), (m.group(3) or "").strip()
        if kind == "imagen":
            blocks.append({"type": "image", "token": token, "caption": label})
        else:
            blocks.append({"type": "audio", "token": token, "title": label})
    flush()
    while blocks and blocks[-1]["type"] == "break":
        blocks.pop()
    return blocks


MAX_RICH = 3_000_000


def clean_rich(value):
    """The formatted document of a sheet as it is stored: a JSON text of a {type: 'doc'} object, or None.
    Raises ValueError for anything else (the app draws it with its own editor: unknown nodes are dropped there)."""
    if value in (None, ""):
        return None
    if not isinstance(value, str) or len(value) > MAX_RICH:
        raise ValueError("El formato del escrito no es válido o es demasiado grande.")
    try:
        doc = json.loads(value)
    except (ValueError, RecursionError) as err:
        raise ValueError("El formato del escrito no es válido.") from err
    if not isinstance(doc, dict) or doc.get("type") != "doc" or not isinstance(doc.get("content", []), list):
        raise ValueError("El formato del escrito no es válido.")
    return value


def count_words(content):
    return len(re.findall(r"\S+", strip_media(content)))


def remap_tokens(content, mapping):
    """Replace old media tokens with new ones (backup import). Unknown tokens stay as they are."""
    if not mapping or "[[" not in (content or ""):
        return content

    def swap(m):
        new = mapping.get(m.group(2))
        if not new:
            return m.group(0)
        label = f"|{m.group(3)}" if m.group(3) is not None else ""
        lead = m.group(0)[: m.group(0).index("[[")]
        return f"{lead}[[{m.group(1)}:{new}{label}]]"

    return MARKER_RE.sub(swap, content)
