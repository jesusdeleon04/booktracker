// Long poems are measured off the main thread: the page keeps answering while the verses are counted.
import { analyzePoem } from './index.js'

self.onmessage = (e) => {
  const { id, text, options } = e.data || {}
  try {
    self.postMessage({ id, result: analyzePoem(text, options) })
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message) })
  }
}
