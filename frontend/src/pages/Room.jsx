import { useEffect, useMemo } from 'react'
import Room from '../components/room/Room'
import { roomObjects } from '../lib/room'
import { useStore } from '../store/useStore'
import { useStudio } from '../store/useStudio'

/** Inicio: la habitación. Cada objeto abre una sección real (ver lib/room.js). */
export default function RoomPage() {
  const social = useStore((s) => s.authRequired)
  const status = useStudio((s) => s.status)
  const load = useStudio((s) => s.load)
  const firstBook = useStudio((s) => s.categories[0]?.id ?? null)

  // The corkboard opens the Atlas of the first book, so the Studio's books are needed (quietly, once).
  useEffect(() => {
    if (status === 'idle') load({ quiet: true })
  }, [status, load])

  const objects = useMemo(() => roomObjects({ social: !!social, atlasBookId: firstBook }), [social, firstBook])
  return <Room objects={objects} />
}
