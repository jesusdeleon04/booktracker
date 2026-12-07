import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { createEmitter } from './contract'
import { chapterNumber, getEdition } from '../editions'
import ImageBlock from '../blocks/ImageBlock'
import AudioBlock from '../blocks/AudioBlock'
import SessionImg from '../blocks/SessionImg'
import { WIDTHS } from '../settings/useReadingSettings'

/**
 * A Writer's Studio category (or a book a friend sends) read as a book.
 *
 *   source: { book: { title, author, edition?, chapters: [ { id, title, blocks: [Block] } ] } }
 *   Block:  { type: 'text',  text }                       paragraphs separated by blank lines
 *           { type: 'image', src, alt?, caption? }
 *           { type: 'audio', src, title? }
 *
 * The content comes from a route that already decided who may read it; this adapter only
 * draws it. Two ways to read: pages (CSS columns, one or two at a time) or continuous scroll.
 */
const PIECE_TITLES = { preface: 'Prólogo', acknowledgements: 'Agradecimientos', about: 'Sobre quien escribe', afterword: 'Epílogo', other: 'Otras obras', credits: 'Créditos', dedication: 'Dedicatoria', epigraph: 'Epígrafe' }
const SHORT = ['credits', 'dedication', 'epigraph'] // short pages set on their own, not listed in the index

/** The editorial pieces before and after the chapters, with the texts the design adds at the end. */
export function piecesOf(book) {
  const named = (m) => ({ ...m, label: m.title || PIECE_TITLES[m.kind] || '' })
  const front = (book.front?.items || []).map(named)
  const back = (book.back?.items || []).map(named)
  if (book.design?.aboutText) back.push({ id: 'about-author', kind: 'about', title: '', label: PIECE_TITLES.about, text: book.design.aboutText })
  if (book.design?.backText) back.push({ id: 'back-cover', kind: 'back', title: '', label: 'Contraportada', text: book.design.backText })
  return { front, back }
}

/** Every part of the book the room can jump to, in reading order. */
export function sectionsOf(book) {
  const front = book.front || {}
  const out = [{ id: 'front-title', label: book.title || 'Portada', toc: false }]
  if (front.dedication) out.push({ id: 'front-dedication', label: 'Dedicatoria', toc: true })
  if (front.epigraph) out.push({ id: 'front-epigraph', label: 'Epígrafe', toc: false })
  out.push({ id: 'front-index', label: 'Índice', toc: true })
  const pieces = piecesOf(book)
  if (front.preface) out.push({ id: 'front-preface', label: 'Prólogo', toc: true })
  for (const m of pieces.front) out.push({ id: m.id, label: m.label, toc: !SHORT.includes(m.kind) })
  book.chapters.forEach((c, i) => {
    for (const p of c.parts || []) if ((p.depth || 1) === 1) out.push({ id: p.id, label: p.title || 'Parte', toc: true })
    out.push({ id: c.id, label: c.title || `Capítulo ${i + 1}`, toc: true })
  })
  for (const m of pieces.back) out.push({ id: m.id, label: m.label, toc: m.kind !== 'back' })
  return out
}

export default class StudioBookAdapter {
  capabilities = { reflow: true, toc: true, search: true, highlights: false, scroll: true, spread: true, edition: true }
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

