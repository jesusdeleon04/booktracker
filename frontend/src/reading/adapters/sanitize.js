// A book is somebody else's code. Nothing inside an EPUB may run, call home or take over the page.
// Two independent layers: this sanitizer (markup, links, CSS) and a Content-Security-Policy meta
// that makes the browser refuse scripts and network access even if the sanitizer misses something.

export const BOOK_CSP =
  "default-src 'none'; img-src blob: data:; media-src blob: data:; font-src blob: data:; style-src 'unsafe-inline' blob:; form-action 'none'; base-uri 'none'"

const DROP_TAGS = 'script, iframe, frame, frameset, object, embed, applet, base, form, input, button, select, textarea, foreignObject, audio source[src^="http"], video source[src^="http"]'
const URL_ATTRS = ['href', 'src', 'srcset', 'poster', 'data', 'action', 'formaction', 'xlink:href']
const DANGEROUS = /^\s*(?:javascript|vbscript|data\s*:\s*(?:text\/html|application\/xhtml|image\/svg))/i
const EXTERNAL = /^\s*(?:https?:)?\/\//i

/** CSS with no network: external @import and url() are neutralised. */
export function sanitizeCss(css = '') {
  return String(css)
    .replace(/@import[^;]*;?/gi, '')
    .replace(/url\(\s*(['"]?)\s*(?:https?:)?\/\/[^)]*\)/gi, 'none')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/behavior\s*:[^;}]*/gi, '')
    .replace(/-moz-binding\s*:[^;}]*/gi, '')
}

/** Returns sanitised markup for an (X)HTML/SVG section of a book. */
export function sanitizeMarkup(text, mime = 'application/xhtml+xml') {
  let doc = new DOMParser().parseFromString(text, mime)
  // Not well-formed XML (common in old books): never hand it over raw. The HTML parser accepts
  // anything, so sanitise that reading of it; the result is serialised back as well-formed markup.
  if (doc.querySelector('parsererror')) doc = new DOMParser().parseFromString(text, 'text/html')

  doc.querySelectorAll(DROP_TAGS).forEach((el) => el.remove())
  doc.querySelectorAll('meta[http-equiv]').forEach((el) => el.remove())

  for (const el of doc.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name)
      } else if (URL_ATTRS.includes(name)) {
        const value = attr.value || ''
        const isLink = el.localName === 'a' || name === 'href'
        // links to other websites stay (they open in a new tab); anything that would LOAD from the net goes
        if (DANGEROUS.test(value) || (!isLink && EXTERNAL.test(value))) el.removeAttribute(attr.name)
      } else if (name === 'style') {
        el.setAttribute(attr.name, sanitizeCss(attr.value))
      }
    }
  }
  doc.querySelectorAll('style').forEach((el) => (el.textContent = sanitizeCss(el.textContent)))
  doc.querySelectorAll('link').forEach((el) => {
    const href = el.getAttribute('href') || ''
    if (!href || EXTERNAL.test(href)) el.remove()
  })

  // The CSP: a <meta> in the head of every section.
  let head = doc.head || doc.querySelector('head')
  if (!head) {
    head = doc.createElementNS(doc.documentElement.namespaceURI, 'head')
    doc.documentElement.prepend(head)
  }
  const meta = doc.createElementNS(doc.documentElement.namespaceURI, 'meta')
  meta.setAttribute('http-equiv', 'Content-Security-Policy')
  meta.setAttribute('content', BOOK_CSP)
  head.prepend(meta)
  return new XMLSerializer().serializeToString(doc)
}

const MARKUP = new Set(['application/xhtml+xml', 'text/html', 'image/svg+xml'])

/**
 * Hooks a foliate EPUB loader: scripts are never loaded, every section/CSS passes through
 * the sanitizer before it becomes a blob URL.
 */
export function guardBook(book) {
  const target = book?.transformTarget
  if (!target) return false
  target.addEventListener('load', (e) => {
    if (e.detail.isScript) e.detail.allow = false
  })
  target.addEventListener('data', (e) => {
    const { type } = e.detail
    if (MARKUP.has(type)) e.detail.data = Promise.resolve(e.detail.data).then((d) => (typeof d === 'string' ? sanitizeMarkup(d, type) : d))
    else if (type === 'text/css') e.detail.data = Promise.resolve(e.detail.data).then((d) => (typeof d === 'string' ? sanitizeCss(d) : d))
  })
  return true
}
