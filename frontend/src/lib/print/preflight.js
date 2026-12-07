// What to look at before sending a book to print. Pure: the assembled book, its print layout and the
// images that loaded, in; a list of findings, out. Nothing here changes the book.
import { errorRules } from '../proofread/rules'
import { studioBook } from '../copy'

const copy = studioBook.print

export function preflight(book, layout, images) {
  const out = []
  const add = (level, text) => out.push({ level, text })
  const pages = layout.pages.length

  book.chapters.forEach((c, i) => {
    if (!c.title || c.title === 'Sin título') add('warn', copy.untitled(i + 1))
    if (!c.blocks.some((b) => (b.type === 'text' ? b.text.trim() : b.type === 'image'))) add('error', copy.emptyChapter(c.title || i + 1))
  })

  // resolution: pixels of the picture over the inches it takes on the page
  const owner = new Map()
  let missing = 0
  let audio = 0
  for (const c of book.chapters) {
    for (const b of c.blocks) {
      if (b.type === 'audio') audio++
      if (b.type !== 'image') continue
      const key = b.token || b.src
      owner.set(key, c.title)
      if (!images.has(key)) missing++
    }
  }
  const seen = new Set()
  for (const p of layout.pages) {
    for (const it of p.items) {
      if (it.t !== 'image' || seen.has(it.key)) continue
      seen.add(it.key)
      const img = images.get(it.key)
      const ppi = img ? Math.round(img.width / (it.w / 72)) : 0
      if (img && ppi < 300) add('warn', copy.lowImage(owner.get(it.key) || book.title, ppi))
    }
  }
  if (missing) add('error', copy.missingImage(missing))

  if (pages < 24) add('warn', copy.tooShort(pages))
  if (pages > 828) add('error', copy.tooLong(pages))

  const errors = book.chapters.reduce((n, c) => n + c.blocks.filter((b) => b.type === 'text').reduce((m, b) => m + errorRules(b.text).length, 0), 0)
  if (errors) add('warn', copy.review(errors))
  if (audio) add('info', copy.audio(audio))
  if (!(book.front?.items || []).some((m) => m.kind === 'credits')) add('info', copy.noCredits)

  const order = { error: 0, warn: 1, info: 2 }
  return out.sort((a, b) => order[a.level] - order[b.level])
}
