// The structure of a Studio book as the workshop edits it: a tree of at most three levels
// (part → chapter → scene). Pure functions, no React: every way of moving (buttons, keys, pointer)
// ends in `moveTo`, and the same rules the server checks are checked here first.
//
//   node: { key, id?, kind: 'writing' | 'section' | 'matter', included, title, children: [],
//           writingId?, words?, guest?, status?, excerpt?, matterKind?, zone?, body?, extra? }
//
// `key` lives only in the browser: `i<id>` for a saved item, `t…` for one not saved yet.
// The server keeps every item's id when it comes back with one (the Atlas anchors to those ids).

export const MAX_DEPTH = 3

let counter = 0
const tempKey = () => `t${Date.now().toString(36)}${(counter++).toString(36)}`

/** Gives every node a key (kept when it already has one). */
export const KINDS = ['writing', 'section', 'matter']

/** Gives every node a key (kept when it already has one). Kinds this code does not know are left out of
 *  the editor; the server keeps their rows as they are. */
export function withKeys(tree) {
  return (tree || []).filter((n) => KINDS.includes(n.kind)).map((n) => ({
    ...n,
    key: n.key || (n.id != null ? `i${n.id}` : tempKey()),
    children: withKeys(n.children || []),
  }))
}

/** A book still on its flat list: the same order, as a tree of chapters. */
export function fromChapters(chapters) {
  return withKeys(
    (chapters || []).map((c) => ({
      kind: 'writing', writingId: c.writingId, included: c.included !== false, title: c.title || '',
      words: c.words || 0, chars: c.chars || 0, guest: !!c.guest, status: c.status || 'draft', excerpt: c.excerpt || '', tags: c.tags || [], children: [],
    })),
  )
}

/** What the server reads: no keys, no derived fields (words, status, excerpt are read from the writing). */
export function toServer(tree) {
  return (tree || []).map((n) => {
    const out = { kind: n.kind, included: n.included !== false, title: n.kind === 'writing' ? '' : n.title || '', children: toServer(n.children) }
    if (n.id != null) out.id = n.id
    if (n.kind === 'writing') out.writingId = n.writingId
    if (n.kind === 'matter') Object.assign(out, { matterKind: n.matterKind, zone: n.zone, body: n.body || '' })
    if (n.extra && typeof n.extra === 'object' && Object.keys(n.extra).length) out.extra = n.extra
    return out
  })
}

/** A stable text of the structure, to compare two versions of it. */
export const signature = (tree) => JSON.stringify(toServer(tree))

// ── looking things up ────────────────────────────────────────────────────

export function find(tree, key, parent = null, depth = 1) {
  for (let i = 0; i < (tree || []).length; i++) {
    const n = tree[i]
    if (n.key === key) return { node: n, parent, siblings: tree, index: i, depth }
    const hit = find(n.children, key, n, depth + 1)
    if (hit) return hit
  }
  return null
}

/** Rows in reading order. Children of a collapsed section are left out. */
export function flatten(tree, collapsed = new Set(), depth = 1, parent = null, out = [], hiddenAbove = false) {
  ;(tree || []).forEach((node, index) => {
    const hidden = hiddenAbove || node.included === false // a section left out takes its subtree with it
    out.push({ key: node.key, node, depth, parentKey: parent?.key ?? null, parentTitle: parent?.title ?? '', index, count: tree.length, hidden })
    if (node.kind === 'section' && !collapsed.has(node.key)) flatten(node.children, collapsed, depth + 1, node, out, hidden)
  })
  return out
}

/** Where a node is, for announcing a move: «posición 3 de 8, dentro de «Parte I»». */
export function where(tree, key) {
  const at = find(tree, key)
  if (!at) return null
  return { position: at.index + 1, count: at.siblings.length, parentTitle: at.parent ? at.parent.title || '' : null, depth: at.depth }
}

export function writingIds(tree, out = new Set()) {
  for (const n of tree || []) {
    if (n.kind === 'writing') out.add(n.writingId)
    writingIds(n.children, out)
  }
  return out
}

const contains = (node, key) => (node.children || []).some((c) => c.key === key || contains(c, key))

/** How many levels a node needs. A section always needs room for one more level (the server refuses a
 *  section on the last level, even an empty one). */
