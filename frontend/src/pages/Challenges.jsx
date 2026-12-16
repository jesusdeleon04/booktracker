import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { api } from '../lib/api'
import { useStore } from '../store/useStore'
import { challenges as copy } from '../lib/copy'
import { groupChallenges } from '../lib/challenges'
import ChallengeCard from '../components/challenges/ChallengeCard'
import { RelicDefs } from '../components/challenges/Relics'
import { EmptyState } from '../components/ui/Bits'
import '../components/challenges/santuario.css'

/** Retos de lectura: el tablero. La lectura misma queda limpia; el juego vive solo aquí. */
export default function Challenges() {
  const [data, setData] = useState(null)
  const [state, setState] = useState('loading') // loading | ready | error
  const [busy, setBusy] = useState(false)
  const toast = useStore((s) => s.toast)
  const books = useStore((s) => s.books)

  const load = useCallback(async () => {
    try {
      setData(await api.get('/challenges'))
      setState('ready')
    } catch {
      setState('error')
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const act = async (c, name, arg) => {
    setBusy(true)
    try {
      let next
      if (name === 'unmark') next = await api.del(`/challenges/${c.key}/marks/${arg}`)
      else next = await api.post(`/challenges/${c.key}/${name}`, arg)
      setData((d) => ({ ...d, challenges: d.challenges.map((x) => (x.key === c.key ? next : x)) }))
      const msg =
        next.state === 'done' && c.state !== 'done'
          ? copy.toast.sealed(c.title)
          : { start: copy.toast.started(c.title), pause: copy.toast.paused(c.title), resume: copy.toast.resumed(c.title),
              reset: copy.toast.reset(c.title), mark: copy.toast.marked, unmark: copy.toast.unmarked }[name]
      toast(msg, { tone: 'success' })
      return true
    } catch (e) {
      toast(e.message, { tone: 'error' })
      return false
    } finally {
      setBusy(false)
    }
  }

  const blocks = useMemo(() => (data ? groupChallenges(data.challenges, data.branches) : []), [data])
  const myBooks = useMemo(() => (books || []).map((b) => ({ id: b.id, title: b.title })), [books])

  return (
    <div>
      <Link to="/descubrir" className="mb-8 inline-flex items-center gap-2 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft size={15} /> {copy.back}
      </Link>
      <div className="sx-hall">
        <RelicDefs />
        <div className="sx-meander" aria-hidden="true" />
        <header className="sx-lintel">
          <h1>{copy.title}</h1>
          <p>{copy.sub}</p>
        </header>

      {state === 'error' && <EmptyState title={copy.loadFailed} />}
      {state === 'loading' && (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="shimmer h-44 rounded-2xl" />
          ))}
        </div>
      )}
      {state === 'ready' && blocks.length === 0 && <EmptyState title={copy.empty} />}

      {state === 'ready' &&
        blocks.map((block) => (
          <section key={block.key} className="sx-block" aria-label={copy.blocks[block.key].title}>
            <h2 className="sx-frieze">{copy.blocks[block.key].title}</h2>
            <div className="sx-groups">
              {block.groups.map(({ branch, items }) => (
                <div key={branch.key} className="sx-branch" data-solo={items.length === 1 || undefined}>
                  <p className="sx-branch-name">{branch.title}</p>
                  <div className="sx-court">
                    {items.map((c) => (
                      <ChallengeCard key={c.key} challenge={c} books={myBooks} busy={busy} onAct={act} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
