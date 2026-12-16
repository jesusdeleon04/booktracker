import { useMemo } from 'react'
import Room from '../../components/room/Room'
import { OFFICE_SCENE, officeObjects } from '../../lib/tertuliaRoom'
import { useSocial } from '../../store/useSocial'

/** La ventana de inicio de la Tertulia: una oficina de correos; cada objeto abre una sección (ver lib/tertuliaRoom.js). */
export default function Office() {
  const username = useSocial((s) => s.summary.username)
  const avatar = useSocial((s) => s.summary.avatar)
  const objects = useMemo(() => officeObjects({ username }), [username])
  return <Room objects={objects} scene={OFFICE_SCENE} photo={avatar || null} />
}
