// The only place pdf.js is configured, so every PDF is opened with the same safe options:
// no eval (CVE-2024-4367 class of bugs), no embedded JavaScript, and a worker bundled with the app.
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export { pdfjs }

/** `source` is { url, httpHeaders } (Range requests, large files) or { data }. */
export async function openPdf(source) {
  const task = pdfjs.getDocument({
    ...source,
    isEvalSupported: false,
    enableScripting: false,
    enableXfa: false,
    disableAutoFetch: true,
    stopAtErrors: false,
  })
  const doc = await task.promise
  // the loading task owns the worker: expose a single destroy() that always frees it
  doc.destroy = () => task.destroy()
  return doc
}
