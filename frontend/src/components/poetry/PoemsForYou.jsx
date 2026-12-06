import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { motion } from 'motion/react'
import { Feather } from 'lucide-react'
import { SectionHead } from '../ui/Bits'
import { RightsBadge, Skeleton, useJurisdiction } from './PoetryBits'
import { poemPath } from '../../lib/poetry'
import { api } from '../../lib/api'
import { flushSignals, trackSeen, track } from '../../lib/signals'
import { useImpression } from '../../hooks/useSignals'
import { usePoetry } from '../../store/usePoetry'
import { useStore } from '../../store/useStore'
import { poetry as copy } from '../../lib/copy'

function PoemSuggestion({ poem, shelf, index }) {
  const ref = useImpression(`${shelf}|${poem.id}`, () =>
    track({ type: 'poem', kind: 'impression', key: poem.id, shelf, item: { title: poem.title, author: poem.author?.name || '' } }),
  )
  return (
    <motion.div ref={ref} layout="position" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 8) * 0.04 }} className="w-[16rem] shrink-0 snap-start">
      <Link
        to={poemPath(poem.id)}
        onClick={() => trackSeen(`open|${shelf}|${poem.id}`, () => track({ type: 'poem', kind: 'open', key: poem.id, shelf }))}
        className="group flex h-full flex-col rounded-2xl border border-line bg-surface/60 p-4 transition hover:-translate-y-0.5 hover:border-line-strong"
      >
        <p className="font-display text-xl leading-tight line-clamp-2 group-hover:text-dusk">{poem.title}</p>
        <p className="mt-1 truncate font-serif text-sm text-ink-2 italic">{poem.author?.name}</p>
        <p className="mt-3 flex flex-1 gap-1.5 text-ink-2">
          <Feather size={13} className="mt-[3px] shrink-0 text-dusk" />
          <span className="font-hand text-[17px] leading-[1.15]">{poem.reasons[0]}</span>
        </p>
        <p className="mt-3 font-mono text-[11px] text-ink-3">
          <RightsBadge rights={poem.rights} short />
        </p>
      </Link>
    </motion.div>
  )
}

function Shelf({ title, subtitle, items, shelf }) {
  if (!items.length) return null
  return (
    <section className="mb-12">
      <SectionHead title={title} subtitle={subtitle} />
      <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2">
        {items.map((poem, i) => (
          <PoemSuggestion key={poem.id} poem={poem} shelf={shelf} index={i} />
        ))}
      </div>
    </section>
  )
}

/** «Poemas para ti» y «Porque guardaste…». The poem of the day is not personal and lives elsewhere. */
export default function PoemsForYou() {
  const [j] = useJurisdiction()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const signals = useStore((s) => s.insights?.taste?.signals || 0)
  // Recompute when the collection changes (saved, favourite, removed).
  const collection = usePoetry((s) => s.items.map((i) => `${i.pid}${i.isFavorite ? '*' : ''}`).join('|'))

  useEffect(() => {
    let alive = true
    const timer = setTimeout(async () => {
      try {
        await flushSignals()
        const next = await api.get('/recommend/poems', { j })
        if (alive) setData(next)
      } catch {
        /* the rest of the library stays as it was */
      } finally {
        if (alive) setLoading(false)
      }
    }, 500)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [j, collection])

  if (loading && !data)
    return signals ? (
      <div className="mb-12 flex gap-3 overflow-hidden">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-44 w-[16rem] shrink-0 rounded-2xl" />
        ))}
      </div>
    ) : null
  if (!data) return null
  return (
    <>
      <Shelf title={data.forYou.title} subtitle={copy.forYouSub} items={data.forYou.items} shelf="poems" />
      {data.because && <Shelf title={data.because.title} subtitle={copy.becauseSub} items={data.because.items} shelf="poems-because" />}
    </>
  )
}