  async render(container, { edition, locator, settings, layout }) {
    this.#edition = edition
    this.#settings = settings || {}
    this.#spread = !!layout?.spread
    container.replaceChildren()
    this.#viewport = document.createElement('div')
    this.#viewport.className = 'rr-studio-view'
    this.#scroller = document.createElement('div')
    this.#scroller.className = 'rr-studio'
    this.#viewport.append(this.#scroller)
    container.append(this.#viewport)
    this.#style()
    this.#body = document.createElement('div')
    this.#body.className = 'rr-studio-body'
    this.#end = document.createElement('i')
    this.#end.className = 'rr-studio-end'
    this.#end.setAttribute('aria-hidden', 'true')
    this.#scroller.append(this.#body, this.#end)
    this.#root = createRoot(this.#body)
    this.#paint()
    this.#scroller.addEventListener('load', () => this.#pad(), true) // an image lands: the text reflows
    this.#scroller.addEventListener('scroll', () => this.#onScroll(), { passive: true })
    this.#scroller.addEventListener('wheel', (e) => this.#onWheel(e), { passive: false })
    this.#fit()
    if (typeof ResizeObserver !== 'undefined') {
      this.#ro = new ResizeObserver(() => {
        this.#fit()
        this.#resnap()
      })
      this.#ro.observe(this.#viewport)
    }
    requestAnimationFrame(() => {
      this.#pad()
      if (locator?.chapterId || typeof locator?.fraction === 'number') this.goTo(locator)
      else this.#onScroll()
    })
  }
  #viewport = null
  #body = null
  #end = null
  #settings = {}
  #spread = false
  #ro = null
  #wheelAt = 0

  get #paged() {
    return this.#settings.flow !== 'scrolled'
  }
  get #gap() {
    return this.#spread ? 56 : 0
  }
  get #stride() {
    return (this.#scroller?.clientWidth || 0) + this.#gap
  }
  get #pages() {
    const s = this.#scroller
    if (!s || !this.#stride) return 1
    return Math.max(1, Math.ceil((s.scrollWidth + this.#gap - 1) / this.#stride))
  }

  /** The scroller's mode, and the typography the reader chose. */
  #style() {
    const s = this.#scroller
    if (!s) return
    const st = this.#settings
    s.dataset.flow = this.#paged ? 'paginated' : 'scrolled'
    s.dataset.spread = this.#paged && this.#spread ? 'true' : 'false'
    s.style.setProperty('--rr-scale', String(st.scale || 1))
    s.style.setProperty('--rr-gap', `${this.#gap}px`)
    s.style.setProperty('--rr-measure', `${WIDTHS[st.width] ?? WIDTHS.normal}rem`)
    if (st.leading) s.style.setProperty('--rr-leading', String(st.leading))
    else s.style.removeProperty('--rr-leading')
    s.dataset.justify = st.justify == null ? '' : String(st.justify)
  }

  /** The last page is rarely full: stretch the scroll width to a whole number of pages so it can be reached. */
  #pad() {
    const s = this.#scroller
    if (!s || !this.#end) return
    this.#end.style.left = '0px'
    if (!this.#paged || !this.#stride) return
    const natural = s.scrollWidth
    const pages = Math.max(1, Math.ceil((natural + this.#gap - 2) / this.#stride))
    this.#end.style.left = `${pages * this.#stride - this.#gap - 1}px`
  }

  /** Pages are a whole number of pixels wide. A fractional width (a panel of 397.5 px) makes every page
   *  drift by that fraction, and twelve pages in the text is visibly cut at the edge. */
  #fit() {
    const v = this.#viewport
    const s = this.#scroller
    if (!v || !s) return
    if (!this.#paged) {
      s.style.width = ''
      return
    }
    const cs = getComputedStyle(v)
    const inner = v.getBoundingClientRect().width - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0)
    if (inner > 0) s.style.width = `${Math.floor(inner)}px`
  }

  #resnap() {
    this.#pad()
    if (!this.#scroller || !this.#paged || !this.#pos) return
    this.#toFraction(this.#pos.fraction)
  }
  #toFraction(f) {
    const s = this.#scroller
    if (!s) return
    if (!this.#paged) {
      s.scrollTop = f * (s.scrollHeight - s.clientHeight)
      return
    }
    const pages = this.#pages
    this.#toPage(Math.round(f * (pages - 1)), false)
  }
  #toPage(n, smooth) {
    const s = this.#scroller
    const page = Math.max(0, Math.min(this.#pages - 1, n))
    s.scrollTo({ left: page * this.#stride, behavior: smooth && !this.#settings.noAnimation ? 'smooth' : 'auto' })
  }
  #page() {
    return this.#stride ? Math.round(this.#scroller.scrollLeft / this.#stride) : 0
  }
  #onWheel(e) {
    if (!this.#paged) return
    e.preventDefault()
    const now = Date.now()
    if (now - this.#wheelAt < 380 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 8) return
    this.#wheelAt = now
    if ((e.deltaY || e.deltaX) > 0) this.next()
    else this.prev()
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
    const numbered = book.chapters.map((c, i) => ({ c, n: chapterNumber(book.design?.numbering ? { ...ed, numbering: book.design.numbering } : ed, i + 1) }))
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
    const pieces = piecesOf(book)
    const piece = (m) =>
      h('section', { key: m.id, id: `rr-ch-${m.id}`, 'data-chapter': m.id, className: `rr-chapter${SHORT.includes(m.kind) ? ` rr-front rr-${m.kind}` : ''}` }, [
        !SHORT.includes(m.kind) && m.kind !== 'back' && m.label && h('header', { key: 'h' }, [h('h2', { key: 't' }, m.label)]),
        ...paragraphs(m.text, m.id),
      ])
    sections.push(...pieces.front.map(piece))
    for (const { c, n } of numbered) {
      for (const p of c.parts || []) {
        if ((p.depth || 1) > 1) continue
        sections.push(
          h('section', { key: p.id, id: `rr-ch-${p.id}`, 'data-chapter': p.id, className: 'rr-chapter rr-front rr-part' }, [
            p.number && h('p', { key: 'n', className: 'rr-subtitle' }, `Parte ${p.number}`),
            h('h1', { key: 't' }, p.title || ''),
          ]),
        )
      }
      const blocks = (c.blocks || []).flatMap((b, k) => {
        if (b.type === 'image') return [h(ImageBlock, { key: k, src: b.src, alt: b.alt, caption: b.caption })]
        if (b.type === 'audio') return [h(AudioBlock, { key: k, src: b.src, title: b.title })]
        if (b.type === 'break') return [] // the reader flows: a page break of the print edition is nothing here
        return paragraphs(b.text, k)
      })
      sections.push(
        h('section', { key: c.id, id: `rr-ch-${c.id}`, 'data-chapter': c.id, className: 'rr-chapter' }, [
          ...(c.parts || []).filter((p) => p.depth > 1).map((p) => h('p', { key: p.id, className: 'rr-subtitle' }, p.title)),
          h('header', { key: 'h' }, [
            n && h('span', { key: 'n', className: 'rr-chapter-num' }, n),
            h('h2', { key: 't' }, c.title || ''),
            c.date && h('p', { key: 'd', className: 'rr-subtitle' }, c.date),
            ed.separator !== 'none' && h('span', { key: 'o', className: 'rr-ornament', 'aria-hidden': true }, ed.ornament),
          ]),
          ...blocks,
        ]),
      )
    }
    sections.push(...pieces.back.map(piece))
    this.#root.render(h('article', { className: 'rr-prose', 'data-dropcap': ed.dropcap, 'data-separator': ed.separator, lang: 'es' }, sections))
  }

  #onScroll() {
    const s = this.#scroller
    if (!s) return
    const sections = [...s.querySelectorAll('[data-chapter]')]
    let fraction
    let cur = sections[0]
    if (this.#paged) {
      const pages = this.#pages
      const page = this.#page()
      // one page only (or not laid out yet): the start, so a later reflow never jumps to the end
      fraction = pages > 1 ? page / (pages - 1) : 0
      const box = s.getBoundingClientRect()
      const edge = s.scrollLeft + s.clientWidth - 2
      for (const sec of sections) if (sec.getBoundingClientRect().left - box.left + s.scrollLeft <= edge) cur = sec
    } else {
      const max = s.scrollHeight - s.clientHeight
      fraction = max > 0 ? s.scrollTop / max : 1
      const mid = s.scrollTop + s.clientHeight / 3
      for (const sec of sections) if (sec.offsetTop <= mid) cur = sec
    }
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
    if (typeof target?.fraction === 'number') return this.#toFraction(target.fraction) // a saved place: chapter and how far, in the current layout
    if (target?.chapterId == null) return
    const el = [...s.querySelectorAll('[data-chapter]')].find((x) => x.dataset.chapter === String(target.chapterId))
    if (!el) return
    if (this.#paged) {
      const left = el.getBoundingClientRect().left - s.getBoundingClientRect().left + s.scrollLeft
      this.#toPage(Math.floor((left + 1) / this.#stride), false)
    } else s.scrollTop = el.offsetTop
    this.#onScroll()
  }
  next() {
    if (!this.#scroller) return
    this.#pad()
    if (this.#paged) this.#toPage(this.#page() + 1, true)
    else this.#scroller.scrollBy({ top: this.#scroller.clientHeight * 0.9, behavior: 'smooth' })
  }
  prev() {
    if (!this.#scroller) return
    this.#pad()
    if (this.#paged) this.#toPage(this.#page() - 1, true)
    else this.#scroller.scrollBy({ top: -this.#scroller.clientHeight * 0.9, behavior: 'smooth' })
  }

  applySettings(settings, edition, _theme, layout) {
    const before = this.#pos?.fraction
    const wasPaged = this.#paged
    this.#edition = edition
    this.#settings = settings || this.#settings
    if (layout && 'spread' in layout) this.#spread = !!layout.spread
    if (!this.#root) return
    this.#style()
    this.#fit()
    this.#paint()
    // the text reflows: keep the reader where they were
    requestAnimationFrame(() => {
      this.#pad()
      if (typeof before === 'number') {
        if (wasPaged !== this.#paged) this.#scroller.scrollLeft = this.#scroller.scrollTop = 0
        this.#toFraction(before)
      }
      this.#onScroll()
    })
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
    this.#ro?.disconnect()
    this.#root?.unmount()
    this.#events.clear()
  }
}
