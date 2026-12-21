import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { CAVE_IMG, CAVE_OBJECTS, caveCards, cavePath, polyBox } from '../../lib/societies/cave'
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

const pts = (poly) => poly.map((p) => p.join(',')).join(' ')

/** One object of the picture: a real link (keyboard, touch, focus), lit while pointed at. */
function Spot({ obj, to, hot, onHot, unread }) {
  const navigate = useNavigate()
  const label = `${obj.label}: ${obj.hint}${obj.soon ? ' (pronto)' : ''}${unread ? `, ${unread} sin leer` : ''}`
  return (
    <a
      href={to}
      className={`soc-spot${hot ? ' is-hot' : ''}${obj.soon ? ' is-soon' : ''}`}
      aria-label={label}
      onPointerEnter={() => onHot(obj.id)}
      onPointerLeave={() => onHot((cur) => (cur === obj.id ? null : cur))}
      onFocus={() => onHot(obj.id)}
      onBlur={() => onHot((cur) => (cur === obj.id ? null : cur))}
      onClick={(e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        navigate(to)
      }}
    >
      {obj.polys.map((poly, i) => (
        <polygon key={i} points={pts(poly)} className="soc-poly" />
      ))}
    </a>
  )
}

/** Pantalla 3 · La cueva: la portada de la sociedad. Cada objeto es una puerta. */
export default function Cueva() {
  const { society } = useSociety()
  const wide = useWide()
  const [hotId, setHot] = useState(null)
  const to = (o) => cavePath(society.id, o.screen === '' && !o.soon ? 'corrillo' : o.screen)
  const hot = CAVE_OBJECTS.find((o) => o.id === hotId)
  const box = hot ? polyBox(hot.polys) : null
  const unread = society.unread || 0
  const cardUnread = (o) => (o.id === 'table' ? unread : 0)
  return wide ? (
    <>
    <div className="soc-cave-frame" role="group" aria-label={`La cueva de ${society.name}: cada objeto abre una pantalla`}>
      <img className="soc-cave-img" src={CAVE_IMG.src} alt="" width={CAVE_IMG.w} height={CAVE_IMG.h} draggable="false" />
      {society.motto && <p className="soc-motto">{society.motto}</p>}
      <svg className="soc-cave-svg" viewBox={`0 0 ${CAVE_IMG.w} ${CAVE_IMG.h}`} preserveAspectRatio="none">
        {CAVE_OBJECTS.map((o) => (
          <Spot key={o.id} obj={o} to={to(o)} hot={hotId === o.id} onHot={setHot} unread={cardUnread(o)} />
        ))}
      </svg>
      {hot && box && (
        <div className={`soc-plaque${hot.soon ? ' is-soon' : ''}`} style={{ left: `${((box.x0 + box.x1) / 2 / CAVE_IMG.w) * 100}%`, top: `${Math.max(6, (box.y0 / CAVE_IMG.h) * 100 - 1)}%` }}>
          {hot.label}
          <small>{hot.hint}</small>
        </div>
      )}
      {!hot && <p className="soc-cave-note">Toca un objeto de la cueva{unread ? ` · ${unread} mensajes sin leer en el corrillo` : ''}</p>}
    </div>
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
            <Link key={o.id} to={to(o)} className={`soc-door${o.soon ? ' is-soon' : ''}${o.primary ? ' is-primary' : ''}`}>
              <strong>{o.label}{cardUnread(o) ? ` · ${cardUnread(o)}` : ''}</strong>
              <span>{o.soon ? 'Pronto · ' : ''}{o.hint}</span>
            </Link>
          ))}
        </div>
      </div>
    </>
  )
}
