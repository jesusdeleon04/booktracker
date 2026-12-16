import { NavLink, useLocation } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { SHORT, SPACES, T } from '../../lib/pareja/copy'
import { OBJECTS } from './Objects'

const BASE = '/tertulia/pareja'

function useCurrent() {
  const { pathname } = useLocation()
  const rest = pathname.slice(BASE.length).replace(/^\//, '').split('/')[0]
  return SPACES.find((s) => s.to === rest)?.key || 'entrada'
}

function Link({ space, badge }) {
  const current = useCurrent()
  const active = current === space.key
  return (
    <NavLink
      to={space.to ? `${BASE}/${space.to}` : BASE}
      end={!space.to}
      className={`pareja-star pareja-star-${space.key}`}
      aria-current={active ? 'page' : undefined}
      aria-label={space.label}
      title={space.label}
    >
      <span className="glyph">{(() => { const Icon = OBJECTS[space.key]; return <Icon size={40} /> })()}</span>
      <span className="name">{SHORT[space.key]}</span>
      {badge > 0 && <span className="badge">{badge}</span>}
    </NavLink>
  )
}

/** Five stars: a rail of 88 px on the desktop, a five-point dock with the Carta in the middle on the phone. */
export default function Nav({ summary }) {
  const badges = { carta: summary?.unreadLetters || 0, laboratorio: summary?.proposals || 0 }
  return (
    <>
      <nav className="pareja-rail" aria-label={T.universe}>
        <div className="pareja-exit">
          <NavLink to="/tertulia" className="btn btn-ghost btn-sm btn-icon" aria-label={`Volver a la ${T.back}`} title={T.back}>
            <ArrowLeft size={16} />
          </NavLink>
        </div>
                {SPACES.map((s) => (
          <Link key={s.key} space={s} badge={badges[s.key]} />
        ))}
      </nav>
      <nav className="pareja-dock" aria-label={T.universe}>
        {SPACES.map((s) => (
          <Link key={s.key} space={s} badge={badges[s.key]} />
        ))}
      </nav>
    </>
  )
}

export function TopBar({ partner }) {
  return (
    <header className="pareja-top">
      <NavLink to="/tertulia" className="btn btn-ghost btn-sm btn-icon" aria-label={`Volver a la ${T.back}`}>
        <ArrowLeft size={16} />
      </NavLink>
      <span className="pareja-title text-xl">{T.universe}</span>
      {partner && <span className="pareja-kicker ml-auto truncate">con {partner.name}</span>}
    </header>
  )
}
