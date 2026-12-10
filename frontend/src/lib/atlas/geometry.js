// Geometry of the Atlas drawings (Fase 8). Pure and deterministic: the same book draws the same way.

/** Seeded random numbers (LCG): layouts never change between two visits. */
export function seeded(seed = 1) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/**
 * A small force layout (Fruchterman–Reingold with a gentle pull to the centre), no dependency.
 * nodes: [{ id, weight }], edges: [{ source, target }] -> { [id]: { x, y } } inside width × height.
 */
export function forceLayout(nodes, edges, { width = 800, height = 560, iterations = 220, seed = 7 } = {}) {
  const rnd = seeded(seed)
  const n = nodes.length
  const pos = {}
  nodes.forEach((v, i) => {
    const a = (i / Math.max(1, n)) * 2 * Math.PI
    const r = Math.min(width, height) * (0.25 + 0.2 * rnd())
    pos[v.id] = { x: width / 2 + r * Math.cos(a), y: height / 2 + r * Math.sin(a) }
  })
  if (n < 2) return pos
  const k = Math.sqrt((width * height) / n) * 0.45
  let t = width / 8
  const ids = nodes.map((v) => v.id)
  const links = edges.filter((e) => pos[e.source] && pos[e.target] && e.source !== e.target)
  for (let it = 0; it < iterations; it++) {
    const disp = Object.fromEntries(ids.map((id) => [id, { x: 0, y: 0 }]))
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = pos[ids[i]]
        const b = pos[ids[j]]
        let dx = a.x - b.x
        let dy = a.y - b.y
        let d = Math.hypot(dx, dy)
        if (d < 0.01) {
          dx = rnd() - 0.5
          dy = rnd() - 0.5
          d = 0.01
        }
        const f = (k * k) / d
        disp[ids[i]].x += (dx / d) * f
        disp[ids[i]].y += (dy / d) * f
        disp[ids[j]].x -= (dx / d) * f
        disp[ids[j]].y -= (dy / d) * f
      }
    }
    for (const e of links) {
      const a = pos[e.source]
      const b = pos[e.target]
      const dx = a.x - b.x
      const dy = a.y - b.y
      const d = Math.max(0.01, Math.hypot(dx, dy))
      const f = (d * d) / k
      disp[e.source].x -= (dx / d) * f
      disp[e.source].y -= (dy / d) * f
      disp[e.target].x += (dx / d) * f
      disp[e.target].y += (dy / d) * f
    }
    for (const id of ids) {
      const p = pos[id]
      const dv = disp[id]
      dv.x += (width / 2 - p.x) * 0.012 * k // gravity: the constellation keeps together (isolated stars too)
      dv.y += (height / 2 - p.y) * 0.012 * k
      const d = Math.max(0.01, Math.hypot(dv.x, dv.y))
      p.x = Math.min(width - 30, Math.max(30, p.x + (dv.x / d) * Math.min(d, t)))
      p.y = Math.min(height - 30, Math.max(30, p.y + (dv.y / d) * Math.min(d, t)))
    }
    t *= 0.97
  }
  return pos
}

/** Node radius from centrality (betweenness 0..1) and degree. */
export function nodeRadius(node) {
  return 6 + 18 * Math.sqrt(Math.max(0, node.betweenness || 0)) + Math.min(6, (node.degree || 0) * 0.6)
}

/** An arc over a baseline from x1 to x2: height grows with the structural distance. */
export function arcPath(x1, x2, baseline, height) {
  const mx = (x1 + x2) / 2
  return `M${x1.toFixed(1)},${baseline.toFixed(1)} Q${mx.toFixed(1)},${(baseline - 2 * height).toFixed(1)} ${x2.toFixed(1)},${baseline.toFixed(1)}`
}

/**
 * Layout of the Resonances: one bar per chapter (height = words) along the baseline, arcs above it.
 * -> { bars: [{ x, w, h }], arcs: [{ ...arc, x1, x2, h, path }], baseline }
 */
