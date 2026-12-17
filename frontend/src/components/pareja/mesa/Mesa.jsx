import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { SPACES } from '../../../lib/pareja/copy'
import { createDust } from './canvas'
import './mesa.css'

const BASE = '/tertulia/pareja'
const SEEN = 'filia-libro-abierto' // primera apertura de la visita: momento pleno; después, breve
const PRESS = 190 // lo que tarda el objeto en hundirse antes de pasar a la sección

// Cada objeto recortado de su fotografía: su proporción y dónde tiene la luz propia (en % de la imagen).
const PIECES = {
  entrada: { w: 518, h: 640, glow: [[76, 26, 46]] },
  libro: { w: 640, h: 471, glow: [[50, 46, 70]] },
  carta: { w: 640, h: 516, glow: [[44, 55, 36]] },
  laboratorio: { w: 640, h: 543, glow: [[73, 42, 30], [60, 56, 56]] },
  archivo: { w: 612, h: 640, glow: [[46, 68, 60]] },
}

const reducedMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

const remember = (key) => {
  try {
    const before = sessionStorage.getItem(key)
    sessionStorage.setItem(key, '1')
    return Boolean(before)
  } catch {
    return false
  }
}

/** El centro de un objeto dentro de la escena. */
const centre = (node, scene) => {
  const r = node.getBoundingClientRect()
  return { x: r.left - scene.left + r.width / 2, y: r.top - scene.top + r.height / 2 }
}

const Casts = () => (
  <>
    <span className="cast c3" aria-hidden="true" />
    <span className="cast c1" aria-hidden="true" />
  </>
)

/** La escena viva: luz, sombras, cielo y polvo en un solo bucle. Quieta con «reducir movimiento». */
function animate(el, dustCanvas, lightEl, dustRef) {
  const still = reducedMotion()
  let motes, things, size
  const lamp = { x: 0, y: 0 }
  const aim = { x: 0, y: 0, until: 0 }
  const measure = () => {
    size = { w: el.clientWidth, h: el.clientHeight }
    motes = still ? null : createDust(dustCanvas, window.innerWidth < 768 ? 40 : 75)
    dustRef.current = motes
    const box = el.getBoundingClientRect()
    things = [...el.querySelectorAll('.thing')].map((node) => ({ node, ...centre(node, box), last: '' }))
  }
  const paint = () => {
    lightEl.style.transform = `translate3d(${lamp.x.toFixed(1)}px, ${lamp.y.toFixed(1)}px, 0)`
    el.style.setProperty('--px', (lamp.x / size.w - 0.5).toFixed(2))
    el.style.setProperty('--py', (lamp.y / size.h - 0.5).toFixed(2))
    for (const th of things) {
      const ux = Math.max(-1, Math.min(1, (th.x - lamp.x) / (size.w * 0.35)))
      const uy = Math.max(-0.6, Math.min(1, (th.y - lamp.y) / (size.h * 0.35)))
      const near = aim.until ? Math.max(0, 1 - Math.hypot(th.x - aim.x, th.y - aim.y) / 190) : 0
      const key = `${ux.toFixed(2)} ${uy.toFixed(2)} ${near.toFixed(2)}`
      if (key === th.last) continue
      th.last = key
      th.node.style.setProperty('--ux', ux.toFixed(2))
      th.node.style.setProperty('--uy', uy.toFixed(2))
      th.node.style.setProperty('--near', near.toFixed(2))
    }
  }
  const settle = () => {
    measure()
    lamp.x = size.w * 0.58
    lamp.y = size.h * 0.62
    paint()
  }
  let raf = 0
  let last = performance.now()
  const tick = (now) => {
    raf = requestAnimationFrame(tick)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const t = now / 1000
    if (now > aim.until) aim.until = 0
    // sin mano cerca, la lámpara se mece sola, muy despacio
    const tx = aim.until ? aim.x : size.w * (0.52 + 0.16 * Math.sin(t / 7))
    const ty = aim.until ? aim.y : size.h * (0.62 + 0.07 * Math.sin(t / 11))
    const k = 1 - Math.exp(-dt * 4)
    lamp.x += (tx - lamp.x) * k
    lamp.y += (ty - lamp.y) * k
    lightEl.style.opacity = (0.965 + 0.035 * Math.sin(t * 1.1) * Math.sin(t * 0.37)).toFixed(3)
    paint()
    motes?.(dt, t, lamp)
  }
  const point = (e) => {
    const box = el.getBoundingClientRect()
    aim.x = e.clientX - box.left
    aim.y = e.clientY - box.top
    aim.until = performance.now() + (e.pointerType === 'mouse' ? 6000 : 2500)
  }
  const visibility = () => {
    cancelAnimationFrame(raf)
    if (!document.hidden && !still) {
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }
  }
  settle()
  if (!still) {
    el.addEventListener('pointermove', point, { passive: true })
    el.addEventListener('pointerdown', point, { passive: true })
    raf = requestAnimationFrame(tick)
  }
  window.addEventListener('resize', settle)
  document.addEventListener('visibilitychange', visibility)
  return () => {
    cancelAnimationFrame(raf)
    el.removeEventListener('pointermove', point)
    el.removeEventListener('pointerdown', point)
    window.removeEventListener('resize', settle)
    document.removeEventListener('visibilitychange', visibility)
  }
}