export function height(node) {
  if (node.kind !== 'section') return 1
  return 1 + Math.max(1, ...(node.children || []).map(height))
}

/** The derived name of a level. Never stored: it follows from where the node is. */
export function levelName(node, depth) {
  if (node.kind === 'matter') return 'matter'
  if (node.kind === 'section') return depth === 1 ? 'part' : 'chapter'
  return depth >= 3 ? 'scene' : 'chapter'
}

/** Can `key` go inside `parentKey` (null = first level)? */
export function canNest(tree, key, parentKey) {
  const self = find(tree, key)
  if (!self) return false
  if (parentKey == null) return true
  if (parentKey === key) return false
  const target = find(tree, parentKey)
  if (!target || target.node.kind !== 'section') return false // writings and editorial pieces hold nothing
  if (self.node.kind === 'matter') return false // editorial pieces live on the first level
  if (contains(self.node, parentKey)) return false // not inside itself
  return target.depth + height(self.node) <= MAX_DEPTH
}

// ── changing it (every function returns a new tree, or the same one when the move is not allowed) ─

function detach(tree, key) {
  let taken = null
  const walk = (list) =>
    list.flatMap((n) => {
      if (n.key === key) {
        taken = n
        return []
      }
      return n.children?.length ? [{ ...n, children: walk(n.children) }] : [n]
    })
  const rest = walk(tree)
  return [rest, taken]
}

function insert(tree, node, parentKey, index) {
  if (parentKey == null) {
    const list = [...tree]
    list.splice(Math.max(0, Math.min(index, list.length)), 0, node)
    return list
  }
  return tree.map((n) => {
    if (n.key === parentKey) {
      const kids = [...(n.children || [])]
      kids.splice(Math.max(0, Math.min(index, kids.length)), 0, node)
      return { ...n, children: kids }
    }
    return n.children?.length ? { ...n, children: insert(n.children, node, parentKey, index) } : n
  })
}

/** Moves `key` to position `index` inside `parentKey` (index counted after taking it out). */
export function moveTo(tree, key, parentKey, index) {
  if (!canNest(tree, key, parentKey)) return tree
  const [rest, node] = detach(tree, key)
  if (!node) return tree
  if (parentKey != null && !find(rest, parentKey)) return tree
  return insert(rest, node, parentKey, index)
}

/** One step up or down in reading order, the way an outline does it: into the section next to it when
 *  it fits, out of its section at either end. */
export function moveStep(tree, key, dir) {
  const at = find(tree, key)
  if (!at) return tree
  const parentKey = at.parent?.key ?? null
  const j = at.index + dir
  if (j >= 0 && j < at.siblings.length) {
    const near = at.siblings[j]
    // a writing steps into the section next to it; a section passes over its neighbours (a part stays a part)
    if (near.kind === 'section' && at.node.kind === 'writing' && canNest(tree, key, near.key)) return moveTo(tree, key, near.key, dir < 0 ? near.children.length : 0)
    return moveTo(tree, key, parentKey, j)
  }
  if (!at.parent) return tree
  const up = find(tree, at.parent.key)
  const grand = up.parent?.key ?? null
  // out of the section: just before it (going up) or just after it (going down)
  return moveTo(tree, key, grand, dir < 0 ? up.index : up.index + 1)
}

/** Into the section just above it, as its last child. */
export function indent(tree, key) {
  const at = find(tree, key)
  if (!at || at.index === 0) return tree
  const prev = at.siblings[at.index - 1]
  if (prev.kind !== 'section') return tree
  return moveTo(tree, key, prev.key, prev.children.length)
}

/** Out of its section, just after it. */
export function outdent(tree, key) {
  const at = find(tree, key)
  if (!at?.parent) return tree
  const up = find(tree, at.parent.key)
  return moveTo(tree, key, up.parent?.key ?? null, up.index + 1)
}

export function update(tree, key, patch) {
  return tree.map((n) => {
    if (n.key === key) return { ...n, ...(typeof patch === 'function' ? patch(n) : patch) }
    return n.children?.length ? { ...n, children: update(n.children, key, patch) } : n
  })
}

/** Takes a node out of the structure. A writing is not deleted (an own one goes to «Sin colocar»);
 *  a section leaves its contents where it was, so nothing disappears with it. */
