// Jumping from the writing machine to a quote in another writing, and back to the exact place (Fase 9).
// The way back lives in this tab only (sessionStorage): caret, scroll and the page it came from.

const KEY = 'atlas-return'

function store() {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

/** Remember where the writer was before jumping away. */
export function saveReturn({ writingId, caret, scroll, path }) {
  store()?.setItem(KEY, JSON.stringify({ writingId, caret, scroll, path }))
}

export function readReturn() {
  try {
    return JSON.parse(store()?.getItem(KEY) || 'null')
  } catch {
    return null
  }
}

export function clearReturn() {
  store()?.removeItem(KEY)
}

/** `?cita=120-158` → { start: 120, end: 158 } (a passage to select on arrival), else null. */
export function parseCita(search) {
  const m = /(?:^|[?&])cita=(\d+)-(\d+)/.exec(search || '')
  if (!m) return null
  const start = Number(m[1])
  const end = Number(m[2])
  return end > start ? { start, end } : null
}

/** Where the editor should put the caret once the text is ready: a quote, the way back, or what it had. */
export function arrival(search, writingId, restored) {
  const cita = parseCita(search)
  if (cita) return { caret: cita.start, end: cita.end, scroll: null, from: 'cita' }
  if (/(?:^|[?&])volver=1/.test(search || '')) {
    const back = readReturn()
    if (back && Number(back.writingId) === Number(writingId)) {
      clearReturn()
      return { caret: back.caret, end: back.caret, scroll: back.scroll, from: 'volver' }
    }
  }
  return { caret: restored, end: restored, scroll: null, from: 'propio' }
}
