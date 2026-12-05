import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ArrowLeft, BookOpen, Search } from 'lucide-react'
import { RightsBadge, Skeleton, SourceErrors, useJurisdiction } from '../../components/poetry/PoetryBits'
import { Spinner } from '../../components/ui/Bits'
import { LANG_NAME, bookPath, poetryApi } from '../../lib/poetry'
import { poetry as copy } from '../../lib/copy'

export function BookCard({ book }) {
  return (
    <Link to={bookPath(book.id)} className="group flex h-full flex-col rounded-2xl border border-line bg-surface/60 p-4 transition hover:-translate-y-0.5 hover:border-line-strong">
      <BookOpen size={16} className="mb-2 text-dusk" />
      <p className="font-display text-xl leading-tight line-clamp-3 group-hover:text-dusk">{book.title}</p>
      <p className="mt-1 font-serif text-sm text-ink-2 italic">{book.author.name}</p>
      {book.translator && <p className="text-xs text-ink-3">Traducción de {book.translator}</p>}
      <p className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
        <RightsBadge rights={book.rights} short />
        <span className="font-mono text-[10.5px] text-ink-3 uppercase">{LANG_NAME[book.lang] || book.lang}</span>
      </p>
    </Link>
  )
}

/** The shelf of books of verse that can be read poem by poem. */
export default function PoetryBooks() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') || ''
  const lang = params.get('idioma') ?? 'es'
  const [j] = useJurisdiction()
  const [input, setInput] = useState(q)
  const [state, setState] = useState({ status: 'loading', books: [] })

  useEffect(() => {
    const ctrl = new AbortController()
    setState({ status: 'loading', books: [] })
    poetryApi
      .books({ q, lang }, ctrl.signal)
      .then((d) => setState({ status: 'ready', ...d }))
      .catch((err) => err.name !== 'AbortError' && setState({ status: 'error', books: [], error: err.message }))
    return () => ctrl.abort()
  }, [q, lang, j])

  const set = (patch) => setParams({ q, idioma: lang, ...patch })
  const more = async () => {
    const d = await poetryApi.books({ q, lang, offset: state.next })
    setState((s) => ({ ...s, books: [...s.books, ...d.books], next: d.next }))
  }

  return (
    <div>
      <Link to="/poesia" className="btn btn-ghost btn-sm mb-4 -ml-2">
        <ArrowLeft size={15} /> Antología
      </Link>
      <p className="kicker kicker-dusk mb-2">Biblioteca de poesía</p>
      <h1 className="font-display text-[2.3rem] leading-tight font-light md:text-[3.2rem]">Poemarios completos</h1>
      <p className="mt-2 max-w-xl text-sm text-ink-2">{copy.booksSub}</p>
      <form
        className="relative mt-5 max-w-xl"
        onSubmit={(e) => {
          e.preventDefault()
          set({ q: input.trim() })
        }}
      >
        <Search size={16} className="absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" />
        <input className="field h-11 rounded-full pl-11" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Título o autor…" aria-label="Buscar poemarios" />
      </form>
      <div className="mt-4 mb-8 flex flex-wrap gap-1.5">
        <button className="chip" data-active={!lang} onClick={() => set({ idioma: '' })}>
          Todos
        </button>
        {(state.languages || []).map((l) => (
          <button key={l} className="chip first-letter:uppercase" data-active={lang === l} onClick={() => set({ idioma: l })}>
            {LANG_NAME[l] || l}
          </button>
        ))}
      </div>
      {state.status === 'error' && <SourceErrors errors={[{ message: state.error }]} />}
      {state.status === 'loading' ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-48" />
          ))}
        </div>
      ) : (
        <>
          <p className="mb-3 font-mono text-[11px] text-ink-3">{state.total ?? 0} libros</p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {state.books.map((b) => (
              <BookCard key={b.id} book={b} />
            ))}
          </div>
          {state.next != null && (
            <div className="mt-6 text-center">
              <button className="btn" onClick={more}>
                {state.status === 'more' ? <Spinner size={15} /> : null} Cargar más
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
