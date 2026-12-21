import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { societiesApi } from '../../lib/societies/api'
import { SEALS } from '../../lib/societies/cave'
import { Head, useSociety } from './shared'

const LABEL = { poem: 'Poema', quote: 'Cita', book: 'Libro o reseña', verse: 'Verso' }

/** Mesa de lecturas: lo que la sociedad ha compartido, con sus sellos. */
export default function Lecturas() {
  const { society, base } = useSociety()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [topic, setTopic] = useState(0)
  useEffect(() => {
    societiesApi.messages(society.id, { kind: 'reading', limit: 100 }).then((r) => setRows(r.messages.slice().reverse())).catch((e) => setError(e.message))
  }, [society.id])
  const topicName = (id) => society.topics.find((t) => t.id === id)?.name
  const shown = rows ? rows.filter((m) => !topic || m.topicId === topic) : []
  return (
    <main className="soc-wrap">
      <Head title="Mesa de lecturas">Poemas, versos, citas y libros que la sociedad ha puesto sobre la mesa.</Head>
      <div className="soc-row soc-center">
        <Link to={`${base}/escribir`} className="soc-btn is-wax">Compartir una lectura</Link>
      </div>
      <div className="soc-row soc-center" role="group" aria-label="Filtrar por tema" style={{ margin: '14px 0' }}>
        <button type="button" className="soc-tab" aria-pressed={!topic} onClick={() => setTopic(0)}>Todos</button>
        {society.topics.map((t) => <button key={t.id} type="button" className="soc-tab" aria-pressed={topic === t.id} onClick={() => setTopic(t.id)}>{t.name}</button>)}
      </div>
      {error && <p className="soc-error">{error}</p>}
      <div className="soc-wood soc-table">
        {rows && shown.length === 0 && <p className="soc-center">Aún no hay lecturas{topic ? ' en este tema' : ''}. Comparte el primer poema.</p>}
        {shown.map((m) => (
          <article key={m.id} className={`soc-note soc-reading is-${m.kind}`}>
            <div className="soc-note-head"><b>{LABEL[m.kind]}</b><span>{m.author} · {topicName(m.topicId)}</span></div>
            <p className="soc-note-body">{m.body}</p>
            {m.meta && <p className="soc-note-meta">{[m.meta.title, m.meta.author, m.meta.page && `p. ${m.meta.page}`].filter(Boolean).join(' · ')}</p>}
            <div className="soc-note-foot">
              {SEALS.filter((s) => m.seals[s.id]).map((s) => <span key={s.id} className="soc-sealbtn" title={s.hint}>{s.glyph} {m.seals[s.id]}</span>)}
              <Link to={`${base}/corrillo?tema=${m.topicId}`} className="soc-sealbtn is-tool">Comentar en el corrillo</Link>
            </div>
          </article>
        ))}
      </div>
    </main>
  )
}
