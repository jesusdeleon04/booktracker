import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import ReadingRoom from '../reading/ReadingRoom'
import { authHeaders, bookFiles } from '../lib/api'
import { useStore } from '../store/useStore'
import { room as copy } from '../lib/copy'

const bmKey = (id) => `bt-bookmarks-${id}`
const loadBookmarks = (id) => {
  try {
    return JSON.parse(localStorage.getItem(bmKey(id)) || '[]')
  } catch {
    return []
  }
}

/** /leer/:tipo/:id — picks the adapter for what is being read and wires it to the API.
 *  Permission checks live in the routes this page calls; the room never decides them. */
export default function ReadPage() {
  const { tipo, id } = useParams()
  if (tipo === 'libro') return <ReadBook bookId={Number(id)} />
  return <Missing text="Todavía no se pueden leer así los escritos del Estudio." />
}

function Missing({ text, to = '/biblioteca' }) {
  return (
    <div className="grid min-h-dvh place-items-center p-8 text-center">
      <div>
        <p className="font-display text-2xl">{text}</p>
        <Link to={to} className="btn mt-4">
          {copy.back}
        </Link>
      </div>
    </div>
  )
}

function ReadBook({ bookId }) {
  const navigate = useNavigate()
  const book = useStore((s) => s.books.find((b) => b.id === bookId))
  const theme = useStore((s) => s.profile?.theme) || 'night'
  const setBooks = useStore((s) => s._setBooks)
  const updateBook = useStore((s) => s.updateBook)
  const toast = useStore((s) => s.toast)
  const [adapter, setAdapter] = useState(null)
  const [highlights, setHighlights] = useState([])
  const [bookmarks, setBookmarks] = useState(() => loadBookmarks(bookId))
  const [finishOffer, setFinishOffer] = useState(false)
  const initial = useRef(book?.file?.position || null) // reopen where it was left, once
  const format = book?.file?.format

  // the adapter for this format (its code is only downloaded when someone reads)
  useEffect(() => {
    if (!format) return
    let live = true
    let made = null
    ;(async () => {
      const mod = format === 'pdf' ? await import('../reading/adapters/PdfAdapter') : await import('../reading/adapters/EpubAdapter')
      made = new mod.default()
      if (live) setAdapter(made)
    })()
    return () => {
      live = false
    }
  }, [format, bookId])

  useEffect(() => {
    bookFiles.highlights(bookId).then(setHighlights).catch(() => setHighlights([]))
  }, [bookId])

  const loadSource = useCallback(
    async (signal, onProgress) => {
      if (format === 'pdf') return { url: bookFiles.fileUrl(bookId), headers: await bookFiles.freshAuthHeaders() }
      const blob = await bookFiles.fetchFile(bookId, { signal, onProgress })
      return { blob, name: book?.file?.name || 'libro.epub' }
    },
    [bookId, format, book?.file?.name],
  )

  // ── saving the position: debounced, and once more when leaving ─────────────
  const pending = useRef(null)
  const timer = useRef(null)
  const send = useCallback(
    async (p, keepalive = false) => {
      const body = { locator: p.locator, fraction: p.fraction, page: p.page || undefined }
      if (keepalive) {
        fetch(`/api/books/${bookId}/position`, { method: 'PUT', keepalive: true, headers: { 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(body) }).catch(() => {})
        return
      }
      try {
        const res = await bookFiles.savePosition(bookId, body)
        setBooks(useStore.getState().books.map((b) => (b.id === bookId ? res.book : b)))
        setFinishOffer(!!res.offerFinished)
      } catch {
        /* the next move saves again */
      }
    },
    [bookId, setBooks],
  )
  const onPosition = useCallback(
    (p) => {
      pending.current = p
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        const q = pending.current
        pending.current = null
        if (q) send(q)
      }, 1500)
    },
    [send],
  )
  useEffect(() => {
    const flush = () => {
      clearTimeout(timer.current)
      const q = pending.current
      pending.current = null
      if (q) send(q, true)
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [send])

  const onBookmarks = (list) => {
    setBookmarks(list)
    try {
      localStorage.setItem(bmKey(bookId), JSON.stringify(list))
    } catch {
      /* private mode */
    }
  }

  const create = async (h) => {
    try {
      const made = await bookFiles.addHighlight(bookId, h)
      setHighlights((l) => [...l, made])
      return made
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }
  const update = async (hid, patch) => {
    try {
      const made = await bookFiles.editHighlight(bookId, hid, patch)
      setHighlights((l) => l.map((x) => (x.id === hid ? made : x)))
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }
  const remove = async (hid) => {
    try {
      await bookFiles.removeHighlight(bookId, hid)
      setHighlights((l) => l.filter((x) => x.id !== hid))
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }

  const close = () => navigate(`/libro/${bookId}`)

  if (!book) return <Missing text={copy.notFound} />
  if (!book.file) return <Missing text={copy.noFile} to={`/libro/${bookId}`} />
  if (!adapter) return <div className="min-h-dvh" />

  return (
    <ReadingRoom
      adapter={adapter}
      loadSource={loadSource}
      title={book.title}
      author={(book.authors || []).join(', ')}
      theme={theme}
      initialLocator={initial.current}
      highlights={highlights}
      onHighlightCreate={create}
      onHighlightUpdate={update}
      onHighlightDelete={remove}
      bookmarks={bookmarks}
      onBookmarks={onBookmarks}
      onPosition={onPosition}
      offerFinished={finishOffer && book.status !== 'read'}
      onFinish={async () => {
        await updateBook(bookId, { status: 'read' })
        setFinishOffer(false)
        toast(copy.finishedDone(book.title), { tone: 'success' })
      }}
      onClose={close}
    />
  )
}
