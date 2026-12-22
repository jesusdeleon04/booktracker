import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import Room from '../../components/room/Room'
import { CAVE_GROUPS, CAVE_IMG, CAVE_OBJECTS, caveCards, cavePath } from '../../lib/societies/cave'
import { DayVerse, useSociety } from './shared'

const WIDE = '(min-width: 760px)'

function useWide() {
  const query = () => (typeof window === 'undefined' || !window.matchMedia ? true : window.matchMedia(WIDE).matches)
  const [wide, setWide] = useState(query)
  useEffect(() => {
    if (!window.matchMedia) return undefined
    const mq = window.matchMedia(WIDE)
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return wide
}

/** The cave as a room like the others: the pointed object lights up in its own shape, with sparks. */
function caveScene(name) {
  const label = `La cueva de ${name}: cada objeto abre una pantalla`
  return { img: CAVE_IMG, copy: { sceneLabel: label, groups: CAVE_GROUPS }, className: 'soc-cave-room' }
}

/** La cueva: la portada de la sociedad. Cada objeto es una puerta. */
export default function Cueva() {
  const { society } = useSociety()
  const wide = useWide()
  const to = (o) => cavePath(society.id, o.screen === '' ? 'corrillo' : o.screen)
  const unread = society.unread || 0
  const cardUnread = (o) => (o.id === 'table' ? unread : 0)
  // one zone per contour; only the first of each object is in the keyboard order
  const objects = CAVE_OBJECTS.flatMap((o) => o.polys.map((poly, i) => ({
    id: `${o.id}-${i}`, label: o.label, poly, to: to(o), group: o.group, extra: i > 0 || !!o.hidden,
    hint: cardUnread(o) ? `${o.hint} · ${cardUnread(o)} sin leer` : o.hint,
  })))
  return wide ? (
    <>
      {society.motto && <p className="soc-cave-motto">{society.motto}</p>}
      <Room objects={objects} scene={caveScene(society.name)} head={false} />
      <p className="soc-cave-hint">Toca un objeto de la cueva{unread ? ` · ${unread} mensajes sin leer en el corrillo` : ''}</p>
      <DayVerse verse={society.dayVerse} />
    </>
  ) : (
    <>
      <img className="soc-cave-mobile-img" src={CAVE_IMG.src} alt={`La cueva de ${society.name}`} />
      {society.motto && <p className="soc-muted" style={{ textAlign: 'center', fontStyle: 'italic', margin: '10px 16px 0' }}>{society.motto}</p>}
      <div className="soc-wrap" style={{ paddingTop: 8 }}>
        <DayVerse verse={society.dayVerse} />
        <div className="soc-cards">
          {caveCards().map((o) => (
            <Link key={o.id} to={to(o)} className={`soc-door${o.primary ? ' is-primary' : ''}`}>
              <strong>{o.label}{cardUnread(o) ? ` · ${cardUnread(o)}` : ''}</strong>
              <span>{o.hint}</span>
            </Link>
          ))}
        </div>
      </div>
    </>
  )
}
