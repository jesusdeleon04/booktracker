import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../../lib/api'
import { studioApi } from '../../../lib/studio'
import { excerpt, findAll, replaceAll } from '../../../lib/findReplace'
import { readingOrder } from '../book/BookStrip'
import { ConfirmDialog } from '../../ui/Dialog'
import { useStore } from '../../../store/useStore'
import { find as copy } from '../../../lib/copy'

const SHOWN_PER_CHAPTER = 5

/** Runs `fn` over `items` with at most `n` at a time. */
async function pool(items, n, fn) {
  const out = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i], i)
      }
    }),
  )
  return out
}

/**
 * The search over every chapter of a book. The chapter open on the sheet is searched (and replaced) in the
 * editor's own text, so nothing fights with its autosave; the others are read from the server and, on
 * «Reemplazar todo», each one that changes gets an automatic version first and is then saved.
 */
export default function BookResults({ bookId, writingId, text, query, replacement, opts, flush, onReplaceAll }) {
  const toast = useStore((s) => s.toast)
  const [chapters, setChapters] = useState(null) // [{ writingId, title, content, version }]
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [reload, setReload] = useState(0)
  const live = useRef(true)
  useEffect(() => () => void (live.current = false), [])

  useEffect(() => {
    let alive = true
    setFailed(false)
    ;(async () => {
      try {
        await flush?.()
        const order = readingOrder(await api.get(`/studio/books/${bookId}`))
        const rows = await pool(order, 4, async (c) => {
          if (c.writingId === writingId) return { ...c, content: null }
          const w = await studioApi.get(c.writingId)
          return { writingId: c.writingId, title: w.title || c.title, content: w.content || '', version: w.version }
        })
        if (alive) setChapters(rows)
      } catch {
        if (alive) setFailed(true)
      }
    })()
    return () => {
      alive = false
    }
  }, [bookId, writingId, flush, reload])

  const results = useMemo(() => {
    if (!chapters || !query) return []
    return chapters
      .map((c) => {
        const body = c.writingId === writingId ? text : c.content
        return { ...c, body, matches: findAll(body, query, opts) }
      })
      .filter((c) => c.matches.length)
  }, [chapters, query, opts, text, writingId])

  const total = results.reduce((n, c) => n + c.matches.length, 0)

  const run = async () => {
    setConfirm(false)
    setBusy(true)
    let count = 0
    let changed = 0
    const problems = []
    for (const c of results) {
      const out = replaceAll(c.body, query, replacement, opts)
      if (!out.count) continue
      if (c.writingId === writingId) {
        onReplaceAll(out.text, out.count, { quiet: true }) // the editor keeps its own version first
      } else {
        try {
          await api.post(`/studio/writings/${c.writingId}/snapshots`, { auto: true })
          await studioApi.patch(c.writingId, { content: out.text, baseVersion: c.version })
        } catch {
          problems.push(c.title || '—')
          continue
        }
      }
      count += out.count
      changed += 1
    }
    if (!live.current) return
    setBusy(false)
    if (changed) toast(copy.bookReplaced(count, changed))
    if (problems.length) toast(`No se pudo cambiar: ${problems.join(', ')}. Prueba de nuevo.`, { tone: 'error' })
    setReload((r) => r + 1)
  }

  if (failed) return <p className="fr-note">{copy.failed}</p>
  if (!chapters) return <p className="fr-note">{copy.searching}</p>
  if (!query) return null

  return (
    <div className="fr-book">
      <div className="fr-row">
        <span className="w-8 shrink-0" />
        <p className="fr-note min-w-0 flex-1" role="status" aria-live="polite">
          {copy.bookCount(total, results.length)}
        </p>
        {replacement !== null && (
          <button type="button" className="btn btn-sm" onClick={() => setConfirm(true)} disabled={!total || busy}>
            {copy.replaceAll}
          </button>
        )}
      </div>
      <ol className="fr-list">
        {results.map((c) => (
          <li key={c.writingId}>
            <p className="fr-chapter">
              {c.writingId === writingId ? (
                <span>{c.title || 'Este capítulo'}</span>
              ) : (
                <Link to={`/estudio/libro/${bookId}/escrito/${c.writingId}`}>{c.title || 'Sin título'}</Link>
              )}{' '}
              <span className="text-ink-3">· {c.matches.length}</span>
            </p>
            <ul>
              {c.matches.slice(0, SHOWN_PER_CHAPTER).map((m) => {
                const e = excerpt(c.body, m, 36)
                return (
                  <li key={m.start} className="fr-excerpt">
                    {e.before}
                    <mark>{e.hit}</mark>
                    {e.after}
                  </li>
                )
              })}
              {c.matches.length > SHOWN_PER_CHAPTER && <li className="fr-excerpt text-ink-3">+ {c.matches.length - SHOWN_PER_CHAPTER}</li>}
            </ul>
          </li>
        ))}
      </ol>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={copy.replaceAll}
        message={copy.bookConfirm(total, results.length)}
        confirmLabel={copy.replaceAll}
        onConfirm={run}
      />
    </div>
  )
}
