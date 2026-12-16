import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Plus } from 'lucide-react'
import { Spinner } from '../../components/ui/Bits'
import ComposeDialog from '../../components/social/ComposeDialog'
import FeedItem from '../../components/social/FeedItem'
import { feedApi } from '../../lib/social'

const TABS = [
  { key: 'para-ti', label: 'Para ti', sub: 'Lo que otros lectores han hecho público, ordenado por lo que te une a ellos. Cada pieza dice por qué está aquí.' },
  { key: 'siguiendo', label: 'Siguiendo', sub: 'Lo último de las personas que sigues y de tus amigos, de más nuevo a más antiguo.' },
]

/** The Tertulia's front page: two feeds, no generated text, every item explains itself. */
export default function Feed() {
  const [tab, setTab] = useState('para-ti')
  const [compose, setCompose] = useState(false)
  const [state, setState] = useState({ status: 'loading', items: [], next: null })
  const load = useCallback(
    async (offset = 0) => {
      try {
        const r = await feedApi.feed({ tab, offset, limit: 12 })
        setState((s) => ({ status: 'ready', items: offset ? [...s.items, ...r.items] : r.items, next: r.next }))
      } catch (err) {
        setState({ status: 'error', items: [], next: null, error: err.message })
      }
    },
    [tab],
  )
  useEffect(() => {
    setState({ status: 'loading', items: [], next: null })
    load(0)
  }, [load])
  const current = TABS.find((t) => t.key === tab)
  const gone = (pub) => setState((s) => ({ ...s, items: s.items.filter((i) => i.id !== pub.id) }))

  return (
    <div>
      <header className="mb-6">
        <p className="kicker mb-3">Tertulia</p>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-display text-[2.4rem] leading-[1] font-light md:text-[3.4rem]">
            Lo que se <em className="display-wonk">lee y se escribe</em>
          </h1>
          <button className="btn btn-primary" onClick={() => setCompose(true)}>
            <Plus size={15} /> Nueva publicación
          </button>
        </div>
        <div className="mt-5 flex gap-1.5" role="tablist" aria-label="Feed">
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} className="chip" data-active={tab === t.key} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
        <p className="mt-3 max-w-2xl text-sm text-ink-3">{current.sub}</p>
      </header>
      <ComposeDialog open={compose} onClose={() => setCompose(false)} onPublished={() => load(0)} />
      {state.status === 'loading' ? (
        <Spinner />
      ) : state.status === 'error' ? (
        <p className="text-ink-2">{state.error}</p>
      ) : !state.items.length ? (
        <div className="rounded-2xl border border-dashed border-line-strong p-8 text-center text-ink-2">
          {tab === 'siguiendo' ? (
            <>
              <p className="font-display text-2xl">Aún no hay nada de a quien sigues</p>
              <p className="mt-2 text-sm">Sigue a lectores y poetas para llenar esta pestaña.</p>
              <Link to="/lectores" className="btn btn-primary mt-5">
                Encontrar lectores
              </Link>
            </>
          ) : (
            <>
              <p className="font-display text-2xl">Todavía no hay publicaciones abiertas</p>
              <p className="mt-2 text-sm">Cuando alguien publique para todos —o tú— aparecerá aquí.</p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="grid items-start gap-x-6 gap-y-8 md:grid-cols-2 xl:grid-cols-3">
            {state.items.map((p) => (
              <FeedItem key={p.id} pub={p} onGone={gone} />
            ))}
          </div>
          {state.next != null && (
            <div className="mt-8 text-center">
              <button className="btn" onClick={() => load(state.next)}>
                Cargar más
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
