import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { createDust, createSky, nightness } from './canvas'
import { BookArt, BundleArt, CodeEnvelopeArt, FrameArt, LampArt, LetterArt, MusicBoxArt } from './Things'
import './mesa.css'

const BASE = '/tertulia/pareja'
const SEEN = 'filia-libro-abierto' // primera apertura de la visita: momento pleno; después, breve

// Las puertas. Las de Archivo y Citas cambiarán de destino cuando lleguen sus fases.
const DOORS = [
  { k: 'atado', to: 'archivo', label: 'Atado de cartas, al Archivo', tag: 'Archivo', Art: BundleArt },
  { k: 'marco', to: 'archivo', label: 'Marco de fotos, al Archivo', tag: 'Archivo', Art: FrameArt },
  { k: 'caja', to: 'archivo', label: 'Caja de música, al Archivo', tag: 'Archivo', Art: MusicBoxArt },
  { k: 'libro', to: 'libro', label: 'Abrir Nuestro Libro', tag: 'Nuestro Libro', Art: BookArt },
  { k: 'carta', to: 'carta', label: 'La Carta', tag: 'La Carta', Art: LetterArt },
  { k: 'codigo', to: 'laboratorio', label: 'Sobre con código, a las Citas', tag: 'Las Citas', Art: CodeEnvelopeArt },
]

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

const Casts = () => (
  <>
    <span className="cast c3" aria-hidden="true" />
    <span className="cast c2" aria-hidden="true" />
    <span className="cast c1" aria-hidden="true" />
  </>
)

/** La escena viva: luz, sombras, cielo y polvo en un solo bucle. Quieta con «reducir movimiento». */
function animate(el, sky, dustCanvas, lightEl, dustRef) {
  const still = reducedMotion()
  let paintSky, motes, things, size
  const lamp = { x: 0, y: 0 }
  const aim = { x: 0, y: 0, until: 0 }
  const measure = () => {
    size = { w: el.clientWidth, h: el.clientHeight }
    paintSky = createSky(sky)
    motes = still ? null : createDust(dustCanvas, window.innerWidth < 768 ? 40 : 75)
    dustRef.current = motes
    things = [...el.querySelectorAll('.thing')].map((node) => ({ node, x: node.offsetLeft, y: node.offsetTop, last: '' }))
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
    paintSky(3)
    paint()
  }
  let raf = 0
  let last = performance.now()
  let skyAt = 0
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
    if (now - skyAt > 48) {
      skyAt = now
      paintSky(t, nightness())
    }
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

/** La Mesa: una escena, una lámpara que sigue a la mano, y los objetos como puertas. */
export default function Mesa({ title, lead, note, children }) {
  const navigate = useNavigate()
  const root = useRef(null)
  const skyRef = useRef(null)
  const dustCanvas = useRef(null)
  const light = useRef(null)
  const dust = useRef(null)
  const timer = useRef(null)
  const [opening, setOpening] = useState(null) // null | 'full' | 'brief'
  const [dim, setDim] = useState(false)

  useEffect(() => animate(root.current, skyRef.current, dustCanvas.current, light.current, dust), [])
  useEffect(() => () => clearTimeout(timer.current), [])

  const arrive = () => {
    clearTimeout(timer.current)
    navigate(`${BASE}/libro`, { state: { fromMesa: true } })
  }

  const openBook = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || reducedMotion()) return // enlace normal
    e.preventDefault()
    const brief = remember(SEEN)
    const node = e.currentTarget
    const x = node.offsetLeft
    const y = node.offsetTop
    root.current.style.setProperty('--ox', `${x}px`)
    root.current.style.setProperty('--oy', `${y}px`)
    dust.current?.burst(x + node.offsetWidth * 0.35, y, node.offsetWidth * 0.5)
    setOpening(brief ? 'brief' : 'full')
    timer.current = setTimeout(arrive, brief ? 800 : 2150)
  }

  // Esc vuelve a la mesa; un toque en cualquier sitio salta al libro.
  useEffect(() => {
    if (!opening) return undefined
    const key = (e) => {
      if (e.key !== 'Escape') return
      clearTimeout(timer.current)
      setOpening(null)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [opening])

  const skip = (e) => {
    if (!opening) return
    e.preventDefault()
    e.stopPropagation()
    arrive()
  }

  return (
    <div ref={root} className={`mesa ${opening ? 'is-opening' : ''} ${opening === 'brief' ? 'is-brief' : ''} ${dim ? 'is-dim' : ''}`} onClickCapture={skip}>
      <div className="mesa-stage">
        <div className="mesa-wall" aria-hidden="true">
          <div className="mesa-window"><canvas ref={skyRef} /></div>
        </div>
        <div className="mesa-table" aria-hidden="true" />
        <nav aria-label="La mesa">
          {DOORS.map(({ k, to, label, tag, Art }) => (
            <Link key={k} to={`${BASE}/${to}`} className="thing" data-k={k} aria-label={label} onClick={k === 'libro' ? openBook : undefined}>
              <span className="art"><Art /></span>
              <Casts />
              <span className="tag" aria-hidden="true">{tag}</span>
            </Link>
          ))}
        </nav>
        <button type="button" className="thing" data-k="lampara" aria-pressed={dim} aria-label="Atenuar la lámpara" onClick={() => setDim((d) => !d)}>
          <span className="art"><LampArt /></span>
          <Casts />
          <span className="tag" aria-hidden="true">{dim ? 'Subir la luz' : 'Atenuar'}</span>
        </button>
        <div ref={light} className="mesa-light" aria-hidden="true"><i className="shade" /><i className="warm" /></div>
      </div>
      <canvas ref={dustCanvas} className="mesa-dust" aria-hidden="true" />
      <div className="mesa-title">
        <p>{lead}</p>
        <h1>{title}</h1>
        {note && <p className="hand">{note}</p>}
      </div>
      {children}
      <div className="mesa-fall" aria-hidden="true" />
    </div>
  )
}
