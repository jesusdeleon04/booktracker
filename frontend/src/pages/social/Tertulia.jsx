import { useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { Bell, BookHeart, BookOpen, Feather, Gift, Mail, Mailbox, Newspaper, Shield, UserRound, Users } from 'lucide-react'
import { useSocial } from '../../store/useSocial'

const TABS = [
  { to: '/tertulia', end: true, label: 'Oficina', icon: Mailbox },
  { to: '/tertulia/feed', label: 'Para ti', icon: Newspaper },
  { to: '/tertulia/correspondencia', label: 'Correspondencia', icon: Mail, badge: 'letters' },
  { to: '/tertulia/obsequios', label: 'Obsequios', icon: Gift },
  { to: '/tertulia/escritos', label: 'Escritos', icon: Feather },
  { to: '/tertulia/libros', label: 'Libros', icon: BookOpen },
  { to: '/tertulia/pareja', label: 'Eros', icon: BookHeart },
  { to: '/tertulia/sociedades', label: 'Sociedades', icon: Shield },
  { to: '/tertulia/amigos', label: 'Amigos', icon: Users, badge: 'requests' },
  { to: '/lectores', label: 'Lectores', icon: Users },
  { to: '/tertulia/avisos', label: 'Avisos', icon: Bell, badge: 'notifications' },
  { to: '/tertulia/ficha', label: 'Editar perfil', icon: UserRound },
]

/** The Tertulia: opens in the post office (its objects are the menu); inside a section, the tabs. */
export default function Tertulia() {
  const summary = useSocial((s) => s.summary)
  const tabs = summary.username ? [...TABS.slice(0, 2), { to: `/tertulia/lector/${summary.username}`, label: 'Mi perfil', icon: UserRound }, ...TABS.slice(2)] : TABS
  const startPolling = useSocial((s) => s.startPolling)
  useEffect(() => startPolling(), [startPolling])
  const office = useLocation().pathname.replace(/\/+$/, '') === '/tertulia'
  return (
    <div>
      {!office && (
      <nav className="no-scrollbar -mx-4 mb-8 flex gap-1 overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0" aria-label="Tertulia">
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) =>
              `relative flex shrink-0 items-center gap-2 px-3 py-3 text-sm font-medium transition ${isActive ? 'text-ink' : 'text-ink-3 hover:text-ink-2'}`
            }
          >
            {({ isActive }) => (
              <>
                <t.icon size={15} />
                {t.label}
                {t.badge && summary[t.badge] > 0 && (
                  <span className="rounded-full bg-accent px-1.5 font-mono text-[10px] leading-4 text-accent-ink">{summary[t.badge]}</span>
                )}
                {isActive && <span className="absolute inset-x-3 -bottom-px h-[2px] bg-accent" />}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      )}
      <Outlet />
    </div>
  )
}
