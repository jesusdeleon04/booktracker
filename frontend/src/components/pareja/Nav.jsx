import { NavLink, useLocation } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { SHORT, SPACES, T } from '../../lib/pareja/copy'

const BASE = '/tertulia/pareja'

function Star({ filled }) {
  return (
    <svg className="glyph" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 1.5 14.3 9.7 22.5 12 14.3 14.3 12 22.5 9.7 14.3 1.5 12 9.7 9.7Z" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  )
}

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
      <Star filled={active} />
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
        <span className="pareja-line" aria-hidden="true" />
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