export function resonanceLayout(chapters, arcs, { width = 960, height = 420, barMax = 90 } = {}) {
  const n = Math.max(1, chapters.length)
  const gap = width / n
  const maxWords = Math.max(1, ...chapters.map((c) => c.words || 0))
  const baseline = height - barMax - 12
  const bars = chapters.map((c, i) => {
    const h = Math.max(2, ((c.words || 0) / maxWords) * barMax)
    return { x: i * gap + gap * 0.18, w: Math.max(1, gap * 0.64), h, y: baseline + 4 }
  })
  const maxSpan = Math.max(1, ...arcs.map((a) => a.chapters || 1))
  const room = baseline - 16
  const out = new Array(arcs.length)
  for (let i = 0; i < arcs.length; i++) {
    const a = arcs[i]
    const x1 = a.from * gap + gap / 2
    const x2 = a.to * gap + gap / 2
    const h = (room / 2) * Math.sqrt((a.chapters || 1) / maxSpan)
    out[i] = { ...a, x1, x2, h, path: arcPath(x1, x2, baseline, h) }
  }
  return { bars, arcs: out, baseline }
}

/**
 * The dual timeline: the telling above (x by order of first appearance), the story below (x by Hasse layer,
 * y by lane). -> { told: { [id]: {x,y} }, story: { [id]: {x,y} }, width, height }
 */
export function dualTimelineLayout(timeline, { width = 960, rowHeight = 46, topBand = 90 } = {}) {
  const told = {}
  const narrative = timeline?.narrative || []
  const nT = Math.max(1, narrative.length)
  narrative.forEach((m, i) => {
    told[m.id] = { x: 40 + ((width - 80) * (i + 0.5)) / nT, y: topBand / 2 }
  })
  const story = {}
  const layers = timeline?.story?.layers || []
  const lane = timeline?.story?.lane || {}
  const nL = Math.max(1, layers.length)
  let maxLane = 0
  layers.forEach((ids, li) => {
    ids.forEach((id) => {
      const ln = lane[id] ?? lane[String(id)] ?? 0
      maxLane = Math.max(maxLane, ln)
      story[id] = { x: 40 + ((width - 80) * (li + 0.5)) / nL, y: topBand + 60 + ln * rowHeight }
    })
  })
  return { told, story, width, height: topBand + 60 + (maxLane + 1) * rowHeight + 20 }
}

export const ARC_COLORS = {
  personaje: '#d4a359', lugar: '#7fa3a0', tema: '#7b6fd0', idea: '#9b8cf0', concepto: '#9b8cf0', simbolo: '#c9706a',
  hito: '#ede8df', familia: '#6fb59a', nota: '#a29fae', sin_asignar: '#a29fae', cerca: '#e8c98d', media: '#c9706a', lejos: '#7b6fd0',
}

/**
 * Lanes by character (Bloque 2): one row per character named in the sentence of a milestone, x as in the story order.
 * A milestone with two characters is drawn in both rows; one with none goes to «Sin personaje».
 * -> { rows: [{ id, name, y }], nodes: [{ key, id, x, y }], height }
 */
export function personLanesLayout(timeline, story, { top = 150, rowHeight = 44 } = {}) {
  const people = timeline?.lanes?.people || []
  const who = timeline?.lanes?.who || {}
  const rows = people.map((p, i) => ({ id: p.id, name: p.name, y: top + i * rowHeight }))
  const loose = { id: null, name: 'Sin personaje', y: top + people.length * rowHeight }
  const yOf = Object.fromEntries(rows.map((r) => [r.id, r.y]))
  const nodes = []
  let anyLoose = false
  for (const [id, p] of Object.entries(story || {})) {
    const ids = who[id] || who[Number(id)] || []
    const ys = ids.map((x) => yOf[x]).filter((y) => y != null)
    if (!ys.length) {
      anyLoose = true
      nodes.push({ key: `${id}-x`, id: Number(id), x: p.x, y: loose.y })
    } else ys.forEach((y, k) => nodes.push({ key: `${id}-${k}`, id: Number(id), x: p.x, y }))
  }
  const all = anyLoose ? [...rows, loose] : rows
  return { rows: all, nodes, height: (all.length ? all[all.length - 1].y : top) + rowHeight }
}

/**
 * Which node labels to draw in a dense graph (Bloque 3): the selected node and its neighbours first, then by centrality
 * (betweenness, then degree, then mentions); a label that would overlap one already placed is left out (its name stays
 * in the tooltip and in the accessible label). Sizes are in the drawing's units; `zoom` shrinks the text so more fit.
 * -> Set of node ids that get a visible label.
 */
