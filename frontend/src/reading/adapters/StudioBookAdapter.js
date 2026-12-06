import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { createEmitter } from './contract'
import { chapterNumber, getEdition } from '../editions'
import ImageBlock from '../blocks/ImageBlock'
import AudioBlock from '../blocks/AudioBlock'
import SessionImg from '../blocks/SessionImg'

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
/** Every part of the book the room can jump to, in reading order. */
export function sectionsOf(book) {
  const front = book.front || {}
  const out = [{ id: 'front-title', label: book.title || 'Portada', toc: false }]
  if (front.dedication) out.push({ id: 'front-dedication', label: 'Dedicatoria', toc: true })
  if (front.epigraph) out.push({ id: 'front-epigraph', label: 'Epígrafe', toc: false })
  out.push({ id: 'front-index', label: 'Índice', toc: true })
  if (front.preface) out.push({ id: 'front-preface', label: 'Prólogo', toc: true })
  book.chapters.forEach((c, i) => out.push({ id: c.id, label: c.title || `Capítulo ${i + 1}`, toc: true }))
  return out
}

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
    this.#sections = sectionsOf(this.#book)
    const toc = this.#sections.filter((x) => x.toc).map((x) => ({ id: x.id, label: x.label, level: 0, target: { chapterId: x.id } }))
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
  #sections = []

  #paint() {
    const ed = getEdition(this.#edition?.id || this.#edition)
    const book = this.#book
    const front = book.front || {}
    const paragraphs = (text, key) =>
      String(text || '')
        .split(/\n{2,}/)
        .filter((p) => p.trim())
        .map((p, j) => h('p', { key: `${key}-${j}` }, p.trim()))
    const sections = []
    // title page (with the cover when the author chose one)
    sections.push(
      h('section', { key: 'front-title', id: 'rr-ch-front-title', 'data-chapter': 'front-title', className: 'rr-chapter rr-front rr-titlepage' }, [
        front.cover?.url && h(SessionImg, { key: 'c', className: 'rr-cover', src: front.cover.url, alt: '' }),
        h('h1', { key: 't' }, book.title || ''),
        book.subtitle && h('p', { key: 's', className: 'rr-subtitle' }, book.subtitle),
        book.author && h('p', { key: 'a', className: 'rr-author' }, book.author),
      ]),
    )
    if (front.dedication) sections.push(h('section', { key: 'front-dedication', id: 'rr-ch-front-dedication', 'data-chapter': 'front-dedication', className: 'rr-chapter rr-front rr-dedication' }, paragraphs(front.dedication, 'd')))
    if (front.epigraph) sections.push(h('section', { key: 'front-epigraph', id: 'rr-ch-front-epigraph', 'data-chapter': 'front-epigraph', className: 'rr-chapter rr-front rr-epigraph' }, paragraphs(front.epigraph, 'e')))
    // automatic index: the preface and every chapter, numbered the way the edition prints them
    const numbered = book.chapters.map((c, i) => ({ c, n: chapterNumber(ed, i + 1) }))
    sections.push(
      h('section', { key: 'front-index', id: 'rr-ch-front-index', 'data-chapter': 'front-index', className: 'rr-chapter rr-front rr-index' }, [
        h('header', { key: 'h' }, [h('h2', { key: 't' }, 'Índice')]),
        h(
          'ol',
          { key: 'ol' },
          [front.preface && { id: 'front-preface', label: 'Prólogo' }, ...numbered.map(({ c, n }) => ({ id: c.id, label: `${n ? `${n}. ` : ''}${c.title || ''}` }))]
            .filter(Boolean)
            .map((x) => h('li', { key: x.id }, h('button', { type: 'button', className: 'rr-index-link', onClick: () => this.goTo({ chapterId: x.id }) }, x.label))),
        ),
      ]),
    )
    if (front.preface) {
      sections.push(
        h('section', { key: 'front-preface', id: 'rr-ch-front-preface', 'data-chapter': 'front-preface', className: 'rr-chapter' }, [
          h('header', { key: 'h' }, [h('h2', { key: 't' }, 'Prólogo')]),
          ...paragraphs(front.preface, 'p'),
        ]),
      )
    }
    for (const { c, n } of numbered) {
      const blocks = (c.blocks || []).flatMap((b, k) => {
        if (b.type === 'image') return [h(ImageBlock, { key: k, src: b.src, alt: b.alt, caption: b.caption })]
        if (b.type === 'audio') return [h(AudioBlock, { key: k, src: b.src, title: b.title })]
        return paragraphs(b.text, k)
      })
      sections.push(
        h('section', { key: c.id, id: `rr-ch-${c.id}`, 'data-chapter': c.id, className: 'rr-chapter' }, [
          h('header', { key: 'h' }, [
            n && h('span', { key: 'n', className: 'rr-chapter-num' }, n),
            h('h2', { key: 't' }, c.title || ''),
            ed.separator !== 'none' && h('span', { key: 'o', className: 'rr-ornament', 'aria-hidden': true }, ed.ornament),
          ]),
          ...blocks,
        ]),
      )
    }
    this.#root.render(h('article', { className: 'rr-prose', 'data-dropcap': ed.dropcap, 'data-separator': ed.separator, lang: 'es' }, sections))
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
    const info = this.#sections.find((x) => x.id === cur?.dataset.chapter)
    this.#pos = { locator: { chapterId: info?.id, fraction }, fraction, label: info?.label || '', chapter: info?.label || '', page: null }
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
