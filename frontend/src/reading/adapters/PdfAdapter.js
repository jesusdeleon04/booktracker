import 'pdfjs-dist/web/pdf_viewer.css'
import { createEmitter } from './contract'
import { openPdf, pdfjs } from './pdfjs'

const HIGHLIGHT = { amber: 'rgba(233,163,79,.45)', rose: 'rgba(212,105,63,.4)', sage: 'rgba(161,180,127,.5)', blue: 'rgba(147,171,212,.5)' }
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** PDF through pdfjs-dist: canvas + text layer (to select and search). The edition only
 *  dresses the room around the page; the page itself is never recoloured (except the night filter). */
export default class PdfAdapter {
  capabilities = { reflow: false, toc: true, search: true, highlights: true, scroll: true, spread: true, edition: false }
  #events = createEmitter()
  #doc = null
  #container = null
  #settings = {}
  #page = 1
  #views = new Map() // page -> view
  #highlights = []
  #observer = null
  #resizer = null
  #destroyed = false
  #pageRatio = 1.4
  #stage = null
  #outline = []

  on = this.#events.on

  async open(source, { signal } = {}) {
    this.#destroyed = false
    this.#doc = await openPdf(source.url ? { url: source.url, httpHeaders: source.headers || {}, withCredentials: false } : { data: source.data })
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    const { info } = await this.#doc.getMetadata().catch(() => ({ info: {} }))
    const first = await this.#doc.getPage(1)
    const vp = first.getViewport({ scale: 1 })
    this.#pageRatio = vp.height / vp.width
    this.#outline = await this.#buildToc()
    return { meta: { title: (info?.Title || '').trim(), author: (info?.Author || '').trim(), language: '' }, toc: this.#outline }
  }

  async #buildToc() {
    const out = []
    const walk = async (items, level) => {
      for (const it of items || []) {
        let page = null
        try {
          const dest = typeof it.dest === 'string' ? await this.#doc.getDestination(it.dest) : it.dest
          if (dest?.[0] != null) page = (typeof dest[0] === 'object' ? await this.#doc.getPageIndex(dest[0]) : dest[0]) + 1
        } catch {
          /* unresolvable destination */
        }
        if (page) out.push({ id: `p${out.length}`, label: (it.title || '').trim() || '…', level, target: { page } })
        await walk(it.items, level + 1)
      }
    }
    try {
      await walk(await this.#doc.getOutline(), 0)
    } catch {
      /* no outline */
    }
    return out
  }

  #roomSpread = undefined
  get #numPages() {
    return this.#doc.numPages
  }
  get #spread() {
    if (this.#settings.spread === 'single' || this.#settings.flow === 'scrolled') return false
    // the room measures the whole stage; this container shrinks in single-page mode, so it cannot decide alone
    return this.#roomSpread ?? (this.#container?.clientWidth || 0) >= 900
  }

  async render(container, { settings, layout, locator }) {
    this.#container = container
    if (layout && 'spread' in layout) this.#roomSpread = !!layout.spread
    this.#settings = settings || {}
    this.#stage = document.createElement('div')
    this.#stage.className = 'rr-pdf'
    this.#stage.style.cssText = 'position:absolute;inset:0'
    container.replaceChildren(this.#stage)
    this.#stage.addEventListener('pointerup', () => setTimeout(() => this.#onSelection(), 10))
    this.#resizer = new ResizeObserver(() => {
      clearTimeout(this.#resizeTimer)
      this.#resizeTimer = setTimeout(() => this.#layout(), 120)
    })
    this.#resizer.observe(container)
    this.#page = Math.min(Math.max(1, locator?.page || 1), this.#numPages)
    await this.#layout()
  }
  #resizeTimer = null

  async #layout() {
    if (this.#destroyed || !this.#stage) return
    this.#clearViews()
    this.#stage.replaceChildren()
    this.#stage.style.cssText = 'position:absolute;inset:0'
    this.#stage.onscroll = null
    if (this.#settings.flow === 'scrolled') return this.#layoutScrolled()
    return this.#layoutPaged()
  }

  #clearViews() {
    this.#observer?.disconnect()
    this.#views.forEach((v) => v.cancel())
    this.#views.clear()
  }

  // ── paginated: one page, or two side by side ──────────────────────────────
  async #layoutPaged() {
    const spread = this.#spread
    const w = this.#stage.clientWidth
    const h = this.#stage.clientHeight
    const per = spread ? 2 : 1
    // an odd page opens a spread so the book always shows (1·2)(3·4)… pairs, with the cover alone first
    const first = spread ? (this.#page <= 1 ? 1 : this.#page % 2 === 0 ? this.#page : this.#page - 1) : this.#page
    const pages = spread ? (first === 1 ? [1] : [first, first + 1]) : [first]
    const cols = spread ? 2 : 1
    const pageW = Math.min(w / cols, (h / this.#pageRatio) * 1)
    this.#stage.style.display = 'flex'
    this.#stage.style.justifyContent = pages.length === 1 && spread && first === 1 ? 'flex-end' : 'center'
    this.#stage.style.alignItems = 'center'
    for (const n of pages.filter((p) => p <= this.#numPages)) {
      const v = this.#makeView(n, pageW)
      this.#stage.append(v.el)
      v.render()
    }
    this.#firstShown = first
    this.#perView = pages.length || per
    this.#report(first)
  }
  #firstShown = 1
  #perView = 1

  // ── continuous scroll ─────────────────────────────────────────────────────
  #layoutScrolled() {
    const w = Math.min(this.#stage.clientWidth - 8, 900)
    this.#stage.style.cssText = 'position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;align-items:center;gap:14px;padding:6px 0'
    this.#observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const v = this.#views.get(Number(e.target.dataset.page))
          if (!v) continue
          if (e.isIntersecting) v.render()
          else v.release()
        }
      },
      { root: this.#stage, rootMargin: '600px 0px' },
    )
    for (let n = 1; n <= this.#numPages; n++) {
      const v = this.#makeView(n, w)
      this.#stage.append(v.el)
      this.#observer.observe(v.el)
    }
    const target = this.#views.get(this.#page)?.el
    if (target) this.#stage.scrollTop = target.offsetTop - 6
    let raf = 0
    this.#stage.onscroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const mid = this.#stage.scrollTop + this.#stage.clientHeight / 3
        let cur = 1
        for (const [n, v] of this.#views) if (v.el.offsetTop <= mid) cur = Math.max(cur, n)
        if (cur !== this.#page) this.#report(cur)
      })
    }
    this.#report(this.#page)
  }

  #makeView(n, width) {
    const el = document.createElement('div')
    el.className = 'rr-pdf-page'
    el.dataset.page = String(n)
    const height = Math.round(width * this.#pageRatio)
    el.style.cssText = `position:relative;width:${Math.round(width)}px;height:${height}px;background:#fff;flex:none;box-shadow:0 0 0 1px rgba(0,0,0,.06)`
    let task = null
    let rendered = false
    let cancelled = false
    const view = {
      el,
      width,
      async render() {
        if (rendered || cancelled) return
        rendered = true
        try {
          const page = await self_.#doc.getPage(n)
          if (cancelled) return
          const base = page.getViewport({ scale: 1 })
          const scale = width / base.width
          const dpr = Math.min(window.devicePixelRatio || 1, 2)
          const viewport = page.getViewport({ scale })
          el.style.height = `${Math.round(viewport.height)}px`
          const canvas = document.createElement('canvas')
          canvas.width = Math.round(viewport.width * dpr)
          canvas.height = Math.round(viewport.height * dpr)
          canvas.style.cssText = `width:100%;height:100%;display:block;${self_.#settings.pdfFilter === 'night' ? 'filter:invert(.9) hue-rotate(180deg);' : ''}`
          task = page.render({ canvasContext: canvas.getContext('2d'), canvas, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null })
          await task.promise
          if (cancelled) return
          const text = document.createElement('div')
          text.className = 'textLayer'
          text.style.cssText = `position:absolute;inset:0;--total-scale-factor:${scale};--scale-round-x:1px;--scale-round-y:1px`
          const marks = document.createElement('div')
          marks.className = 'rr-pdf-marks'
          marks.style.cssText = 'position:absolute;inset:0;pointer-events:none;mix-blend-mode:multiply'
          el.replaceChildren(canvas, marks, text)
          view.marks = marks
          view.text = text
          new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport }).render().catch(() => {})
          self_.#paintMarks(n)
        } catch (err) {
          if (!cancelled && err?.name !== 'RenderingCancelledException') self_.#events.emit('error', err)
        }
      },
      release() {
        if (!rendered) return
        task?.cancel()
        rendered = false
        el.replaceChildren()
      },
      cancel() {
        cancelled = true
        task?.cancel()
      },
      marks: null,
      text: null,
    }
    const self_ = this
    this.#views.set(n, view)
    return view
  }

  // ── position ──────────────────────────────────────────────────────────────
  #pos = null
  #report(page) {
    this.#page = page
    const total = this.#numPages
    const ch = [...this.#outline].reverse().find((t) => t.target.page <= page)
    this.#pos = {
      locator: { page },
      fraction: total > 1 ? (page - 1) / (total - 1) : 1,
      label: `Página ${page} de ${total}`,
      chapter: ch?.label || '',
      page,
      pages: total,
    }
    this.#events.emit('relocate', this.#pos)
  }
  position() {
    return this.#pos
  }

  async goTo(target) {
    let page = null
    if (target?.page) page = target.page
    else if (typeof target?.fraction === 'number') page = Math.round(target.fraction * (this.#numPages - 1)) + 1
    if (!page) return
    page = Math.min(Math.max(1, page), this.#numPages)
    this.#page = page
    if (this.#settings.flow === 'scrolled') {
      const el = this.#views.get(page)?.el
      if (el) this.#stage.scrollTo({ top: el.offsetTop - 6 })
      this.#report(page)
    } else await this.#layoutPaged()
  }
  async next() {
    if (this.#settings.flow === 'scrolled') return this.#stage.scrollBy({ top: this.#stage.clientHeight * 0.9, behavior: 'smooth' })
    const step = this.#spread ? (this.#firstShown === 1 ? 1 : 2) : 1
    if (this.#firstShown + step > this.#numPages) return
    this.#page = this.#firstShown + step
    await this.#layoutPaged()
  }
  async prev() {
    if (this.#settings.flow === 'scrolled') return this.#stage.scrollBy({ top: -this.#stage.clientHeight * 0.9, behavior: 'smooth' })
    const step = this.#spread ? (this.#firstShown <= 3 ? this.#firstShown - 1 || 0 : 2) : 1
    if (this.#firstShown - Math.max(step, 1) < 1) return
    this.#page = this.#firstShown - Math.max(step, 1)
    await this.#layoutPaged()
  }

  applySettings(settings, _edition, _theme, layout) {
    const roomSpread = layout && 'spread' in layout ? !!layout.spread : this.#roomSpread
    const redo =
      settings.flow !== this.#settings.flow || settings.spread !== this.#settings.spread || settings.pdfFilter !== this.#settings.pdfFilter || roomSpread !== this.#roomSpread
    this.#roomSpread = roomSpread
    this.#settings = settings
    if (redo && this.#stage) this.#layout()
  }

  // ── search ────────────────────────────────────────────────────────────────
  async *search(query, { signal } = {}) {
    const q = fold(query.trim())
    if (!q) return
    for (let n = 1; n <= this.#numPages; n++) {
      if (signal?.aborted || this.#destroyed) return
      const page = await this.#doc.getPage(n)
      const text = (await page.getTextContent()).items.map((i) => i.str).join(' ').replace(/\s+/g, ' ')
      const hay = fold(text)
      let from = 0
      for (let i = hay.indexOf(q, from), guard = 0; i !== -1 && guard < 20; i = hay.indexOf(q, from), guard++) {
        yield {
          locator: { page: n },
          excerpt: { pre: text.slice(Math.max(0, i - 40), i), match: text.slice(i, i + q.length), post: text.slice(i + q.length, i + q.length + 40) },
          label: `Página ${n}`,
        }
        from = i + q.length
      }
    }
  }

  // ── highlights ────────────────────────────────────────────────────────────
  setHighlights(list) {
    this.#highlights = list
    this.#views.forEach((_, n) => this.#paintMarks(n))
  }
  #paintMarks(n) {
    const v = this.#views.get(n)
    if (!v?.marks) return
    v.marks.replaceChildren()
    for (const h of this.#highlights) {
      if (h.locator?.page !== n) continue
      for (const [x, y, w, hh] of h.locator.rects || []) {
        const d = document.createElement('div')
        d.style.cssText = `position:absolute;left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${hh * 100}%;background:${HIGHLIGHT[h.color] || HIGHLIGHT.amber};border-radius:2px`
        v.marks.append(d)
      }
    }
  }
  #onSelection() {
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !sel.rangeCount) return
    const range = sel.getRangeAt(0)
    const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement
    const pageEl = node?.closest?.('.rr-pdf-page')
    if (!pageEl || !this.#stage.contains(pageEl)) return
    const box = pageEl.getBoundingClientRect()
    const rects = [...range.getClientRects()]
      .filter((r) => r.width > 1 && r.height > 1)
      .map((r) => [(r.left - box.left) / box.width, (r.top - box.top) / box.height, r.width / box.width, r.height / box.height])
      .map((r) => r.map((x) => Math.round(x * 10000) / 10000))
    const quote = sel.toString().replace(/\s+/g, ' ').trim()
    if (!rects.length || quote.length < 2) return
    const last = range.getBoundingClientRect()
    const n = Number(pageEl.dataset.page)
    this.#events.emit('select', {
      locator: { page: n, rects },
      quote: quote.slice(0, 4000),
      rect: { left: last.left, top: last.top, width: last.width, height: last.height },
      chapter: this.#pos?.chapter || '',
      page: n,
    })
  }
  clearSelection() {
    window.getSelection()?.removeAllRanges()
  }

  destroy() {
    this.#destroyed = true
    clearTimeout(this.#resizeTimer)
    this.#resizer?.disconnect()
    this.#clearViews()
    this.#doc?.destroy()
    this.#events.clear()
  }
}
