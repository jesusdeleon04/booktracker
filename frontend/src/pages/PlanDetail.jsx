import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, Check, ListPlus } from 'lucide-react'
import { api } from '../lib/api'
import { useStore } from '../store/useStore'
import { plans as copy } from '../lib/copy'
import Cover from '../components/book/Cover'
import { EmptyState } from '../components/ui/Bits'
import NotFound from './NotFound'

export default function PlanDetail() {
  const { key } = useParams()
  const [plan, setPlan] = useState(null)
  const [state, setState] = useState('loading') // loading | ready | missing | error
  const [adding, setAdding] = useState(false)
  const toast = useStore((s) => s.toast)
  const reloadLists = useStore((s) => s.reloadLists)
  const refreshShelves = useStore((s) => s.refreshShelves)

  useEffect(() => {
    let alive = true
    setState('loading')
    api
      .get(`/plans/${key}`)
      .then((d) => alive && (setPlan(d), setState('ready')))
      .catch((e) => alive && setState(e.status === 404 ? 'missing' : 'error'))
    return () => {
      alive = false
    }
  }, [key])

  if (state === 'missing') return <NotFound />

  const add = async () => {
    setAdding(true)
    try {
      const r = await api.post(`/plans/${key}/add`)
      await reloadLists()
      refreshShelves?.()
      toast(copy.addedToast(plan.title, r.added, r.kept), { tone: 'success' })
      const fresh = await api.get(`/plans/${key}`)
      setPlan(fresh)
    } catch (e) {
      toast(e.message, { tone: 'error' })
    } finally {
      setAdding(false)
    }
  }

  const complete = plan && plan.inLibrary === plan.items.length

  return (
    <div>
      <Link to="/descubrir" className="mb-8 inline-flex items-center gap-2 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft size={15} /> {copy.back}
      </Link>

      {state === 'error' && <EmptyState title={copy.loadFailed} />}

      {state === 'loading' && (
        <div>
          <div className="shimmer mb-10 h-56 rounded-[30px]" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="shimmer mb-3 h-28 rounded-2xl" />
          ))}
        </div>
      )}

      {plan && state === 'ready' && (
        <>
          <header
            className="relative mb-10 overflow-hidden rounded-[30px] border border-line p-7 md:p-10"
            style={{ background: `radial-gradient(100% 120% at 0% 0%, ${plan.color}40, transparent 60%), var(--surface)` }}
          >
            <p className="kicker mb-3">{copy.kicker}</p>
            <h1 className="font-display text-[2.4rem] leading-none font-light md:text-[3.6rem]">
              <span className="mr-3 opacity-70">{plan.emoji}</span>
              {plan.title}
            </h1>
            <p className="mt-3 max-w-2xl text-ink-2">{plan.blurb}</p>
            {plan.reason && <p className="font-hand mt-3 text-[21px] leading-tight text-accent">{plan.reason}</p>}
            {plan.schedule && (
              <div className="mt-6 max-w-xl rounded-2xl border border-line bg-surface/70 p-4">
                <p className="font-display text-3xl leading-none">
                  {plan.schedule.perDay} <span className="text-base text-ink-2">páginas al día</span>
                </p>
                <p className="mt-2 text-sm text-ink-2">
                  {plan.schedule.books} libros y unas {plan.schedule.totalPages.toLocaleString('es-ES')} páginas en total, repartidos en {plan.schedule.days} días.
                  Con unos 2 minutos por página, son cerca de {Math.round((plan.schedule.perDay * 2) / 5) * 5} minutos diarios.
                </p>
              </div>
            )}
            <p className="kicker mt-6">{copy.progress(plan.inLibrary, plan.items.length)}</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {complete ? (
                <>
                  <span className="chip h-10 gap-1.5 px-4">
                    <Check size={14} /> {copy.complete}
                  </span>
                  {plan.shelfId && (
                    <Link to={`/biblioteca/listas/${plan.shelfId}`} className="btn btn-ink">
                      {copy.seeList}
                    </Link>
                  )}
                </>
              ) : (
                <>
                  <button className="btn btn-primary" onClick={add} disabled={adding}>
                    <ListPlus size={16} /> {adding ? copy.adding : copy.add}
                  </button>
                  {plan.shelfId && (
                    <Link to={`/biblioteca/listas/${plan.shelfId}`} className="btn">
                      {copy.seeList}
                    </Link>
                  )}
                </>
              )}
            </div>
            {!complete && <p className="mt-4 max-w-xl text-xs text-ink-3">{copy.hint}</p>}
          </header>

          <ol className="space-y-3">
            {plan.items.map((w, i) => (
              <li key={w.title} className="flex gap-4 rounded-2xl border border-line bg-surface p-4 md:gap-6 md:p-5">
                <span className="font-display w-7 shrink-0 pt-1 text-2xl leading-none text-ink-3 md:w-9 md:text-3xl">{i + 1}</span>
                <div className="w-16 shrink-0 md:w-20">
                  <Cover book={{ title: w.title, authors: [w.author], coverUrl: w.coverUrl }} compact />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-xl leading-tight md:text-2xl">{w.title}</p>
                  <p className="mt-0.5 text-sm text-ink-2">
                    {w.author}{w.year ? ` · ${copy.year(w.year)}` : ''}
                    {(w.pages || w.pageCount) ? ` · ${w.pages || w.pageCount} págs.` : ''}
                  </p>
                  {w.fromDay && (
                    <p className="kicker mt-1">
                      {w.fromDay === w.toDay ? `Día ${w.fromDay}` : `Días ${w.fromDay} a ${w.toDay}`}
                    </p>
                  )}
                  <p className="font-hand mt-2 text-[19px] leading-[1.2] text-ink">{w.note}</p>
                  {w.reason && <p className="mt-1 text-xs text-accent">{w.reason}</p>}
                  {w.startHere && (
                    <span className="chip mt-3 mr-2 h-7 px-2.5 text-xs" style={{ borderColor: plan.color }}>
                      {copy.startHere}
                    </span>
                  )}
                  {w.bookId && (
                    <Link to={`/libro/${w.bookId}`} className="chip mt-3 h-7 gap-1 px-2.5 text-xs">
                      <Check size={12} /> {copy.status[w.status] || copy.status.want}
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  )
}
