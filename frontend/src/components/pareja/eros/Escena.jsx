import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { LIGHTS, SCENE, SPOTS, centre, clip, pct } from './spots'
import './escena.css'

const PRESS = 420 // el objeto se hunde y la escena se acerca antes de pasar a la sección
const reducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

/** La Entrada de Eros: el prado bajo el roble, con cada objeto como puerta. */
export default function Escena({ title, lead, note, summary, writable = true, children }) {
  const navigate = useNavigate()
  const view = useRef(null)
  const frame = useRef(null)
  const timer = useRef(null)
  const [pressed, setPressed] = useState(null)
  const [dim, setDim] = useState(false)

  // en el móvil la escena es más ancha que la pantalla: se abre mirando el álbum
  useEffect(() => {
    const el = view.current
    el.scrollLeft = (SCENE.album / SCENE.w) * frame.current.offsetWidth - el.clientWidth / 2
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])

  const open = (spot) => (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0 || reducedMotion()) return // enlace normal
    e.preventDefault()
    const [x, y] = centre(spot.poly)
    frame.current.style.setProperty('--ox', pct(x, SCENE.w))
    frame.current.style.setProperty('--oy', pct(y, SCENE.h))
    setPressed(spot.id)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => navigate(spot.to, { state: { fromMesa: true } }), PRESS)
  }

  // una luz cálida sigue a la mano y los objetos se inclinan hacia ella
  const follow = (e) => {
    if (e.pointerType !== 'mouse' || reducedMotion()) return
    const box = frame.current.getBoundingClientRect()
    const x = (e.clientX - box.left) / box.width
    const y = (e.clientY - box.top) / box.height
    frame.current.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`)
    frame.current.style.setProperty('--my', `${(y * 100).toFixed(1)}%`)
    frame.current.style.setProperty('--tx', (x - 0.5).toFixed(2))
    frame.current.style.setProperty('--ty', (y - 0.5).toFixed(2))
  }

  return (
    <div className={`eros ${dim ? 'is-dim' : ''} ${pressed ? 'is-leaving' : ''}`}>
      <div ref={view} className="eros-view">
        <div ref={frame} className="eros-frame" onPointerMove={follow}>
          <img className="eros-photo" src={SCENE.src} alt="" width={SCENE.w} height={SCENE.h} draggable="false" />
          {LIGHTS.map(([x, y, r], i) => (
            <span key={i} className="eros-light" aria-hidden="true" style={{ left: pct(x, SCENE.w), top: pct(y, SCENE.h), width: pct(r * 2, SCENE.w), animationDelay: `${-i * 0.7}s` }} />
          ))}
          <span className="eros-hand" aria-hidden="true" />
          <nav aria-label="La escena">
            {SPOTS.filter((s) => writable || !s.writes).map((spot) => {
              const count = summary?.[spot.news] || 0
              const [cx, cy] = centre(spot.poly)
              const inner = (
                <>
                  <span className="spot-body" style={{ transformOrigin: `${pct(cx, SCENE.w)} ${pct(cy, SCENE.h)}` }}>
                    <span className="spot-cut" aria-hidden="true" style={{ clipPath: clip(spot.poly) }}>
                      <img src={SCENE.src} alt="" draggable="false" />
                    </span>
                  </span>
                  <span className="spot-hit" aria-hidden="true" style={{ left: pct(cx, SCENE.w), top: pct(cy, SCENE.h) }} />
                  {count > 0 && <i className="spot-news" aria-hidden="true" style={{ left: pct(spot.at[0], SCENE.w), top: pct(spot.at[1], SCENE.h) }} />}
                </>
              )
              const props = { className: `spot ${pressed === spot.id ? 'is-pressed' : ''}`, 'data-spot': spot.id, 'aria-label': count > 0 ? `${spot.label}, hay novedades` : spot.label }
              return spot.toggle
                ? <button key={spot.id} type="button" {...props} aria-pressed={dim} onClick={() => setDim((d) => !d)}>{inner}</button>
                : <Link key={spot.id} {...props} to={spot.to} onClick={open(spot)} draggable="false">{inner}</Link>
            })}
          </nav>
        </div>
      </div>
      <header className="eros-title">
        <p>{lead}</p>
        <h1>{title}</h1>
        {note && <p className="hand">{note}</p>}
      </header>
      {children}
    </div>
  )
}