export function remove(tree, key) {
  const at = find(tree, key)
  if (!at) return tree
  const kids = at.node.kind === 'section' ? at.node.children : []
  const [rest] = detach(tree, key)
  let out = rest
  kids.forEach((k, i) => {
    out = insert(out, k, at.parent?.key ?? null, at.index + i)
  })
  return out
}

/** Where new chapters and parts go on the first level: before the pieces that close the book. */
const endOfBody = (tree) => {
  let i = tree.length
  while (i > 0 && tree[i - 1].kind === 'matter' && tree[i - 1].zone === 'back') i--
  return i
}

export const MATTER = {
  credits: 'front', dedication: 'front', epigraph: 'front', preface: 'front',
  acknowledgements: 'back', afterword: 'back', about: 'back', other: 'back', custom: 'back',
}

/** An editorial piece (credits, acknowledgements…): front ones after the other front ones, back ones last. */
export function addPiece(tree, matterKind) {
  const zone = MATTER[matterKind] || 'back'
  const node = { key: tempKey(), kind: 'matter', matterKind, zone, included: true, title: '', body: '', children: [] }
  let at = tree.length
  if (zone === 'front') {
    at = 0
    while (at < tree.length && tree[at].kind === 'matter' && tree[at].zone !== 'back') at++
  }
  return [insert(tree, node, null, at), node.key]
}

export function addSection(tree, title, parentKey = null) {
  const node = { key: tempKey(), kind: 'section', included: true, title: title || '', children: [] }
  if (parentKey != null) {
    const t = find(tree, parentKey)
    if (!t || t.node.kind !== 'section' || t.depth + 1 >= MAX_DEPTH) return [tree, null]
    return [insert(tree, node, parentKey, t.node.children.length), node.key]
  }
  return [insert(tree, node, null, endOfBody(tree)), node.key]
}

/** Puts a writing of the book back into the structure (at the end, or inside a section). */
export function place(tree, writing, parentKey = null) {
  if (writingIds(tree).has(writing.writingId)) return tree
  const node = {
    key: tempKey(), kind: 'writing', writingId: writing.writingId, included: true, title: writing.title || '',
    words: writing.words || 0, guest: !!writing.guest, status: writing.status || 'draft', excerpt: writing.excerpt || '', children: [],
    ...(writing.guest ? { home: writing.home || '' } : {}),
  }
  if (parentKey != null && find(tree, parentKey)?.node.kind === 'section') {
    const t = find(tree, parentKey)
    return insert(tree, node, parentKey, t.node.children.length)
  }
  return insert(tree, node, null, endOfBody(tree))
}

/** The book's own writings that have no place in the structure. */
export function unplaced(chapters, tree) {
  const placed = writingIds(tree)
  return (chapters || []).filter((c) => !c.guest && !placed.has(c.writingId))
}

/** Is a node read? A section left out takes its whole subtree with it. */
export function isHidden(tree, key) {
  const walk = (list, hidden) => {
    for (const n of list || []) {
      const h = hidden || n.included === false
      if (n.key === key) return h
      const r = walk(n.children, h)
      if (r != null) return r
    }
    return null
  }
  return walk(tree, false) === true
}

// ── after a save ─────────────────────────────────────────────────────────

/** The server answered `sent` with `saved` (same shape, now with ids). While the request was out the
 *  person may have kept editing `local`: give its new nodes their ids without touching anything else. */
export function adoptIds(local, sent, saved) {
  const ids = new Map()
  const walk = (a, b) => {
    // the server drops repeated writings: pair the lists by writing or by position among the rest
    const bs = [...(b || [])]
    for (const n of a || []) {
      const k = n.kind === 'writing' ? bs.findIndex((m) => m.kind === 'writing' && m.writingId === n.writingId) : bs.findIndex((m) => m.kind === n.kind)
      if (k < 0) continue
      const [m] = bs.splice(k, 1)
      if (m.id != null) ids.set(n.key, m.id)
      walk(n.children, m.children)
    }
  }
  walk(sent, saved)
  const fill = (list) =>
    list.map((n) => {
      const id = n.id ?? ids.get(n.key)
      return { ...n, ...(id != null ? { id } : {}), children: fill(n.children || []) }
    })
  return fill(local)
}

