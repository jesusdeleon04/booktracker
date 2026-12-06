import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { createEmitter } from './contract'
import { chapterNumber, getEdition } from '../editions'
import ImageBlock from '../blocks/ImageBlock'
import AudioBlock from '../blocks/AudioBlock'

/**
 * A Writer's Studio category (or a book a friend sends) read as a book.
 *
 *   source: { book: { title, author, edition?, chapters: [ { id, title, blocks: [Block] } ] } }
 *   Block:  { type: 'text',  text }                       paragraphs separated by blank lines
 *           { type: 'image', src, alt?, caption? }
 *           { type: 'audio', src, title? }
 *
 * The content comes from a route that already decided who may read it; this adapter only
 * draws it. Continuous scroll, always (a manuscript has no fixed page size).
 */
export default class StudioBookAdapter {
  capabilities = { reflow: true, toc: true, search: true, highlights: false, scroll: false, spread: false, edition: true }
  #events = createEmitter()
  #book = null
  #root = null
  #scroller = null
  #pos = null
  on = this.#events.on

  async open(source) {
    this.#book = source.book
    const toc = this.#book.chapters.map((c, i) => ({ id: c.id, label: c.title || `Capítulo ${i + 1}`, level: 0, target: { chapterId: c.id } }))
    return { meta: { title: this.#book.title, author: this.#book.author || '', language: 'es', edition: this.#book.edition }, toc }
  }

  async render(container, { edition, locator }) {
    this.#edition = edition
    container.replaceChildren()
    this.#scroller = document.createElement('div')
    this.#scroller.className = 'rr-studio'
    this.#scroller.style.cssText = 'height:100%;overflow-y:auto'
    container.append(this.#scroller)
    this.#root = createRoot(this.#scroller)
    this.#paint()
    this.#scroller.addEventListener('scroll', () => this.#onScroll(), { passive: true })
    requestAnimationFrame(() => {
      if (locator?.chapterId) this.goTo(locator)
      else this.#onScroll()
    })
  }
  #edition = null

  #paint() {
    const ed = getEdition(this.#edition?.id || this.#edition)
    const chapters = this.#book.chapters.map((c, i) => {
      const n = chapterNumber(ed, i + 1)
      const blocks = (c.blocks || []).flatMap((b, k) => {
        if (b.type === 'image') return [h(ImageBlock, { key: k, src: b.src, alt: b.alt, caption: b.caption })]
        if (b.type === 'audio') return [h(AudioBlock, { key: k, src: b.src, title: b.title })]
        return String(b.text || '')
          .split(/\n{2,}/)
          .filter((p) => p.trim())
          .map((p, j) => h('p', { key: `${k}-${j}` }, p.trim()))
      })
      return h('section', { key: c.id, id: `rr-ch-${c.id}`, 'data-chapter': c.id, className: 'rr-chapter' }, [
        h('header', { key: 'h' }, [
          n && h('span', { key: 'n', className: 'rr-chapter-num' }, n),
          h('h2', { key: 't' }, c.title || ''),
          ed.separator !== 'none' && h('span', { key: 'o', className: 'rr-ornament', 'aria-hidden': true }, ed.ornament),
        ]),
        ...blocks,
      ])
    })
    this.#root.render(h('article', { className: 'rr-prose', 'data-dropcap': ed.dropcap, 'data-separator': ed.separator, lang: 'es' }, chapters))
  }

  #onScroll() {
    const s = this.#scroller
    if (!s) return
    const max = s.scrollHeight - s.clientHeight
    const fraction = max > 0 ? s.scrollTop / max : 1
    const sections = [...s.querySelectorAll('[data-chapter]')]
    const mid = s.scrollTop + s.clientHeight / 3
    let cur = sections[0]
    for (const sec of sections) if (sec.offsetTop <= mid) cur = sec
    const idx = sections.indexOf(cur)
    const chapter = this.#book.chapters[idx]
    this.#pos = { locator: { chapterId: chapter?.id, fraction }, fraction, label: chapter?.title || '', chapter: chapter?.title || '', page: null }
    this.#events.emit('relocate', this.#pos)
  }
  position() {
    return this.#pos
  }

  async goTo(target) {
    const s = this.#scroller
    if (!s) return
    if (typeof target?.fraction === 'number' && !target.chapterId) s.scrollTop = target.fraction * (s.scrollHeight - s.clientHeight)
    else {
      const el = s.querySelector(`[data-chapter="${CSS.escape(String(target.chapterId))}"]`)
      if (el) s.scrollTop = el.offsetTop + (target.fraction && !target.chapterId ? 0 : 0)
    }
  }
  next() {
    this.#scroller?.scrollBy({ top: this.#scroller.clientHeight * 0.9, behavior: 'smooth' })
  }
  prev() {
    this.#scroller?.scrollBy({ top: -this.#scroller.clientHeight * 0.9, behavior: 'smooth' })
  }

  applySettings(_settings, edition) {
    this.#edition = edition
    if (this.#root) this.#paint()
  }
  setHighlights() {}

  async *search(query) {
    const q = query.trim().toLowerCase()
    if (!q) return
    for (const c of this.#book.chapters) {
      for (const b of c.blocks || []) {
        if (b.type && b.type !== 'text') continue
        const text = String(b.text || '')
        const i = text.toLowerCase().indexOf(q)
        if (i >= 0) yield { locator: { chapterId: c.id }, excerpt: { pre: text.slice(Math.max(0, i - 40), i), match: text.slice(i, i + q.length), post: text.slice(i + q.length, i + q.length + 40) }, label: c.title || '' }
      }
    }
  }

  destroy() {
    this.#root?.unmount()
    this.#events.clear()
  }
}
