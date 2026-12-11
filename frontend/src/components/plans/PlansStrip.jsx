import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { motion } from 'motion/react'
import { Check } from 'lucide-react'
import { api } from '../../lib/api'
import { plans as copy } from '../../lib/copy'
import { SectionHead } from '../ui/Bits'

/** Planes lectores: una franja en Descubrir, ordenada según el gusto del lector. */
export default function PlansStrip({ version }) {
  const [plans, setPlans] = useState(null)
  const [personal, setPersonal] = useState(false)
  const [mine, setMine] = useState(null) // plans built from this reader's profile (slower: searches the catalog)

  useEffect(() => {
    let alive = true
    api
      .get('/plans')
      .then((d) => alive && (setPlans(d.plans), setPersonal(d.personal)))
      .catch(() => alive && setPlans([]))
    api
      .get('/plans/personal')
      .then((d) => alive && setMine(d.plans))
      .catch(() => alive && setMine([]))
    return () => {
      alive = false
    }
  }, [version])

  if (plans && plans.length === 0) return null

  const matched = plans ? plans.filter((p) => p.matched) : []
  const rest = plans ? plans.filter((p) => !p.matched) : []
  const first = !plans ? [0, 1, 2, 3] : personal && matched.length ? matched : plans

  return (
    <>
      {mine === null || mine.length > 0 ? (
        <section className="mb-16">
          <SectionHead kicker={copy.kicker} title={copy.mine.title} subtitle={copy.mine.sub} />
          <PlanRow items={mine === null ? [0, 1, 2] : mine} />
        </section>
      ) : null}
      <section className="mb-16">
        <SectionHead
          kicker={mine && mine.length ? null : copy.kicker}
          title={personal && matched.length ? copy.forYou.title : copy.title}
          subtitle={personal && matched.length ? copy.forYou.sub : copy.sub}
        />
        <PlanRow items={first} />
      </section>
      {personal && matched.length > 0 && rest.length > 0 && (
        <section className="mb-16">
          <SectionHead title={copy.others.title} subtitle={copy.others.sub} />
          <PlanRow items={rest} />
        </section>
      )}
    </>
  )
}

function PlanRow({ items }) {
  return (
    <div className="shelf-scroll !gap-4">
      {items.map((p, i) =>
        typeof p === 'object' ? (
          <motion.div key={p.key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
            <Link
              to={`/descubrir/plan/${p.key}`}
              className="group relative flex h-56 w-72 flex-col justify-between overflow-hidden rounded-[22px] border border-line p-5 transition hover:-translate-y-1 hover:border-line-strong"
              style={{ background: `radial-gradient(120% 100% at 0% 0%, ${p.color}55, transparent 65%), var(--surface)` }}
            >
              <div className="flex items-start justify-between">
                <span className="text-3xl leading-none opacity-80">{p.emoji}</span>
                {p.inLibrary === p.count && (
                  <span className="chip h-7 gap-1 px-2.5 text-xs">
                    <Check size={12} /> Completo
                  </span>
                )}
              </div>
              <div>
                <p className="font-display text-2xl leading-tight">{p.title}</p>
                <p className="mt-1 text-xs leading-snug text-ink-2">{p.authors.join(' · ')}…</p>
                {p.reason && <p className="font-hand mt-2 text-[17px] leading-[1.15] text-accent">{p.reason}</p>}
                <p className="kicker mt-3">
                  {copy.progress(p.inLibrary, p.count)}
                  {p.perDay ? ` · ${p.perDay} págs. al día` : ''}
                </p>
              </div>
            </Link>
          </motion.div>
        ) : (
          <div key={p} className="shimmer h-56 w-72 shrink-0 rounded-[22px]" />
        ),
      )}
    </div>
  )
}
