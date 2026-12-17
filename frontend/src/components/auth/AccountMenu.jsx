import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { ArrowLeftRight, LogOut, UserRound } from 'lucide-react'
import { AuthDialog } from '../poetry/AuthPanel'
import { usePoetry } from '../../store/usePoetry'
import { useStore } from '../../store/useStore'
import { auth as copy } from '../../lib/copy'

/** "Switch account" opens the login dialog without signing out first: cancelling keeps the current session. */
function useAccount() {
  const email = usePoetry((s) => s.auth.user?.email)
  const signOut = usePoetry((s) => s.signOut)
  const toast = useStore((s) => s.toast)
  const [switching, setSwitching] = useState(false)
  const leave = () => signOut().catch((e) => toast(e.message, { tone: 'error' }))
  const dialog = <AuthDialog open={switching} onClose={() => setSwitching(false)} />
  return { email, leave, openSwitch: () => setSwitching(true), dialog }
}

const itemClass = 'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-ink-2 transition hover:bg-surface-2 hover:text-ink'

const avatarClass = (active) =>
  `grid h-10 w-10 place-items-center rounded-full border font-display text-lg transition ${active ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong bg-surface hover:border-ink-3'}`

/** Header avatar. Without accounts (local use) it is just the link to the profile, as before. */
export function AvatarMenu() {
  const social = useStore((s) => s.authRequired)
  const name = useStore((s) => s.profile?.displayName)
  const initial = (name || 'L').trim()[0]?.toUpperCase()
  const { pathname } = useLocation()
  const { email, leave, openSwitch, dialog } = useAccount()
  const [open, setOpen] = useState(false)
  const root = useRef(null)

  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => !root.current?.contains(e.target) && setOpen(false)
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!social)
    return (
      <NavLink to="/perfil" className={({ isActive }) => avatarClass(isActive)} aria-label={copy.account.profile} title={copy.account.profile}>
        {initial}
      </NavLink>
    )

  const pick = (action) => () => {
    setOpen(false)
    action()
  }

  return (
    <div ref={root} className="relative">
      <button type="button" className={avatarClass(pathname === '/perfil')} onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={copy.account.menu} title={copy.account.menu}>
        {initial}
      </button>
      {open && (
        <div className="absolute top-12 right-0 z-50 w-64 rounded-2xl border border-line bg-surface p-2 shadow-[var(--shadow-pop)]">
          <div className="border-b border-line px-3 pt-1.5 pb-3">
            <p className="truncate font-display text-lg">{name}</p>
            {email && <p className="truncate text-xs text-ink-3">{email}</p>}
          </div>
          <Link to="/perfil" className={`mt-1 ${itemClass}`} onClick={() => setOpen(false)}>
            <UserRound size={16} /> {copy.account.profile}
          </Link>
          <button type="button" className={itemClass} onClick={pick(openSwitch)}>
            <ArrowLeftRight size={16} /> {copy.account.switchAccount}
          </button>
          <button type="button" className={itemClass} onClick={pick(leave)}>
            <LogOut size={16} /> {copy.account.logOut}
          </button>
        </div>
      )}
      {dialog}
    </div>
  )
}

/** The same two actions, in plain sight on the profile page. */
export function AccountPanel({ className = '' }) {
  const social = useStore((s) => s.authRequired)
  const { email, leave, openSwitch, dialog } = useAccount()
  if (!social) return null
  return (
    <section className={`flex flex-wrap items-center gap-3 rounded-[22px] border border-line bg-surface/60 px-5 py-4 ${className}`}>
      <UserRound size={17} className="text-accent" />
      <p className="min-w-0 flex-1 text-sm break-words text-ink-2">{email ? copy.account.signedInAs(email) : copy.account.title}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-sm" onClick={openSwitch}>
          <ArrowLeftRight size={14} /> {copy.account.switchAccount}
        </button>
        <button type="button" className="btn btn-sm" onClick={leave}>
          <LogOut size={14} /> {copy.account.logOut}
        </button>
      </div>
      {dialog}
    </section>
  )
}
