// The formatted sheet's document (TipTap JSON) and the plain text it stands for.
//
// The plain text (`content`) is still the writing: words, search, review, letters, exports and backups read
// it. The document (`contentRich`) only gives it shape. One rule makes them agree: **every line of the text
// is exactly one block of the document** (a paragraph, a heading, a list item, a scene break, a picture…).
// So an old writing opens unchanged, and a change made to the text somewhere else (a replacement across the
// book, a restored version) is put back into the document line by line, keeping the shape of what did not change.
import { lcs } from './diff'
import { BREAK_LINE, BREAK_RE, MARKER_RE, buildMarker } from './studioBlocks'

export const SCENE_RE = /^\s*(\*\s*\*\s*\*|⁂|\*|-{3,}|~)\s*$/
const CONTAINERS = ['blockquote', 'callout', 'bulletList', 'orderedList']

const paragraph = (text) => (text ? { type: 'paragraph', content: [{ type: 'text', text }] } : { type: 'paragraph' })
const textOf = (node) => (node.content || []).map((n) => n.text || '').join('')

/** One line of plain text → its block. */
function blockOf(line) {
  if (BREAK_RE.test(line)) return { type: 'pageBreak' }
  const m = MARKER_RE.exec(line)
  if (m) return { type: 'media', attrs: { kind: m[1], token: m[2], label: (m[3] || '').trim(), pad: 0 } }
  if (SCENE_RE.test(line)) return { type: 'sceneBreak', attrs: { raw: line } }
  return paragraph(line)
}

/** Plain text → document. The empty lines the typewriter reserves under a picture belong to the picture. */
export function fromPlain(text = '') {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n')
  const content = []
  for (let i = 0; i < lines.length; i++) {
    const b = blockOf(lines[i])
    // the last empty element is where the caret rests, never reserved room
    if (b.type === 'media') while (i + 1 < lines.length - 1 && lines[i + 1] === '') (b.attrs.pad++, i++)
    content.push(b)
  }
  return { type: 'doc', content }
}

/**
 * The document as lines: [{ text, node, wraps }]. `wraps` are the containers around the block (outermost
 * first), each with a number so two lists in a row stay two lists.
 */
export function entries(doc) {
  const out = []
  let n = 0
  const walk = (nodes, wraps) => {
    let number = 0
    for (const node of nodes || []) {
      if (CONTAINERS.includes(node.type)) {
        walk(node.content, [...wraps, { type: node.type, attrs: node.attrs, id: ++n }])
        continue
      }
      if (node.type === 'listItem') {
        const list = wraps[wraps.length - 1]
        number += 1
        const mark = list?.type === 'orderedList' ? `${number + (list.attrs?.start || 1) - 1}. ` : '• '
        const item = { type: 'listItem', id: ++n }
        ;(node.content || []).forEach((child, k) => {
          if (CONTAINERS.includes(child.type)) walk([child], [...wraps, item])
          else out.push({ text: (k ? '' : mark) + textOf(child), prefix: k ? '' : mark, node: child, wraps: [...wraps, item] })
        })
        continue
      }
      if (node.type === 'pageBreak') out.push({ text: BREAK_LINE, node, wraps })
      else if (node.type === 'media') {
        const { kind, token, label, pad = 0 } = node.attrs
        out.push({ text: buildMarker(kind, token, label), node, wraps })
        for (let k = 0; k < pad; k++) out.push({ text: '', pad: true, owner: node, wraps })
      } else if (node.type === 'sceneBreak') out.push({ text: node.attrs?.raw || '* * *', node, wraps })
      else out.push({ text: textOf(node), prefix: '', node, wraps })
    }
  }
  walk(doc?.content, [])
  return out
}

export const plainOf = (doc) => entries(doc).map((e) => e.text).join('\n')