/** Keeps the server's fresh facts about writings (titles, words, status, excerpts) in a local tree. */
export function refreshFacts(tree, facts) {
  return tree.map((n) => {
    const f = n.kind === 'writing' ? facts.get(n.writingId) : null
    const next = f ? { ...n, tags: f.tags || [], title: f.title, words: f.words, status: f.status, excerpt: f.excerpt ?? n.excerpt, guest: f.guest, ...(f.home != null ? { home: f.home } : {}) } : n
    return { ...next, children: refreshFacts(n.children || [], facts) }
  })
}

export function factsOf(tree, map = new Map()) {
  for (const n of tree || []) {
    if (n.kind === 'writing') map.set(n.writingId, { tags: n.tags, title: n.title, words: n.words, status: n.status, excerpt: n.excerpt, guest: n.guest, home: n.home })
    factsOf(n.children, map)
  }
  return map
}

/**
 * Three versions of the structure: the one both sides started from, mine and the one now on the server.
 * Returns the merged tree when the changes touch different parts of the book, or null when the person
 * has to decide. Safe cases only: the first-level order changed on one side at most, and each first-level
 * node changed on one side at most. Nothing may end up twice.
 */
export function merge(base, mine, theirs) {
  const sig = (n) => (n ? JSON.stringify(toServer([n])) : null)
  const idOf = (n) => (n.id != null ? `i${n.id}` : n.key)
  const byId = (list) => new Map((list || []).map((n) => [idOf(n), n]))
  const order = (list) => (list || []).map(idOf).join(',')
  if (signature(mine) === signature(base)) return theirs
  if (signature(theirs) === signature(base) || signature(theirs) === signature(mine)) return mine
  let top
  if (order(theirs) === order(base)) top = mine
  else if (order(mine) === order(base)) top = theirs
  else return null
  const b = byId(base)
  const m = byId(mine)
  const t = byId(theirs)
  const out = []
  for (const n of top) {
    const id = idOf(n)
    const bn = b.get(id)
    const mn = m.get(id)
    const tn = t.get(id)
    if (!bn) {
      out.push(n) // new on the side whose order wins
      continue
    }
    if (!mn || !tn) continue // taken out on one side (the order of the other side did not change)
    if (sig(mn) === sig(bn)) out.push(tn)
    else if (sig(tn) === sig(bn) || sig(tn) === sig(mn)) out.push(mn)
    else return null
  }
  // nothing twice: a writing moved on one side and kept on the other would be read twice
  const seen = new Set()
  const ids = new Set()
  let twice = false
  const walk = (list) =>
    list.forEach((n) => {
      if (n.kind === 'writing') {
        if (seen.has(n.writingId)) twice = true
        seen.add(n.writingId)
      }
      if (n.id != null) {
        if (ids.has(n.id)) twice = true
        ids.add(n.id)
      }
      walk(n.children || [])
    })
  walk(out)
  return twice ? null : withKeys(out)
}

// ── where a drop lands ───────────────────────────────────────────────────

/** The sections that hold a node, outermost first. */
export function ancestors(tree, key) {
  const out = []
  let at = find(tree, key)
  while (at?.parent) {
    out.unshift(at.parent.key)
    at = find(tree, at.parent.key)
  }
  return out
}

/**
 * Dropping `key` before, after or inside the row `rowKey` → { parentKey, index, ok } for `moveTo`
 * (the index already counts the dragged node out). An open section's «after» is its first child.
 */
export function dropPlace(tree, key, rowKey, zone, collapsed = new Set()) {
  const row = find(tree, rowKey)
  if (!row || rowKey === key) return { ok: false }
  let parentKey
  let index
  const open = row.node.kind === 'section' && !collapsed.has(rowKey) && row.node.children.length > 0
  if (zone === 'inside' || (zone === 'after' && open)) {
    parentKey = rowKey
    index = zone === 'inside' && collapsed.has(rowKey) ? row.node.children.length : 0
  } else {
    parentKey = row.parent?.key ?? null
    index = zone === 'before' ? row.index : row.index + 1
  }
  const self = find(tree, key)
  if (!self) return { ok: false }
  if ((self.parent?.key ?? null) === parentKey && self.index < index) index -= 1
  return { parentKey, index, ok: canNest(tree, key, parentKey) }
}
