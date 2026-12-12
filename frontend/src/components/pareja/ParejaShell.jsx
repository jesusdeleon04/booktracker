import './pareja.css'
import Sky from './Sky'
import Nav, { TopBar } from './Nav'

/** The universe's frame: the sky behind, the five stars beside (or below), the space in the middle. */
export function ParejaFrame({ children }) {
  return (
    <div className="pareja-root">
      <Sky />
      {children}
    </div>
  )
}

export default function ParejaShell({ data, children }) {
  return (
    <ParejaFrame>
      <Nav summary={data?.summary} />
      <TopBar partner={data?.couple?.partner} />
      <main className="pareja-main">{children}</main>
    </ParejaFrame>
  )
}
