import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight } from 'lucide-react'
import { SectionHead } from '../ui/Bits'
import PublicationCard from './PublicationCard'
import { feedApi } from '../../lib/social'
import { useStore } from '../../store/useStore'

/** In Descubrir: three pieces from the Tertulia's «Para ti» feed (only with accounts). */
export default function TertuliaStrip() {
  const social = useStore((s) => s.authRequired)
  const [items, setItems] = useState([])
  useEffect(() => {
    if (!social) return
    feedApi.feed({ tab: 'para-ti', limit: 3 }).then((r) => setItems(r.items)).catch(() => setItems([]))
  }, [social])
  if (!social || !items.length) return null
  return (
    <section className="mb-14">
      <SectionHead
        kicker="Tertulia"
        title="Lo que escriben otros lectores"
        subtitle="Textos que sus autores han hecho públicos."
        action={
          <Link to="/tertulia/feed" className="inline-flex items-center gap-1 text-sm text-dusk">
            Ver el feed <ArrowRight size={14} />
          </Link>
        }
      />
      <div className="grid gap-5 md:grid-cols-3">
        {items.map((p) => (
          <PublicationCard key={p.id} pub={p} />
        ))}
      </div>
    </section>
  )
}
