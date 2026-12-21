import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../lib/api'
import { societiesApi } from '../../lib/societies/api'
import { usePoetry } from '../../store/usePoetry'
import { fold } from './BookPicker'
import Combo from './Combo'

const poemPath = (id) => `/poesia/poema/${encodeURIComponent(id)}`
const LONG_LINES = 14
const LONG_CHARS = 700

/** The text of a shared card: a long one stays folded until asked, never cut for good. */
export function PieceBody({ text, meta }) {
  const [all, setAll] = useState(false)
  const lines = (text || '').split('\n')
  const long = lines.length > LONG_LINES || text.length > LONG_CHARS
  const shown = !long || all ? text : lines.slice(0, LONG_LINES).join('\n').slice(0, LONG_CHARS)
  return (
    <>
      <p className="soc-note-body">{shown}{long && !all ? '…' : ''}</p>
      {long && <button type="button" className="soc-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Plegar' : 'Leer completo'}</button>}
      {meta?.comment && <p className="soc-note-meta soc-comment">{meta.comment}</p>}
      {meta?.poemId && <p className="soc-note-meta"><Link to={poemPath(meta.poemId)}>Ver en Poesía</Link></p>}
    </>
  )
}

/**
 * A poem chosen from the Poesía section or from the member's own writings. It cannot be edited here: the server
 * loads the text again from its id, so what arrives is exactly what is stored.
 * `value`: {poemId | writingId, lines?, comment?}; with `verse` the member picks lines.
 */
export default function PoemPicker({ societyId, verse, value, onChange }) {
  const saved = usePoetry((s) => s.items)
  const status = usePoetry((s) => s.status)
  const load = usePoetry((s) => s.load)
  const [query, setQuery] = useState('')
  const [own, setOwn] = useState([])
  const [found, setFound] = useState([])
  const [online, setOnline] = useState([])
  const [shown, setShown] = useState(null) // {title, author, text}
  const [problem, setProblem] = useState(null)

  useEffect(() => { if (status === 'idle') load() }, [status, load])
  useEffect(() => {
    const q = query.trim()
    const abort = new AbortController()
    const timer = setTimeout(() => {
      societiesApi.myWritings(societyId, q).then(setOwn).catch(() => setOwn([]))
      setOnline([])
      if (q.length < 3) return setFound([])
      // the poems the app already knows answer at once; Wikisource, as the Poesía search does, a moment later
      const search = (source, set) => api.get('/poetry/search', { source, q, limit: 12 }, { signal: abort.signal }).then((r) => set(r?.items || [])).catch(() => {})
      search('index', setFound)
      search('wikisource', setOnline)
    }, 500)
    return () => { clearTimeout(timer); abort.abort() }
  }, [query, societyId])
  useEffect(() => { if (!value) setShown(null) }, [value])

  const q = fold(query.trim())
  const mySaved = saved
    .filter((i) => !q || fold(`${i.title} ${i.author?.name || ''} ${i.text || i.firstLine || ''}`).includes(q))
    .sort((a, b) => Number(!!b.isFavorite) - Number(!!a.isFavorite))
    .slice(0, 8)
  const options = [
    ...mySaved.map((i) => ({ key: `s${i.pid}`, group: 'Tus guardados', title: i.title, author: i.author?.name, first: i.firstLine, ref: { poemId: i.pid } })),
    ...own.map((w) => ({ key: `w${w.id}`, group: 'Tus escritos', title: w.title || 'Sin título', first: w.firstLine, ref: { writingId: w.id } })),
    ...[...found, ...online.filter((p) => !found.some((f) => f.id === p.id))].filter((p) => !mySaved.some((i) => i.pid === p.id)).map((p) => ({ key: `p${p.id}`, group: 'En la sección de poesía', title: p.title, author: p.author?.name, first: Array.isArray(p.preview) ? p.preview[0] : String(p.preview || '').split('\n')[0], ref: { poemId: p.id } })),
  ]

  const pick = async (o) => {
    setProblem(null)
    try {
      let poem
      if (o.ref.writingId) {
        const w = await societiesApi.myWriting(societyId, o.ref.writingId)
        poem = { title: w.title || 'Sin título', author: 'Tu escrito', text: w.text }
      } else {
        const p = await api.get(`/poetry/poems/${encodeURIComponent(o.ref.poemId)}`)
        if (!p.lines) return setProblem('Ese poema está protegido: solo puede leerse en su fuente.')
        poem = { title: p.title, author: p.author?.name, text: p.lines.join('\n') }
      }
      setShown(poem)
      setQuery('')
      onChange(verse ? { ...o.ref, lines: [] } : o.ref)
    } catch (e) {
      setProblem(e.message)
    }
  }

  if (value && shown) {
    const toggle = (i) => onChange({ ...value, lines: value.lines.includes(i) ? value.lines.filter((n) => n !== i) : [...value.lines, i] })
    return (
      <div className="soc-picker">
        <div className="soc-poem">
          <div className="soc-poem-head">
            <span><strong>{shown.title}</strong>{shown.author && <small>{shown.author}</small>}</span>
            <button type="button" className="soc-btn is-ghost" onClick={() => { setShown(null); onChange(null) }}>Cambiar</button>
          </div>
          {verse ? (
            <>
              <small>Toca los versos que quieras compartir.</small>
              <div className="soc-lines" role="group" aria-label="Versos del poema">
                {shown.text.split('\n').map((line, i) => (line.trim()
                  ? <button key={i} type="button" className="soc-line" aria-pressed={!!value.lines?.includes(i)} onClick={() => toggle(i)}>{line}</button>
                  : <span key={i} className="soc-line-gap" />))}
              </div>
            </>
          ) : <pre className="soc-poem-text">{shown.text}</pre>}
          <textarea className="soc-textarea" aria-label="Tu comentario" placeholder="Tu comentario (opcional)" maxLength={1000}
            value={value.comment || ''} onChange={(e) => onChange({ ...value, comment: e.target.value })} />
        </div>
      </div>
    )
  }
  return (
    <div className="soc-picker">
      <Combo label="Buscar un poema" placeholder="Título, autor o un verso" query={query} onQuery={setQuery} options={options} onPick={pick}
        empty={q.length >= 3 ? 'No lo encuentro' : 'Escribe para buscar en Poesía'}>
        {(o) => <span><strong>{o.title}</strong>{o.author && <small>{o.author}</small>}{o.first && <small><em>{o.first}</em></small>}</span>}
      </Combo>
      {problem && <p className="soc-error" role="alert">{problem}</p>}
    </div>
  )
}
