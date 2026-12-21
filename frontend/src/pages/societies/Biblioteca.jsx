import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Plus } from 'lucide-react'
import { societiesApi } from '../../lib/societies/api'
import { BookCover } from './BookPicker'
import { Head, useSociety } from './shared'

/** Biblioteca compartida: un libro de pie por cada título que alguien trajo a la sociedad. */
export default function Biblioteca() {
  const { society, base } = useSociety()
  const [books, setBooks] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { societiesApi.library(society.id).then(setBooks).catch((e) => setError(e.message)) }, [society.id])
  const notes = (books || []).reduce((n, b) => n + b.entries, 0)
  return (
    <main className="soc-wrap">
      <Head title="Biblioteca compartida">Los libros que la sociedad trae a la mesa.</Head>
      <div className="soc-row soc-center">
        <Link to={`${base}/escribir?tipo=book`} className="soc-btn is-wax"><Plus size={16} /> Agregar libro a la sociedad</Link>
      </div>
      {error && <p className="soc-error">{error}</p>}
      {books && books.length === 0 && <div className="soc-empty"><p>La estantería está vacía. Trae el primer libro.</p></div>}
      {books && books.length > 0 && (
        <>
          <ul className="soc-shelf">
            {books.map((b) => (
              <li key={`${b.title}|${b.author}`}>
                <BookCover url={b.coverUrl} className="soc-tome"><strong>{b.title}</strong>{b.author && <span>{b.author}</span>}</BookCover>
                <div className="soc-parch soc-tag">
                  {b.coverUrl && <strong>{b.title}</strong>}
                  <span className="soc-label">{b.entries} {b.entries === 1 ? 'anotación' : 'anotaciones'} · {b.by.join(', ')}</span>
                  <Link to={`${base}/corrillo?tema=${b.topicId}`} className="soc-link">Abrir discusión</Link>
                </div>
              </li>
            ))}
          </ul>
          <dl className="soc-wood soc-counts" aria-label="Nuestra estantería">
            <dt>Libros en la mesa</dt><dd>{books.length}</dd>
            <dt>Anotaciones</dt><dd>{notes}</dd>
          </dl>
        </>
      )}
    </main>
  )
}
