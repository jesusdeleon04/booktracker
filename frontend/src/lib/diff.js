// What changed between two versions of a text: line by line first, then word by word inside the lines
// that changed. Pure; used to show a saved version against the text of now.

/** Longest common subsequence of two lists → [{ type: 'same' | 'del' | 'ins', value }]. */
export function lcs(a, b) {
  // trim what is equal at both ends: most edits touch a small middle
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const x = a.slice(start, a.length - end)
  const y = b.slice(start, b.length - end)
  const mid = []
  if (x.length * y.length > 4_000_000) {
    mid.push(...x.map((value) => ({ type: 'del', value })), ...y.map((value) => ({ type: 'ins', value })))
  } else {
    const t = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1))
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
    let i = 0
    let j = 0
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        mid.push({ type: 'same', value: x[i] })
        i++
        j++
      } else if (j >= y.length || (i < x.length && t[i + 1][j] >= t[i][j + 1])) mid.push({ type: 'del', value: x[i++] })
      else mid.push({ type: 'ins', value: y[j++] })
    }
  }
  const same = (list) => list.map((value) => ({ type: 'same', value }))
  return [...same(a.slice(0, start)), ...mid, ...same(a.slice(a.length - end))]
}

/** [{ parts: [{ type, text }] }] one entry per line, from `before` to `after`. */
export function diffText(before, after) {
  const lines = lcs(String(before || '').split('\n'), String(after || '').split('\n'))
  const out = []
  for (let i = 0; i < lines.length; ) {
    if (lines[i].type === 'same') {
      out.push({ parts: [{ type: 'same', text: lines[i].value }] })
      i++
      continue
    }
    const dels = []
    const inss = []
    while (i < lines.length && lines[i].type !== 'same') (lines[i].type === 'del' ? dels : inss).push(lines[i++].value)
    for (let k = 0; k < Math.max(dels.length, inss.length); k++) {
      if (dels[k] != null && inss[k] != null) {
        const words = lcs(dels[k].split(/(\s+)/).filter(Boolean), inss[k].split(/(\s+)/).filter(Boolean))
        const parts = []
        for (const w of words) {
          const last = parts.at(-1)
          if (last && last.type === w.type) last.text += w.value
          else parts.push({ type: w.type, text: w.value })
        }
        out.push({ parts })
      } else if (dels[k] != null) out.push({ parts: [{ type: 'del', text: dels[k] }] })
      else out.push({ parts: [{ type: 'ins', text: inss[k] }] })
    }
  }
  return out
}
