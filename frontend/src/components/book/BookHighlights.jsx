import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Copy } from 'lucide-react'
import { bookFiles } from '../../lib/api'
import { useStore } from '../../store/useStore'
import { COLORS } from '../../reading/RoomPanels'

/** Passages marked in the Sala de lectura, with their notes, next to the book's own notes.
 *  Nothing here leaves the book: copying one into the notes is the reader's own choice. */
export default function BookHighlights({ book }) {
  const updateBook = useStore((s) => s.updateBook)
  const toast = useStore((s) => s.toast)
  const [list, setList] = useState(null)
  useEffect(() => {
    if (!book.file) return setList([])
    bookFiles.highlights(book.id).then(setList).catch(() => setList([]))
  }, [book.id, book.file])

  if (!list?.length) return null
  const copyToNotes = async (h) => {
    const where = [h.chapter, h.page ? `p. ${h.page}` : ''].filter(Boolean).join(', ')
    const block = `«${h.quote}»${where ? ` (${where})` : ''}${h.note ? `\n${h.note}` : ''}`
    await updateBook(book.id, { notes: [book.notes, block].filter(Boolean).join('\n\n') })
    toast('Añadido a tus notas.', { tone: 'success' })
  }
  return (
    <section className="mt-12">
      <div className="mb-4 flex items-baseline justify-between">
        <h3 className="kicker">Subrayados · {list.length}</h3>
        <Link to={`/leer/libro/${book.id}`} className="text-sm text-ink-2 hover:text-ink">
          Abrir en la Sala de lectura
        </Link>
      </div>
      <ul className="grid gap-4 md:grid-cols-2">
        {list.map((h) => (
          <li key={h.id} className="card p-4" style={{ borderLeft: `3px solid ${COLORS[h.color] || COLORS.amber}` }}>
            <p className="font-serif italic">«{h.quote}»</p>
            {h.note && <p className="mt-2 font-hand text-xl leading-tight text-ink-2">{h.note}</p>}
            <div className="mt-3 flex items-center justify-between text-xs text-ink-3">
              <span>{[h.chapter, h.page ? `pág. ${h.page}` : ''].filter(Boolean).join(' · ')}</span>
              <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => copyToNotes(h)}>
                <Copy size={12} /> Copiar a mis notas
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
