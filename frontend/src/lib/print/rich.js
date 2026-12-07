// The formatted sheet on paper: lines made of words that can change face, size and colour half way.
// `paragraphs` come from the server (backend/services/rich_blocks.py), one per line of the text.

export const SHEET_PX = 19 // the sheet's usual letter: a size chosen there is relative to it

/** The face a run is set in: one of the book's three, or an extra one (`x-<family>-<variant>`). */
export function faceOf(style, design, { italic = false, bold = false } = {}) {
  const b = bold || style.b
  const i = italic || style.i
  const family = style.f || design.bodyFont
  if (!b && !i && family === design.bodyFont) return 'body'
  if (!b && i && family === design.bodyFont) return 'italic'
  return `x-${family}-${b && i ? 'bi' : b ? 'b' : i ? 'i' : 'r'}`
}

/** Every extra face a book needs, to embed only those. */
export function facesOf(book, design) {
  const out = new Set()
  for (const c of book.chapters) {
    for (const blk of c.blocks) {
      for (const p of blk.rich || []) {
        const head = p.k !== 'p'
        for (const [, st] of p.r) out.add(faceOf(st, design, { italic: !!p.q, bold: head }))
      }
    }
  }
  return [...out].filter((f) => f.startsWith('x-'))
}

/**
 * Words of a paragraph, each a list of pieces: a word keeps its letters together even when its style
 * changes inside. → [{ pieces: [{text, font, size, color, u, s, w}], w, space }]
 */
export function wordsOf(par, { design, size, width, print }) {
  const head = par.k !== 'p'
  const base = head ? size + (par.k === 'h2' ? 4 : 2) : size
  const words = []
  let open = null
  for (const [text, st] of par.r) {
    const font = faceOf(st, design, { italic: !!par.q, bold: head })
    const sz = st.z ? (base * st.z) / SHEET_PX : base
    const color = st.c && !print ? st.c : 'ink' // the print interior is black ink
    for (const chunk of text.split(/(\s+)/)) {
      if (!chunk) continue
      if (!chunk.trim()) {
        open = null
        continue
      }
      if (!open) {
        open = { pieces: [], w: 0, space: width(font, ' ', sz) }
        words.push(open)
      }
      const w = width(font, chunk, sz)
      open.pieces.push({ text: chunk, font, size: sz, color, u: !!st.u, s: !!st.s, w })
      open.w += w
    }
  }
  return words
}

/** Greedy lines; a word wider than the line is cut by letters. */
export function richLines(words, room, width) {
  const lines = []
  let line = []
  let w = 0
  const push = () => {
    if (line.length) lines.push({ words: line, width: w, last: false })
    line = []
    w = 0
  }
  const queue = [...words]
  for (let k = 0; k < queue.length; k++) {
    const word = queue[k]
    const max = room(lines.length)
    const need = (line.length ? line[line.length - 1].space : 0) + word.w
    if (w + need <= max + 0.01) {
      line.push(word)
      w += need
    } else if (line.length) {
      push()
      k--
    } else if (word.pieces.length === 1 && word.pieces[0].text.length > 1) {
      const p = word.pieces[0]
      let n = 1
      while (n < p.text.length - 1 && width(p.font, p.text.slice(0, n + 1), p.size) <= max) n++
      const cut = (text) => ({ pieces: [{ ...p, text, w: width(p.font, text, p.size) }], w: width(p.font, text, p.size), space: word.space })
      line.push(cut(p.text.slice(0, n)))
      w = line[0].w
      push()
      queue[k] = cut(p.text.slice(n))
      k--
    } else {
      line.push(word)
      w = word.w
    }
  }
  push()
  if (lines.length) lines[lines.length - 1].last = true
  return lines
}