/** A paragraph or heading with new text: what stayed the same at both ends keeps its marks. */
function retext(node, text) {
  const chars = []
  for (const part of node.content || []) for (const ch of part.text || '') chars.push({ ch, marks: part.marks })
  const next = Array.from(text)
  let a = 0
  while (a < chars.length && a < next.length && chars[a].ch === next[a]) a++
  let b = 0
  while (b < chars.length - a && b < next.length - a && chars[chars.length - 1 - b].ch === next[next.length - 1 - b]) b++
  const marks = (chars[a] && a < chars.length - b ? chars[a] : chars[a - 1])?.marks
  const all = [...chars.slice(0, a), ...next.slice(a, next.length - b).map((ch) => ({ ch, marks })), ...chars.slice(chars.length - b)]
  const content = []
  for (const { ch, marks: m } of all) {
    const last = content[content.length - 1]
    if (last && JSON.stringify(last.marks) === JSON.stringify(m)) last.text += ch
    else content.push(m ? { type: 'text', text: ch, marks: m } : { type: 'text', text: ch })
  }
  const out = { ...node }
  if (content.length) out.content = content
  else delete out.content
  return out
}

/** Lines back into a document: neighbours that shared a container share it again. */
function build(list) {
  const root = []
  const open = [] // [{ id, node }]
  for (const e of list) {
    let k = 0
    while (k < open.length && k < e.wraps.length && open[k].id === e.wraps[k].id) k++
    open.length = k
    for (; k < e.wraps.length; k++) {
      const w = e.wraps[k]
      const node = { type: w.type, ...(w.attrs ? { attrs: w.attrs } : {}), content: [] }
      ;(k ? open[k - 1].node.content : root).push(node)
      open.push({ id: w.id, node })
    }
    ;(open.length ? open[open.length - 1].node.content : root).push(e.node)
  }
  return { type: 'doc', content: root.length ? root : [{ type: 'paragraph' }] }
}

/** The document with its text made equal to `text`, keeping the shape of the lines that did not change. */
export function reconcile(doc, text) {
  const target = String(text).replace(/\r\n?/g, '\n')
  const old = entries(doc)
  if (old.map((e) => e.text).join('\n') === target) return doc
  const ops = lcs(old.map((e) => e.text), target.split('\n'))
  const out = []
  let at = 0 // position in `old`
  const keep = (e) => {
    if (!e.pad) out.push({ ...e, node: e.node.type === 'media' ? { ...e.node, attrs: { ...e.node.attrs, pad: 0 } } : e.node })
    else addLine('')
  }
  // an empty line right under a picture is part of its room
  function addLine(line, wraps = []) {
    const prev = out[out.length - 1]
    if (line === '' && !wraps.length && prev?.node.type === 'media') prev.node = { ...prev.node, attrs: { ...prev.node.attrs, pad: prev.node.attrs.pad + 1 } }
    else out.push({ node: blockOf(line), wraps })
  }
  for (let i = 0; i < ops.length; ) {
    if (ops[i].type === 'same') {
      keep(old[at++])
      i++
      continue
    }
    const dels = []
    const inss = []
    while (i < ops.length && ops[i].type !== 'same') {
      if (ops[i].type === 'del') dels.push(old[at++])
      else inss.push(ops[i].value)
      i++
    }
    inss.forEach((line, k) => {
      const was = dels[k]
      const next = blockOf(line)
      const editable = was && !was.pad && (was.node.type === 'paragraph' || was.node.type === 'heading') && next.type === 'paragraph'
      if (editable && line.startsWith(was.prefix || '')) out.push({ ...was, node: retext(was.node, line.slice((was.prefix || '').length)) })
      else addLine(line)
    })
  }
  return build(out)
}

/** The stored string → document that says exactly `content`. A missing or broken document starts from the text. */
export function openRich(rich, content = '') {
  let doc = null
  try {
    doc = rich ? JSON.parse(rich) : null
  } catch {
    doc = null
  }
  if (!doc || doc.type !== 'doc') return fromPlain(content)
  return reconcile(doc, content)
}

/** Whether the document has any shape that turning it back into plain text would lose. */
export function hasFormat(rich) {
  return /"marks":\[|"type":"(heading|blockquote|callout|bulletList|orderedList)"|"textAlign":"(center|right|justify)"|"indent":true|"spaced":true/.test(rich || '')
}
