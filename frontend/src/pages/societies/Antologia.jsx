import { useEffect, useState } from 'react'
import { societiesApi } from '../../lib/societies/api'
import { SEALS } from '../../lib/societies/cave'
import { BookLine } from './BookPicker'
import { Head, shortDate, useSociety } from './shared'

const source = (p) => (p.meta ? [p.meta.title, p.meta.author].filter(Boolean).join(', ') : '')

/** The anthology as a text file: every piece exactly as its author wrote it. */
function anthologyText(name, pieces) {
  const piece = (p) => `${p.body}\n\n— ${p.author}${source(p) ? ` (${source(p)})` : ''}`
  return `${[`Antología de ${name}`, ...pieces.map(piece)].join('\n\n\n* * *\n\n\n')}\n`
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `antologia-${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}.txt`
  a.click()
  URL.revokeObjectURL(url)
}

/** Antología y cuaderno de actas: el tomo de la sociedad, en dos vistas. */
export default function Antologia({ initial = 'pieces' }) {
  const { society } = useSociety()
  const [tab, setTab] = useState(initial)
  const [pieces, setPieces] = useState(null)
  const [events, setEvents] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    societiesApi.anthology(society.id).then(setPieces).catch((e) => setError(e.message))
    societiesApi.events(society.id).then(setEvents).catch((e) => setError(e.message))
  }, [society.id])
  return (
    <main className="soc-wrap">
      <div className="soc-row soc-center soc-noprint" role="group" aria-label="Vistas del tomo">
        <button type="button" className="soc-tab" aria-pressed={tab === 'pieces'} onClick={() => setTab('pieces')}>Antología</button>
        <button type="button" className="soc-tab" aria-pressed={tab === 'actas'} onClick={() => setTab('actas')}>Cuaderno de actas</button>
      </div>
      {tab === 'pieces'
        ? <Head title="Antología">Las piezas que más sellos han recibido, palabra por palabra.</Head>
        : <Head title="Cuaderno de actas">La memoria de la sociedad, del hecho más nuevo al más viejo.</Head>}
      {error && <p className="soc-error">{error}</p>}
      {tab === 'pieces' ? (
        <>
          <div className="soc-book">
            {pieces && pieces.length === 0 && <p className="soc-book-empty">El tomo está en blanco. Cuando una pieza reciba un sello en el corrillo, aparecerá aquí.</p>}
            {(pieces || []).map((p) => (
              <article key={p.id} className="soc-piece">
                <p className="soc-letter-body">{p.body}</p>
                <p className="soc-label">— {p.author}</p>
                <BookLine meta={p.meta} />
                <p className="soc-label">{SEALS.filter((s) => p.seals[s.id]).map((s) => `${s.glyph} ${p.seals[s.id]}`).join('   ')}</p>
              </article>
            ))}
          </div>
          {pieces && pieces.length > 0 && (
            <div className="soc-row soc-center soc-noprint">
              <button type="button" className="soc-btn" onClick={() => download(society.name, anthologyText(society.name, pieces))}>Descargar texto</button>
              <button type="button" className="soc-btn is-ghost" onClick={() => window.print()}>Imprimir o guardar en PDF</button>
            </div>
          )}
        </>
      ) : (
        <div className="soc-book is-single">
          {events && events.length === 0 && <p className="soc-book-empty">Todavía no hay nada anotado.</p>}
          <ol className="soc-acts">
            {(events || []).map((e) => (
              <li key={e.id}><span className="soc-label">{shortDate(e.at)}</span><p>{e.text}</p></li>
            ))}
          </ol>
        </div>
      )}
    </main>
  )
}
