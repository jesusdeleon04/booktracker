import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, ExternalLink, RefreshCw } from 'lucide-react'
import { RightsBadge, SourceErrors, useJurisdiction } from '../../components/poetry/PoetryBits'
import { Spinner } from '../../components/ui/Bits'
import { LANG_NAME, authorPath, poemPath, poetryApi } from '../../lib/poetry'

/** One book of verse and its table of contents. */
export default function PoetryBook() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [j] = useJurisdiction()
  const [state, setState] = useState({ status: 'loading' })
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    const ctrl = new AbortController()
    setState({ status: 'loading' })
    poetryApi
      .book(id, ctrl.signal)
      .then((book) => setState({ status: 'ready', book }))
      .catch((err) => err.name !== 'AbortError' && setState({ status: 'error', error: err.message, code: err.status }))
    return () => ctrl.abort()
  }, [id, j, retry])

  if (state.status === 'loading')
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-ink-2">
        <Spinner /> Abriendo el libro y separando sus poemas…
      </div>
    )
  if (state.status === 'error')
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <SourceErrors errors={[{ message: state.error }]} />
        <div className="mt-5 flex justify-center gap-2">
          {state.code !== 404 && (
            <button className="btn" onClick={() => setRetry((r) => r + 1)}>
              <RefreshCw size={15} /> Reintentar
            </button>
          )}
          <button className="btn btn-ghost" onClick={() => navigate('/poesia/libros')}>
            Volver a los poemarios
          </button>
        </div>
      </div>
    )

  const b = state.book
  return (
    <div className="mx-auto max-w-3xl">
      <button className="btn btn-ghost btn-sm mb-4 -ml-2" onClick={() => navigate(-1)}>
        <ArrowLeft size={15} /> Volver
      </button>
      <article className="poem-sheet poem-paper-crema px-6 py-10 md:px-12">
        <header className="text-center">
          <h1 className="poem-title text-[2.2rem] md:text-[2.8rem]">{b.title}</h1>
          <p className="poem-accent mt-2 font-serif text-lg italic">
            {b.author.qid ? <Link to={authorPath(b.author.qid)}>{b.author.name}</Link> : b.author.name}
          </p>
          {b.translator && <p className="poem-meta font-serif text-sm italic">Traducción de {b.translator}</p>}
          <p className="poem-meta mt-1 font-mono text-xs">
            {[b.year, `${b.poems.length} poemas`, LANG_NAME[b.lang] || b.lang].filter(Boolean).join(' · ')}
          </p>
          <div className="poem-ornament my-6 text-[10px]">✦</div>
          {!b.rights.allowsFullText && <p className="mx-auto mb-6 max-w-lg font-serif text-[15px]">{b.rights.explanation}</p>}
        </header>
        <ol>
          {b.poems.map((p, i) => (
            <li key={p.id}>
              <Link to={poemPath(p.id)} className="flex items-baseline gap-3 border-b border-[rgba(60,40,22,0.12)] py-2.5 hover:opacity-70">
                <span className="poem-meta w-8 shrink-0 text-right font-mono text-[11px]">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-[1.08rem]">{p.title}</span>
                  {p.firstLine && p.firstLine !== p.title && <span className="poem-meta block truncate font-serif text-[13px] italic">{p.firstLine}</span>}
                </span>
                <span className="poem-meta shrink-0 font-mono text-[11px]">{p.linecount} v.</span>
              </Link>
            </li>
          ))}
        </ol>
        <footer className="poem-meta mt-8 text-center font-serif text-[13px] italic">
          <RightsBadge rights={b.rights} short />
          <p className="mt-2">
            Fuente:{' '}
            <a href={b.url} target="_blank" rel="noreferrer" className="underline">
              Project Gutenberg, libro n.º {b.id} <ExternalLink size={11} className="inline" />
            </a>
          </p>
          <p className="mt-1">La división en poemas es automática: puede no coincidir exactamente con la edición impresa.</p>
        </footer>
      </article>
    </div>
  )
}
