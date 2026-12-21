import { useCallback, useMemo, useState } from 'react'
import Room from '../../components/room/Room'
import { OFFICE_CANDLE, OFFICE_SCENE, officeObjects } from '../../lib/tertuliaRoom'
import { useSocial } from '../../store/useSocial'
import { useStore } from '../../store/useStore'
import SecretDrawer from '../societies/SecretDrawer'

/** The candle inside the cabinet: faint at rest, livelier while its door (or the wax seal) is pointed at. */
const candle = ({ hotId }) => (
  <ellipse
    className={`office-candle${hotId === 'niche' || hotId === 'seal' ? ' is-hot' : ''}`}
    cx={OFFICE_CANDLE.x} cy={OFFICE_CANDLE.y} rx="30" ry="42" fill="url(#office-candle-light)" aria-hidden="true"
  />
)

/** La ventana de inicio de la Tertulia: una oficina de correos; cada objeto abre una sección (ver lib/tertuliaRoom.js). */
export default function Office() {
  const username = useSocial((s) => s.summary.username)
  const avatar = useSocial((s) => s.summary.avatar)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  // the societies only exist with accounts (App.jsx); without them the cabinet is just part of the picture
  const accounts = useStore((s) => s.authRequired)
  const objects = useMemo(() => officeObjects({ username, onSecret: () => setOpen(true) }).filter((o) => accounts || !o.secret), [username, accounts])
  return (
    <>
      <Room objects={objects} scene={OFFICE_SCENE} photo={avatar || null} layer={accounts ? candle : null} />
      {open && <SecretDrawer onClose={close} />}
    </>
  )
}
