import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { PoemCard, PoetCard, SourceErrors, useJurisdiction } from '../../components/poetry/PoetryBits'
import { SectionHead, Spinner } from '../../components/ui/Bits'
import { poetryApi } from '../../lib/poetry'
import { usePoetry } from '../../store/usePoetry'
import { BookCard } from './PoetryBooks'

/** An editorial anthology: its poems already known, its books and its poets. */
export default function PoetryAnthology() {
  const { key } = useParams()
  const [j] = useJurisdiction()
  const [state, setState] = useState({ status: 'loading' })
  const items = usePoetry((s) => s.items)
  const init = usePoetry((s) => s.init)
  const saved = useMemo(() => new Set(items.map((i) => i.pid)), [items])

  useEffect(() => init(), [init])
  useEffect(() => {
    const ctrl = new AbortController()
    setState({ status: 'loading' })
    poetryApi
      .anthology(key, ctrl.signal)
      .then((a) => setState({ status: 'ready', a }))
      .catch((err) => err.name !== 'AbortError' && setState({ status: 'error', error: err.message }))
    return () => ctrl.abort()
  }, [key, j])

  const a = state.a
  return (
    <div>
      <Link to="/poesia" className="btn btn-ghost btn-sm mb-4 -ml-2">
        <ArrowLeft size={15} /> Antología
      </Link>
      {state.status === 'loading' && (
        <div className="flex items-center gap-2 py-16 text-ink-2">
          <Spinner /> Reuniendo la colección…
        </div>
      )}
      {state.status === 'error' && <SourceErrors errors={[{ message: state.error }]} />}
      {a && (
        <>
          <p className="kicker kicker-dusk mb-2">Colección</p>
          <h1 className="font-display text-[2.3rem] leading-tight font-light md:text-[3.2rem]">{a.title}</h1>
          <p className="mt-2 mb-8 max-w-xl text-ink-2">{a.subtitle}</p>
          <SourceErrors errors={a.errors} />
          {a.poems.length > 0 && (
            <section className="mb-12">
              <SectionHead title="Poemas" subtitle="Los que ya se han abierto en esta biblioteca; crece a medida que se leen sus libros." />
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {a.poems.map((p, i) => (
                  <PoemCard key={p.id} item={p} index={i} saved={saved.has(p.id)} />
                ))}
              </div>
            </section>
          )}
          {a.books.length > 0 && (
            <section className="mb-12">
              <SectionHead title="Libros para abrir" />
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {a.books.slice(0, 12).map((b) => (
                  <BookCard key={b.id} book={b} />
                ))}
              </div>
            </section>
          )}
          <SectionHead title="Sus poetas" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {a.poets.map((p) => (
              <PoetCard key={p.qid} poet={p} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
