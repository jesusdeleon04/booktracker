// What the browser checks before sending a book, and what only it can read (PDF title and cover).
// The server never trusts any of this: it judges the bytes again.

// The server's limit (MAX_UPLOAD_MB) arrives with /api/config; 50 until then. On Cloud Run it is 30.
export const DEFAULT_UPLOAD_MB = 50
let limitMb = DEFAULT_UPLOAD_MB
export const ACCEPT = '.epub,.pdf,.mobi,.azw3,.azw,.fb2,application/epub+zip,application/pdf'

const EXT = /\.(epub|pdf|mobi|azw3?|fb2)$/i

/** The largest book (MB) the server accepts. */
export function uploadLimitMb() {
  return limitMb
}

/** Set from /api/config; anything that is not a positive number keeps the default. */
export function setUploadLimitMb(mb) {
  const n = Number(mb)
  limitMb = Number.isFinite(n) && n > 0 ? n : DEFAULT_UPLOAD_MB
}

/** Cheap pre-flight (extension and size) so an obvious mistake never travels. */
export function precheck(file) {
  if (!EXT.test(file.name)) return 'Solo se admiten EPUB, PDF, MOBI/AZW3 y FB2.'
  if (file.size === 0) return 'El archivo está vacío.'
  if (file.size > limitMb * 1024 * 1024) return `Pesa más de ${limitMb} MB, el máximo que admite el servidor.`
  return null
}

export async function isPdf(file) {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer())
  return String.fromCharCode(...head) === '%PDF-'
}

/** Title, author, page count and a first-page thumbnail, read with pdf.js. Best effort. */
export async function pdfMetadata(file) {
  try {
    const { openPdf } = await import('../reading/adapters/pdfjs')
    const doc = await openPdf({ data: new Uint8Array(await file.arrayBuffer()) })
    try {
      const { info } = await doc.getMetadata().catch(() => ({ info: {} }))
      const page = await doc.getPage(1)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: 360 / base.width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvasContext: canvas.getContext('2d'), canvas, viewport, background: '#ffffff' }).promise
      const cover = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.82))
      const title = (info?.Title || '').trim()
      const author = (info?.Author || '').trim()
      return {
        cover,
        meta: {
          title: title && !/^(untitled|microsoft word)/i.test(title) ? title : '',
          authors: author ? [author] : [],
          pageCount: doc.numPages,
        },
      }
    } finally {
      doc.destroy()
    }
  } catch (err) {
    console.warn('[pdfMetadata]', err)
    return { cover: null, meta: {} }
  }
}
