// Breaking a paragraph into lines by adding word widths (each word is measured once).
import { breakPoints } from './hyphenate'

/**
 * words: string[]; width(s) → width of s; space: width of a space; widthFor(i) → room of line i.
 * Returns [{ words, width, last, hyphenated }].
 */
export function breakLines(words, { width, space, widthFor, hyphenate = false }) {
  const lines = []
  let line = []
  let w = 0
  const push = (hyphenated = false) => {
    lines.push({ words: line, width: w, last: false, hyphenated })
    line = []
    w = 0
  }
  const queue = [...words]
  for (let k = 0; k < queue.length; k++) {
    const word = queue[k]
    const max = widthFor(lines.length)
    const ww = width(word)
    const need = (line.length ? space : 0) + ww
    if (w + need <= max + 0.01) {
      line.push(word)
      w += need
      continue
    }
    if (hyphenate) {
      const gap = max - w - (line.length ? space : 0)
      const cut = [...breakPoints(word)].reverse().find((p) => width(`${word.slice(0, p)}-`) <= gap)
      if (cut) {
        const head = `${word.slice(0, cut)}-`
        w += (line.length ? space : 0) + width(head)
        line.push(head)
        push(true)
        queue[k] = word.slice(cut)
        k--
        continue
      }
    }
    if (line.length) {
      push()
      k--
      continue
    }
    // a single word wider than the line: cut it where it fits
    let n = 1
    while (n < word.length && width(word.slice(0, n + 1)) <= max) n++
    line.push(word.slice(0, n))
    w = width(word.slice(0, n))
    if (n < word.length) {
      queue[k] = word.slice(n)
      k--
      push()
    }
  }
  if (line.length) push()
  if (lines.length) lines[lines.length - 1].last = true
  return lines
}
