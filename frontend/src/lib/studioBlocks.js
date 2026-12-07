// Media markers inside a writing (the same rules as backend/services/studio_blocks.py).
//
// A writing is still plain text. A picture or an audio is one line of its own:
//     [[imagen:<token32>|Pie de foto]]
//     [[audio:<token32>|Título]]
// The editor reserves a few empty lines under it so the medium sits on the page like something pasted in.

const NL = String.fromCharCode(10)

export const MARKER_RE = /^[ \t]*\[\[(imagen|audio):([0-9a-f]{32})(?:\|([^\]\r\n]*))?\]\][ \t]*$/

/** A page break: a line of its own, `[[salto]]`. It is not text and never counts as a word. */
export const BREAK_LINE = '[[salto]]'
export const BREAK_RE = /^[ \t]*\[\[salto\]\][ \t]*$/
const isMarker = (line) => MARKER_RE.test(line) || BREAK_RE.test(line)

/** Empty lines the editor leaves under a new marker: room for the picture or the tape. */
export const RESERVED_LINES = { imagen: 5, audio: 2 }

/** A caption or title that cannot break its own marker. */
export const cleanLabel = (s = '') => String(s).replace(/[\]\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)

export function buildMarker(kind, token, label = '') {
  const l = cleanLabel(label)
  return `[[${kind}:${token}${l ? `|${l}` : ''}]]`
}

/** The text of a writing without its media lines (and the room reserved under them). */
export function plainText(content = '') {
  if (!content.includes('[[')) return content
  const lines = content.split('\n')
  const kept = []
  for (let i = 0; i < lines.length; ) {
    if (!isMarker(lines[i].replace(/\r$/, ''))) {
      kept.push(lines[i++])
      continue
    }
    i++
    let skipped = 0
    while (i < lines.length && !lines[i].trim()) {
      skipped++
      i++
    }
    if (skipped && i < lines.length && kept.length && kept[kept.length - 1].trim()) kept.push('')
  }
  return kept.join('\n')
}

/**
 * [{type:'text', text} | {type:'image', token, caption} | {type:'audio', token, title} | {type:'break', text:''}]
 * — what StudioBookAdapter reads. A break at the very start or end, or twice in a row, means nothing.
 */
export function parseBlocks(content = '') {
  const blocks = []
  let buf = []
  const flush = () => {
    const text = buf.join('\n').replace(/^\n+|\n+$/g, '')
    if (text.trim()) blocks.push({ type: 'text', text })
    buf = []
  }
  for (const raw of content.split('\n')) {
    const line = raw.replace(/\r$/, '')
    if (BREAK_RE.test(line)) {
      flush()
      if (blocks.length && blocks[blocks.length - 1].type !== 'break') blocks.push({ type: 'break', text: '' })
      continue
    }
    const m = MARKER_RE.exec(line)
    if (!m) {
      buf.push(line)
      continue
    }
    flush()
    const label = (m[3] || '').trim()
    blocks.push(m[1] === 'imagen' ? { type: 'image', token: m[2], caption: label } : { type: 'audio', token: m[2], title: label })
  }
  flush()
  while (blocks.length && blocks[blocks.length - 1].type === 'break') blocks.pop()
  return blocks
}

/** Puts a page break on a line of its own at `caret`. Returns the new text and where the caret goes. */
export function insertBreakAtCaret(content, caret) {
  const at = Math.max(0, Math.min(caret ?? content.length, content.length))
  const before = content.slice(0, at)
  const after = content.slice(at)
  const lead = before.length && !before.endsWith(NL) ? NL : ''
  const insert = `${lead}${BREAK_LINE}${NL}`
  return { content: before + insert + after, caret: before.length + insert.length }
}

/** Where the page breaks are: [{ start, end }] of each `[[salto]]` line (without its line break). */
export function findBreaks(content = '') {
  if (!content.includes(BREAK_LINE)) return []
  const out = []
  let at = 0
  for (const l of content.split(NL)) {
    if (BREAK_RE.test(l.replace(/\r$/, ''))) out.push({ start: at, end: at + l.length })
    at += l.length + 1
  }
  return out
}

