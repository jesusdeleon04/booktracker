import { Overlayer } from '../../../vendor/foliate-js/overlayer.js'
import { createEmitter, flattenToc } from './contract'
import { guardBook } from './sanitize'
import { fontFaceCss } from './fonts'
import { editionFamilies, editionToCss } from '../editions/toEpubCss'
import { WIDTHS } from '../settings/useReadingSettings'

const HIGHLIGHT = { amber: '#e9a34f', rose: '#d4693f', sage: '#a1b47f', blue: '#93abd4' }

/** Chapter openings that start with a letter get `data-dc`, so a drop cap never lands on a verse number. */
function markDropCaps(doc) {
  const first = doc.querySelectorAll('body > p:first-of-type, section > p:first-of-type, h1 + p, h2 + p, h3 + p')
  for (const p of first) if (/^[\p{L}¿¡«“"]/u.test((p.textContent || '').trim())) p.setAttribute('data-dc', '')
}

/**
 * Paginator attributes for a set of reading settings. `twoPages` comes from the room (it measures the
 * whole stage); the adapter's own container is narrower in single-page mode, so measuring it here
 * would never let a single page grow back into a spread.
 */
export function layoutAttributes(settings, twoPages) {
  const scrolled = settings.flow === 'scrolled'
  const spread = !!twoPages && !scrolled
  return {
    flow: scrolled ? 'scrolled' : 'paginated',
    gap: spread ? '8%' : '6%',
    margin: '44px',
    'max-column-count': spread ? '2' : '1',
    'max-inline-size': `${(WIDTHS[settings.width] || 38) * 16}px`,
  }
}

/** EPUB (and MOBI/AZW3/FB2) through foliate-js. Book scripts never run (see sanitize.js). */
export default class EpubAdapter {
  capabilities = { reflow: true, toc: true, search: true, highlights: true, scroll: true, spread: true, edition: true, bookStyles: true }
  #events = createEmitter()
  #view = null
  #container = null
  #state = { edition: null, settings: null, theme: 'night' }
  #pos = null
  #highlights = []
  #docs = new Set()

  on = this.#events.on

  async open(source) {
    await import('../../../vendor/foliate-js/view.js') // registers <foliate-view>
    const blob = source.blob
    const file = blob instanceof File ? blob : new File([blob], source.name || 'libro.epub', { type: blob.type })
    this.#view = document.createElement('foliate-view')
    this.#view.style.cssText = 'display:block;width:100%;height:100%'
    await this.#view.open(file)
    const book = this.#view.book
    if (!guardBook(book) && book.sections?.some?.((s) => /script/i.test(s.mediaType || ''))) {
      throw new Error('No se puede abrir este libro de forma segura.')
    }
    const md = book.metadata || {}
    const pick = (v) => (typeof v === 'string' ? v : v && typeof v === 'object' ? Object.values(v)[0] : '')
    const author = Array.isArray(md.author) ? md.author.map((a) => pick(a?.name ?? a)).join(', ') : pick(md.author?.name ?? md.author)
    return {
      meta: { title: pick(md.title), author, language: Array.isArray(md.language) ? md.language[0] : md.language },
      toc: flattenToc(book.toc || []),
    }
  }

  async render(container, { settings, edition, theme, layout, locator }) {
    this.#container = container
    this.#state = { settings, edition, theme }
    container.replaceChildren(this.#view)
    const v = this.#view
    v.addEventListener('relocate', (e) => this.#onRelocate(e.detail))
    v.addEventListener('load', (e) => this.#onLoad(e.detail))
    v.addEventListener('draw-annotation', (e) => {
      const { draw, annotation } = e.detail
      draw(Overlayer.highlight, { color: HIGHLIGHT[annotation.color] || HIGHLIGHT.amber })
    })
    v.addEventListener('show-annotation', (e) => {
      const h = this.#highlights.find((x) => x.locator === e.detail.value)
      if (h) this.#events.emit('highlight', { id: h.id, rect: this.#rectOf(e.detail.range, e.detail.index) })
    })
    v.addEventListener('external-link', (e) => {
      e.preventDefault()
      window.open(e.detail.href_, '_blank', 'noopener,noreferrer')
    })
    this.applySettings(settings, edition, theme, layout)
    await v.init({ lastLocation: locator || null, showTextStart: !locator })
    this.#highlights.forEach((h) => v.addAnnotation(h).catch(() => {}))
  }

  applySettings(settings, edition, theme, layout) {
    this.#state = { settings, edition, theme }
    const r = this.#view?.renderer
    if (!r) return
    const twoPages = layout && 'spread' in layout ? layout.spread : settings.spread !== 'single' && (this.#container ? this.#container.clientWidth >= 900 : true)
    for (const [name, value] of Object.entries(layoutAttributes(settings, twoPages))) r.setAttribute(name, value)
    if (settings.noAnimation) r.removeAttribute('animated')
    else r.setAttribute('animated', '')
    this.#styleAll()
    // foliate only re-paginates on its own for some attributes (flow, max-inline-size): columns, gap and margin need a nudge
    r.render?.()
  }

  #css() {
    const { settings, edition } = this.#state
    if (!settings || !edition) return ''
    return editionToCss(edition, { ...settings, justify: settings.justify ?? undefined })
  }

  #styleAll() {
    const css = this.#css()
    this.#view?.renderer?.setStyles?.(css)
    this.#docs.forEach((doc) => this.#injectFonts(doc))
  }

  #injectFonts(doc) {
    const { edition } = this.#state
    if (!edition) return
    let style = doc.getElementById('bt-fonts')
    if (!style) {
      style = doc.createElement('style')
      style.id = 'bt-fonts'
      doc.head?.append(style)
    }
    style.textContent = fontFaceCss(editionFamilies(edition))
  }

  #onLoad({ doc }) {
    this.#docs.add(doc)
    this.#injectFonts(doc)
    markDropCaps(doc)
    const win = doc.defaultView
    doc.addEventListener('keydown', (e) => this.#events.emit('input', { type: 'key', key: e.key, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey }))
    let start = null
    doc.addEventListener('touchstart', (e) => (start = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null), { passive: true })
    doc.addEventListener('touchend', (e) => {
      if (!start) return
      const t = e.changedTouches[0]
      const dx = t.clientX - start.x
      const dy = t.clientY - start.y
      if (Math.abs(dx) > 60 && Math.abs(dy) < 50 && Date.now() - start.t < 600) this.#events.emit('input', { type: dx < 0 ? 'next' : 'prev' })
      start = null
    })
    doc.addEventListener('pointerup', () => setTimeout(() => this.#onSelection(doc, win), 10))
    doc.addEventListener('contextmenu', (e) => e.stopPropagation())
  }

  #onSelection(doc, win) {
    const sel = win.getSelection()
    if (!sel || sel.isCollapsed || !sel.rangeCount) return
    const range = sel.getRangeAt(0)
    const quote = sel.toString().trim()
    if (quote.length < 2) return
    const content = this.#view.renderer.getContents().find((c) => c.doc === doc)
    if (!content) return
    this.#events.emit('select', {
      locator: this.#view.getCFI(content.index, range),
      quote: quote.slice(0, 4000),
      rect: this.#rectOf(range, content.index),
      chapter: this.#pos?.chapter || '',
      page: null,
    })
  }

  /** Rectangle of a range in the container's coordinate space (the iframe is offset from it). */
  #rectOf(range, index) {
    try {
      const content = this.#view.renderer.getContents().find((c) => c.index === index)
      const frame = content?.doc?.defaultView?.frameElement
      const r = range.getBoundingClientRect()
      const f = frame?.getBoundingClientRect() || { left: 0, top: 0 }
      return { left: f.left + r.left, top: f.top + r.top, width: r.width, height: r.height }
    } catch {
      return null
    }
  }

  #onRelocate(d) {
    const chapter = d.tocItem?.label || ''
    this.#pos = {
      locator: d.cfi,
      fraction: d.fraction ?? 0,
      label: chapter,
      chapter,
      page: d.location?.current != null ? d.location.current + 1 : null,
      pages: d.location?.total ?? null,
    }
    this.#events.emit('relocate', this.#pos)
  }

  position() {
    return this.#pos
  }

  async goTo(target) {
    if (target == null) return
    if (typeof target === 'object' && 'fraction' in target) return this.#view.goToFraction(target.fraction)
    return this.#view.goTo(target)
  }
  next() {
    return this.#view?.next()
  }
  prev() {
    return this.#view?.prev()
  }

  async *search(query, { signal } = {}) {
    for await (const r of this.#view.search({ query, matchCase: false, matchDiacritics: false, matchWholeWords: false })) {
      if (signal?.aborted) break
      if (r === 'done' || r.progress != null) continue
      for (const s of r.subitems || []) {
        yield { locator: s.cfi, excerpt: s.excerpt, label: r.label || '' }
      }
    }
  }
  clearSearch() {
    this.#view?.clearSearch?.()
  }

  setHighlights(list) {
    const v = this.#view
    const next = list.map((h) => ({ id: h.id, value: h.locator, locator: h.locator, color: h.color }))
    if (v?.renderer) {
      this.#highlights.filter((o) => !next.find((n) => n.id === o.id)).forEach((o) => v.deleteAnnotation(o).catch(() => {}))
      next.filter((n) => !this.#highlights.find((o) => o.id === n.id)).forEach((n) => v.addAnnotation(n).catch(() => {}))
    }
    this.#highlights = next
  }

  clearSelection() {
    this.#view?.deselect?.()
  }

  destroy() {
    try {
      this.#view?.close()
    } catch {
      /* already closed */
    }
    this.#view?.remove()
    this.#docs.clear()
    this.#events.clear()
  }
}