export function visibleLabels(nodes, pos, { sel = null, neighbours = new Set(), fontOf = () => 13, zoom = 1, max = 40 } = {}) {
  const rank = (n) => (n.id === sel ? 3 : neighbours.has(n.id) ? 2 : 0) * 1e6 + (n.betweenness || 0) * 1e3 + (n.degree || 0) * 10 + (n.mentions || 0) / 1e3
  const order = [...nodes].sort((a, b) => rank(b) - rank(a) || String(a.id).localeCompare(String(b.id)))
  const boxes = []
  const out = new Set()
  for (const n of order) {
    const p = pos[n.id]
    if (!p) continue
    const fs = fontOf(n) / zoom
    const text = n.name.length > 18 ? 18 : n.name.length
    const w = text * fs * 0.56 + 4
    const h = fs * 1.15
    const box = { x0: p.x - w / 2, x1: p.x + w / 2, y0: p.y + 5 - h, y1: p.y + 5 + h * 0.25 }
    const hit = boxes.some((b) => box.x0 < b.x1 && b.x0 < box.x1 && box.y0 < b.y1 && b.y0 < box.y1)
    const must = n.id === sel
    if ((!hit || must) && (out.size < max || must)) {
      out.add(n.id)
      boxes.push(box)
    }
  }
  return out
}

/**
 * The pulse of one card through the book (Bloque 3, «Huella»): counts per chapter in reading order ->
 * { born, last, chapters, returns, longestGap: [from, to] | null } with 1-based chapter numbers. A return is an appearance
 * after at least one chapter of absence; the longest gap is the longest run of chapters without it between two appearances.
 */
export function footprintSummary(counts) {
  const present = []
  counts.forEach((c, i) => c > 0 && present.push(i))
  if (!present.length) return { born: null, last: null, chapters: 0, returns: 0, longestGap: null }
  let returns = 0
  let gap = null
  for (let k = 1; k < present.length; k++) {
    const d = present[k] - present[k - 1] - 1
    if (d > 0) {
      returns++
      if (!gap || d > gap[1] - gap[0] + 1) gap = [present[k - 1] + 2, present[k]]
    }
  }
  return { born: present[0] + 1, last: present[present.length - 1] + 1, chapters: present.length, returns, longestGap: gap }
}

/**
 * Squarified treemap (Bruls, Huizing & van Wijk, 2000) of [{ key, value, ... }] in a w × h box, largest first.
 * -> [{ ...item, x, y, w, h }]; items with value 0 are left out. Deterministic.
 */
export function squarify(items, w, h) {
  const list = items.filter((x) => x.value > 0).sort((a, b) => b.value - a.value || String(a.key).localeCompare(String(b.key)))
  const total = list.reduce((s, x) => s + x.value, 0)
  if (!total || w <= 0 || h <= 0) return []
  const scale = (w * h) / total
  const out = []
  let rect = { x: 0, y: 0, w, h }
  let row = []
  const worst = (r, side) => {
    const s = r.reduce((a, x) => a + x.value * scale, 0)
    const max = Math.max(...r.map((x) => x.value * scale))
    const min = Math.min(...r.map((x) => x.value * scale))
    return Math.max((side * side * max) / (s * s), (s * s) / (side * side * min))
  }
  const layout = (r) => {
    const s = r.reduce((a, x) => a + x.value * scale, 0)
    const horizontal = rect.w >= rect.h
    const side = horizontal ? rect.h : rect.w
    const thick = s / side
    let at = 0
    for (const x of r) {
      const len = (x.value * scale) / thick
      out.push(horizontal ? { ...x, x: rect.x, y: rect.y + at, w: thick, h: len } : { ...x, x: rect.x + at, y: rect.y, w: len, h: thick })
      at += len
    }
    rect = horizontal ? { x: rect.x + thick, y: rect.y, w: rect.w - thick, h: rect.h } : { x: rect.x, y: rect.y + thick, w: rect.w, h: rect.h - thick }
  }
  for (const x of list) {
    const side = Math.min(rect.w, rect.h)
    if (!row.length || worst([...row, x], side) <= worst(row, side)) row.push(x)
    else {
      layout(row)
      row = [x]
    }
  }
  if (row.length) layout(row)
  return out
}
