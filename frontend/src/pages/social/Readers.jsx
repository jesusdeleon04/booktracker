import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Search } from 'lucide-react'
import { SectionHead, Spinner } from '../../components/ui/Bits'
import { PersonLine } from '../../components/social/SocialBits'
import { FollowPersonButton } from '../../components/social/FollowButtons'
import { PoetCard } from '../../components/poetry/PoetryBits'
import { feedApi, socialApi } from '../../lib/social'

function Person({ p, onChange }) {
  return (
    <li className="rounded-2xl border border-line bg-surface/50 p-3">
      <PersonLine person={p} to={p.username ? `/tertulia/lector/${p.username}` : undefined} sub={p.reasons?.length ? p.reasons.join(' · ') : p.affinity?.length ? `Os une: ${p.affinity.join(', ')}` : p.bio}>
        <FollowPersonButton person={p} size="sm" onChanged={onChange} />
      </PersonLine>
    </li>
  )
}

/** «Lectores»: find people by name or by what you share, and meet poets who publish in Lectio. */
export default function Readers() {
  const [q, setQ] = useState('')
  const [found, setFound] = useState(null)
  const [suggested, setSuggested] = useState(null)
  const [poets, setPoets] = useState([])
  useEffect(() => {
    feedApi.suggested().then(setSuggested).catch(() => setSuggested([]))
    socialApi.poets().then(setPoets).catch(() => setPoets([]))
  }, [])
  useEffect(() => {
    const text = q.trim()
    if (text.replace('@', '').length < 2) return setFound(null)
    const ctrl = new AbortController()
    const t = setTimeout(() => socialApi.search(text, ctrl.signal).then(setFound).catch(() => {}), 250)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [q])
  const swap = (list, set) => (p) => set(list.map((x) => (x.id === p.id ? { ...x, ...p } : x)))

  return (
    <div>
      <header className="mb-8">
        <p className="kicker mb-3">Lectores</p>
        <h1 className="font-display text-[2.4rem] leading-[1] font-light md:text-[3.4rem]">
          Gente que <em className="display-wonk">lee como tú</em>
        </h1>
        <p className="mt-3 max-w-xl text-ink-2">Sigue a quien te interese: verás lo que publica para todos. Seguir no es la amistad, y no necesita respuesta.</p>
      </header>
      <div className="relative mb-10 max-w-xl">
        <Search size={15} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3" />
        <input className="field h-11 rounded-full pl-10" type="search" placeholder="Busca por nombre o @usuario" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar lectores" />
      </div>
      {found && (
        <section className="mb-12">
          <SectionHead kicker="Resultados" title="Lectores" />
          {found.length ? (
            <ul className="grid gap-3 md:grid-cols-2">
              {found.map((p) => (
                <Person key={p.id} p={p} onChange={swap(found, setFound)} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-3">No encontramos a nadie con ese nombre.</p>
          )}
        </section>
      )}
      <section className="mb-12">
        <SectionHead kicker="Sugerencias" title="Quizá quieras seguir a…" subtitle="Cada sugerencia dice por qué: gustos en común, gente de tu círculo o poesía publicada. Nunca por lo que no has compartido." />
        {suggested === null ? (
          <Spinner />
        ) : suggested.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {suggested.map((p) => (
              <Person key={p.id} p={p} onChange={swap(suggested, setSuggested)} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-3">Aún no hay sugerencias. Completa tus géneros y autores en tu perfil lector y vuelve más tarde.</p>
        )}
      </section>
      {poets.length > 0 && (
        <section className="mb-12">
          <SectionHead kicker="Poesía" title="Poetas de Lectio" subtitle="Lectores que han publicado poemas para todos." />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {poets.map((p) => (
              <PoetCard key={p.id} poet={p} />
            ))}
          </div>
          <p className="mt-3 text-sm">
            <Link to="/poesia/poetas" className="text-dusk underline">
              Verlos junto a los poetas clásicos
            </Link>
          </p>
        </section>
      )}
    </div>
  )
}
