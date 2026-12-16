import { useLocation } from 'react-router'
import './pareja.css'
import Meadow from './Meadow'
import Nav, { TopBar } from './Nav'

/** The universe's frame: the meadow behind (veiled inside the spaces), the five objects beside (or below), the space in the middle. */
export function ParejaFrame({ children, veiled = false }) {
  return (
    <div className="pareja-root">
      <Meadow veiled={veiled} />
      {children}
    </div>
  )
}

export default function ParejaShell({ data, children }) {
  const { pathname } = useLocation()
  const atEntrance = /^\/tertulia\/pareja\/?$/.test(pathname)
  return (
    <ParejaFrame veiled={!atEntrance}>
      <Nav summary={data?.summary} />
      <TopBar partner={data?.couple?.partner} />
      <main className="pareja-main">{children}</main>
    </ParejaFrame>
  )
}
