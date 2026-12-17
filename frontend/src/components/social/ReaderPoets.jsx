import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Feather } from 'lucide-react'
import { SectionHead, Spinner } from '../ui/Bits'
import { PoetCard } from '../poetry/PoetryBits'
import { FollowPersonButton } from './FollowButtons'
import { socialApi } from '../../lib/social'
import { useStore } from '../../store/useStore'

/** In Poesía: readers with public poems, beside the classics, with follow (only with accounts). */
export default function ReaderPoets() {
  const social = useStore((s) => s.authRequired)
  const [state, setState] = useState({ status: 'loading', poets: [] })

  useEffect(() => {
    if (!social) return
    let live = true
    socialApi
      .poets()
      .then((poets) => live && setState({ status: 'ready', poets }))
      .catch(() => live && setState({ status: 'error', poets: [] }))
    return () => {
      live = false
    }
  }, [social])

  if (!social) return null

  // The follower count moves with the button, without asking the server again.
  const changed = (next) =>
    setState((s) => ({
      ...s,
      poets: s.poets.map((p) =>
        p.id === next.id ? { ...next, followers: p.followers == null ? p.followers : p.followers + (next.following === 'active') - (p.following === 'active') } : p,
      ),
    }))

  return (
    <section className="mb-14" aria-label="Poetas de Lectio">
      <SectionHead
        kicker="Tertulia"
        title="Poetas de Lectio"
        subtitle="Lectores que publican sus poemas, junto a los clásicos."
        action={
          <Link to="/tertulia/lectores" className="btn btn-sm btn-ghost">
            Buscar lectores <ArrowRight size={14} />
          </Link>
        }
      />
      {state.status === 'loading' && <Spinner />}
      {state.status === 'error' && <p className="text-sm text-ink-2">No hemos podido traer los poetas lectores. Vuelve a intentarlo en un momento.</p>}
      {state.status === 'ready' && !state.poets.length && (
        <div className="rounded-2xl border border-dashed border-line-strong p-6 text-center">
          <p className="text-ink-2">Todavía nadie ha publicado un poema. El primero puede ser tuyo.</p>
          <Link to="/estudio" className="btn btn-sm mt-3">
            <Feather size={14} /> Publicar un poema
          </Link>
        </div>
      )}
      {state.poets.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {state.poets.map((p) => (
            <div key={p.id} className="flex flex-col gap-2">
              <PoetCard poet={p} />
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="font-mono text-[11px] text-ink-3">
                  {p.followers == null ? '' : p.followers === 1 ? '1 seguidor' : `${p.followers} seguidores`}
                </span>
                <FollowPersonButton person={p} onChanged={changed} size="sm" />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