/**
 * Every medium in the text, with where it sits:
 *   start      offset of the marker line
 *   markerEnd  offset just after the marker's last character (before its line break)
 *   lastLine   offset of the last reserved empty line (== start when there is none)
 *   end        offset just after the block's last line break (where the next line begins)
 *   reserved   how many empty lines follow the marker
 */
export function findBlocks(content = '') {
  if (!content.includes('[[')) return []
  const out = []
  const lines = content.split('\n')
  const starts = []
  let at = 0
  for (const l of lines) {
    starts.push(at)
    at += l.length + 1
  }
  for (let i = 0; i < lines.length; i++) {
    const m = MARKER_RE.exec(lines[i].replace(/\r$/, ''))
    if (!m) continue
    let reserved = 0
    // the empty element after the very last line break is the caret's resting place, not a reserved line
    while (i + 1 + reserved < lines.length - 1 && lines[i + 1 + reserved] === '') reserved++
    const lastIdx = i + reserved
    out.push({
      kind: m[1],
      token: m[2],
      label: (m[3] || '').trim(),
      start: starts[i],
      markerEnd: starts[i] + lines[i].length,
      lastLine: starts[lastIdx],
      end: Math.min(content.length, starts[lastIdx] + lines[lastIdx].length + 1),
      reserved,
    })
    i += reserved
  }
  return out
}

/**
 * Puts a marker on a line of its own at `caret` and leaves room under it.
 * Returns the new text and where the caret goes (the first line after the reserved room).
 */
export function insertMarkerAtCaret(content, caret, marker, kind = 'imagen') {
  const at = Math.max(0, Math.min(caret ?? content.length, content.length))
  const before = content.slice(0, at)
  const after = content.slice(at)
  const lead = before.length && !before.endsWith(NL) ? NL : ''
  // marker line, then its reserved empty lines; whatever came after the caret starts on a fresh line
  const insert = `${lead}${marker}${NL.repeat((RESERVED_LINES[kind] ?? 2) + 1)}`
  return { content: before + insert + after, caret: before.length + insert.length }
}

/** Replace a block's marker line (new caption/title) without touching the text around it. */
export function relabelBlock(content, block, label) {
  return content.slice(0, block.start) + buildMarker(block.kind, block.token, label) + content.slice(block.markerEnd)
}

/** Remove a block: its marker and the room reserved under it. */
export function removeBlock(content, block) {
  const before = content.slice(0, block.start)
  const after = content.slice(block.end)
  return before + after
}

/** The .txt export: media lines become a readable note. */
export function textForFile(content = '') {
  if (!content.includes('[[')) return content
  const out = []
  const lines = content.split('\n')
  for (let i = 0; i < lines.length; ) {
    if (BREAK_RE.test(lines[i].replace(/\r$/, ''))) {
      out.push('')
      i++
      continue
    }
    const m = MARKER_RE.exec(lines[i].replace(/\r$/, ''))
    if (!m) {
      out.push(lines[i++])
      continue
    }
    const label = (m[3] || '').trim()
    out.push(`[${m[1] === 'imagen' ? 'Imagen' : 'Audio'}${label ? `: ${label}` : ''}]`)
    i++
    let skipped = 0
    while (i < lines.length && !lines[i].trim()) {
      skipped++
      i++
    }
    if (skipped && i < lines.length) out.push('')
  }
  return out.join('\n')
}

/**
 * Where the caret may not rest: on a marker line (typing there would break it).
 * Returns the offset to move to, or null when the caret is fine.
 */
export function caretEscape(content, pos, previous, blocks = findBlocks(content)) {
  for (const b of blocks) {
    if (pos < b.start || pos > b.markerEnd) continue
    if (previous != null && pos < previous && b.start > 0) return b.start - 1 // moving up: end of the line above
    return Math.min(content.length, b.markerEnd + 1) // moving down: the first line under the marker
  }
  return null
}

/** Backspace at the very start of the line under a marker would glue the next text onto it. */
export function backspaceWouldBreak(content, pos, blocks = findBlocks(content)) {
  return blocks.some((b) => b.reserved === 0 && pos === b.markerEnd + 1)
}