/** La Mesa: una escena, una luz que sigue a la mano, y cinco objetos sobre sus peanas como puertas. */
export default function Mesa({ title, lead, note, summary, onEntrance, children }) {
  const navigate = useNavigate()
  const root = useRef(null)
  const dustCanvas = useRef(null)
  const light = useRef(null)
  const dust = useRef(null)
  const timer = useRef(null)
  const [opening, setOpening] = useState(null) // null | 'full' | 'brief'
  const [pressed, setPressed] = useState(null)
  const news = { carta: summary?.unreadLetters || 0, laboratorio: summary?.proposals || 0 }

  useEffect(() => animate(root.current, dustCanvas.current, light.current, dust), [])
  useEffect(() => () => clearTimeout(timer.current), [])

  const arrive = (to) => {
    clearTimeout(timer.current)
    navigate(to, { state: { fromMesa: true } })
  }

  const open = (key, to) => (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return // enlace normal
    if (key === 'entrada') {
      e.preventDefault()
      onEntrance?.()
      return
    }
    if (reducedMotion()) return
    e.preventDefault()
    const node = e.currentTarget
    const at = centre(node, root.current.getBoundingClientRect())
    root.current.style.setProperty('--ox', `${at.x}px`)
    root.current.style.setProperty('--oy', `${at.y}px`)
    dust.current?.burst(at.x, at.y, node.offsetWidth * 0.5)
    setPressed(key)
    let wait = PRESS
    if (key === 'libro') {
      const brief = remember(SEEN)
      setOpening(brief ? 'brief' : 'full')
      wait = brief ? 800 : 1700
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => arrive(to), wait)
  }

  // Esc vuelve a la mesa; un toque en cualquier sitio salta al libro.
  useEffect(() => {
    if (!opening) return undefined
    const key = (e) => {
      if (e.key !== 'Escape') return
      clearTimeout(timer.current)
      setOpening(null)
      setPressed(null)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [opening])

  const skip = (e) => {
    if (!opening) return
    e.preventDefault()
    e.stopPropagation()
    arrive(`${BASE}/libro`)
  }

  // el objeto se inclina hacia el cursor
  const lean = (e) => {
    if (e.pointerType !== 'mouse' || reducedMotion()) return
    const box = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--tx', ((e.clientX - box.left) / box.width - 0.5).toFixed(2))
    e.currentTarget.style.setProperty('--ty', ((e.clientY - box.top) / box.height - 0.5).toFixed(2))
  }
  const rest = (e) => {
    e.currentTarget.style.removeProperty('--tx')
    e.currentTarget.style.removeProperty('--ty')
  }

  return (
    <div ref={root} className={`mesa ${opening ? 'is-opening' : ''} ${opening === 'brief' ? 'is-brief' : ''}`} onClickCapture={skip}>
      <div className="mesa-stage">
        <div className="mesa-table" aria-hidden="true" />
        <div className="mesa-title">
          <p>{lead}</p>
          <h1>{title}</h1>
          {note && <p className="hand">{note}</p>}
        </div>
        <nav className="mesa-things" aria-label="La mesa">
          {SPACES.map(({ key, to, label, plate, object }) => {
            const { w, h, glow } = PIECES[key]
            const href = to ? `${BASE}/${to}` : BASE
            return (
              <Link
                key={key}
                to={href}
                className={`thing ${pressed === key ? 'is-pressed' : ''}`}
                data-k={key}
                style={{ '--ratio': w / h }}
                aria-label={news[key] > 0 ? `${label}, hay novedades` : label}
                onClick={open(key, href)}
                onPointerMove={lean}
                onPointerLeave={rest}
                draggable="false"
              >
                <span className="stand">
                  <Casts />
                  <span className="art">
                    <img src={object} alt="" width={w} height={h} draggable="false" />
                    {glow.map(([x, y, size], i) => (
                      <span key={i} className="glow" aria-hidden="true" style={{ left: `${x}%`, top: `${y}%`, width: `${size}%` }} />
                    ))}
                  </span>
                </span>
                <span className="plinth" aria-hidden="true">
                  <span className="brass">{plate}</span>
                </span>
                {news[key] > 0 && <span className="news" aria-hidden="true" />}
              </Link>
            )
          })}
        </nav>
        <div ref={light} className="mesa-light" aria-hidden="true"><i className="shade" /><i className="warm" /></div>
      </div>
      <canvas ref={dustCanvas} className="mesa-dust" aria-hidden="true" />
      {children}
      <div className="mesa-fall" aria-hidden="true" />
    </div>
  )
}
