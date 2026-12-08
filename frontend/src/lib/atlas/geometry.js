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
  hito: '#ede8df', nota: '#a29fae', sin_asignar: '#a29fae', cerca: '#e8c98d', media: '#c9706a', lejos: '#7b6fd0',
}
