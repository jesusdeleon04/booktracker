import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ROOM_SCENE, polyBox, roomGroups, sparkPoints, thumbStyle } from '../../lib/room'
import './room.css'

const WIDE = '(min-width: 720px)'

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

/** The reader's own photo, once it has really loaded (a broken link never leaves a hole in the picture). */
function usePhoto(src) {
  const [ok, setOk] = useState(null)
  useEffect(() => {
    setOk(null)
    if (!src || typeof Image === 'undefined') return undefined
    let live = true
    const im = new Image()
    im.referrerPolicy = 'no-referrer'
    im.onload = () => live && setOk(src)
    im.onerror = () => live && setOk(null)
    im.src = src
    return () => {
      live = false
    }
  }, [src])
  return ok
}

/** The photo, clipped into the frame of the picture where `scene.photos` says (portrait, certificate oval). */
function Photos({ scene, photo, hotId, objects }) {
  const spots = Object.entries(scene.photos || {}).filter(([id]) => photo && objects.some((o) => o.id === id))
  if (!spots.length) return null
  return (
    <g aria-hidden="true" className="room-photos">
      {spots.map(([id, p]) => {
        const cx = p.x + p.w / 2
        const cy = p.y + p.h / 2
        const clip = p.shape === 'ellipse' ? <ellipse cx={cx} cy={cy} rx={p.w / 2} ry={p.h / 2} /> : <rect x={p.x} y={p.y} width={p.w} height={p.h} rx="2" />
        return (
          <g key={id} className={`room-photo${p.old ? ' is-old' : ''}${hotId === id ? ' is-hot' : ''}`} transform={p.skew ? `translate(${p.x} ${p.y}) skewY(${p.skew}) translate(${-p.x} ${-p.y})` : undefined}>
            <clipPath id={`room-photo-${id}`}>{clip}</clipPath>
            <image href={photo} x={p.x} y={p.y} width={p.w} height={p.h} preserveAspectRatio="xMidYMid slice" clipPath={`url(#room-photo-${id})`} referrerPolicy="no-referrer" />
            {/* soft edge so it sits in the painting like it belongs there */}
            <g clipPath={`url(#room-photo-${id})`}>
              <rect x={p.x} y={p.y} width={p.w} height={p.h} fill="url(#room-photo-shade)" />
            </g>
          </g>
        )
      })}
    </g>
  )
}

/** The warm light a scene may paint over its picture (the office's hidden candle). */
const CandleLight = () => (
  <radialGradient id="office-candle-light">
    <stop offset="0" stopColor="#ffd08a" stopOpacity="0.95" />
    <stop offset="0.45" stopColor="#ff9d3c" stopOpacity="0.45" />
    <stop offset="1" stopColor="#ff9d3c" stopOpacity="0" />
  </radialGradient>
)

const pts = (poly) => poly.map((p) => p.join(',')).join(' ')

/** A zone over an object of the picture: a real link (focus, keyboard, touch), lit and lifted while pointed at.
 *  Objects with `onActivate` instead of `to` are buttons (they act on the page: choose a book, open a drawer…). */
function Spot({ obj, hot, down, onHot, onDown }) {
  const navigate = useNavigate()
  const on = () => onHot(obj.id)
  const off = () => onHot((cur) => (cur === obj.id ? null : cur))
  const common = {
    className: `room-spot${hot ? ' is-hot' : ''}`,
    'aria-label': `${obj.label}: ${obj.hint}`,
    // the extra pieces of an object (one more chair, the other candlestick) are pointed at, not tabbed to
    ...(obj.extra ? { tabIndex: -1, 'aria-hidden': true } : null),
    onPointerEnter: on,
    onPointerLeave: () => {
      off()
      onDown(false)
    },
    onFocus: on,
    onBlur: off,
    onPointerDown: () => onDown(true),
    onPointerUp: () => onDown(false),
  }
  if (!obj.to) {
    return (
      <g
        {...common}
        role="button"
        tabIndex={0}
        aria-pressed={obj.pressed === undefined ? undefined : obj.pressed}
        onClick={() => obj.onActivate?.()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            obj.onActivate?.()
          }
        }}
      >
        <polygon points={pts(obj.poly)} className="room-poly" />
      </g>
    )
  }
  return (
    <a
      href={obj.to}
      {...common}
      onClick={(e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        navigate(obj.to)
      }}
    >
      <polygon points={pts(obj.poly)} className="room-poly" />
    </a>
  )
}

/** Desktop: the picture, with the objects as zones. The pointed object rises, brightens and shows its plaque. */
function Scene({ objects, scene, photo, layer }) {
  const { img: ROOM_IMG, copy: roomCopy } = scene
  const [hotId, setHot] = useState(null)
  const [down, setDown] = useState(false)
  const ref = useRef(null)
  const frame = useRef(0)
  const hot = objects.find((o) => o.id === hotId) || null
  const box = hot ? polyBox(hot.poly) : null

  // A very light parallax of the whole picture; skipped for touch and reduced motion.
  const onMove = (e) => {
    if (e.pointerType === 'touch' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => {
      el.style.setProperty('--px', `${(-x * 10).toFixed(1)}px`)
      el.style.setProperty('--py', `${(-y * 6).toFixed(1)}px`)
      el.style.setProperty('--lx', `${((x + 0.5) * 100).toFixed(1)}%`)
      el.style.setProperty('--ly', `${((y + 0.5) * 100).toFixed(1)}%`)
    })
  }
  const onLeave = () => {
    cancelAnimationFrame(frame.current)
    const el = ref.current
    if (el) ['--px', '--py', '--lx', '--ly'].forEach((k) => el.style.removeProperty(k))
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const sparks = useMemo(() => (hot ? sparkPoints(hot.poly) : []), [hot])
  const cx = box ? box.x + box.w / 2 : 0
  const cy = box ? box.y + box.h / 2 : 0
  const below = box && box.y / ROOM_IMG.h < 0.18 // objects near the ceiling show the plaque underneath

  return (
    <nav ref={ref} className="room-scene" aria-label={roomCopy.sceneLabel} onPointerMove={onMove} onPointerLeave={onLeave}>
      <div className="room-frame" style={{ aspectRatio: `${ROOM_IMG.w} / ${ROOM_IMG.h}` }}>
        <img className="room-img" src={ROOM_IMG.src} alt="" width={ROOM_IMG.w} height={ROOM_IMG.h} decoding="async" fetchPriority="high" draggable="false" />
        <svg className="room-hs" viewBox={`0 0 ${ROOM_IMG.w} ${ROOM_IMG.h}`} role="group" aria-label={roomCopy.sceneLabel}>
          <defs>
            <CandleLight />
            <radialGradient id="room-photo-shade" cx="0.5" cy="0.5" r="0.72">
              <stop offset="0.4" stopColor="#2b1b11" stopOpacity="0" />
              <stop offset="1" stopColor="#2b1b11" stopOpacity="0.6" />
            </radialGradient>
            {hot && (
              <>
                {/* a feathered mask: the light fades out softly, with no hard outline around the object */}
                <filter id="room-feather" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="16" />
                </filter>
                <mask id="room-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={ROOM_IMG.w} height={ROOM_IMG.h}>
                  <g filter="url(#room-feather)">
                    <polygon points={pts(hot.poly)} fill="#fff" />
                  </g>
                </mask>
                <radialGradient id="room-halo">
                  <stop offset="0" stopColor="#ffc47a" stopOpacity="0.65" />
                  <stop offset="1" stopColor="#ffc47a" stopOpacity="0" />
                </radialGradient>
              </>
            )}
          </defs>
          {layer?.({ lit: false, hotId })}
          {hot && (
            <g aria-hidden="true">
              <ellipse className="room-halo" cx={cx} cy={cy} rx={box.w * 0.8} ry={box.h * 0.8} fill="url(#room-halo)" />
              <g className={`room-lit${down ? ' is-down' : ''}`} mask="url(#room-mask)">
                <image href={ROOM_IMG.src} width={ROOM_IMG.w} height={ROOM_IMG.h} />
                {layer?.({ lit: true, hotId })}
              </g>
              <g className="room-sparks">
                {sparks.map((s, i) => (
                  <circle
                    key={i}
                    className="room-spark"
                    cx={s.x}
                    cy={s.y}
                    r={s.r}
                    style={{ '--dx': `${s.dx}px`, '--dy': `${s.dy}px`, animationDelay: `${s.delay}s`, animationDuration: `${s.dur}s` }}
                  />
                ))}
              </g>
            </g>
          )}
          <Photos scene={scene} photo={photo} hotId={hotId} objects={objects} />
          {objects.map((o) => (
            <Spot key={o.id} obj={o} hot={o.id === hotId} down={down} onHot={setHot} onDown={setDown} />
          ))}
        </svg>
        {hot && (
          <p
            className={`room-pop${below ? ' is-below' : ''}${hot.secret ? ' is-secret' : ''}`}
            style={{ left: `clamp(124px, ${(cx / ROOM_IMG.w) * 100}%, calc(100% - 124px))`, top: `${((below ? box.y + box.h : box.y) / ROOM_IMG.h) * 100}%` }}
            aria-hidden="true"
          >
            <strong>{hot.label}</strong>
            <span>{hot.hint}</span>
          </p>
        )}
        <div className="room-light" aria-hidden="true" />
      </div>
    </nav>
  )
}

/** Mobile: the room as a small picture, then big cards cropped from it, with every label always visible. */
function Cards({ objects, scene, photo, layer }) {
  const { img: ROOM_IMG, copy: roomCopy } = scene
  // hidden doors have no card and no label: they are touched on the little picture itself
  const secrets = objects.filter((o) => o.secret)
  return (
    <>
      <div className="room-frame room-mini" style={{ aspectRatio: `${ROOM_IMG.w} / ${ROOM_IMG.h}` }} aria-hidden={secrets.length ? undefined : true}>
        <img className="room-img" src={ROOM_IMG.src} alt="" width={ROOM_IMG.w} height={ROOM_IMG.h} decoding="async" draggable="false" />
        <svg className={`room-hs${secrets.length ? ' has-secrets' : ''}`} viewBox={`0 0 ${ROOM_IMG.w} ${ROOM_IMG.h}`} aria-hidden={secrets.length ? undefined : true}>
          <defs>
            <CandleLight />
            <radialGradient id="room-photo-shade" cx="0.5" cy="0.5" r="0.72">
              <stop offset="0.4" stopColor="#2b1b11" stopOpacity="0" />
              <stop offset="1" stopColor="#2b1b11" stopOpacity="0.6" />
            </radialGradient>
          </defs>
          {layer?.({ lit: false, hotId: null })}
          <Photos scene={scene} photo={photo} hotId={null} objects={objects} />
          {secrets.map((o) => (
            <Spot key={o.id} obj={o} hot={false} down={false} onHot={() => {}} onDown={() => {}} />
          ))}
        </svg>
        <div className="room-light" />
      </div>
      <nav className="room-list" aria-label={roomCopy.sceneLabel}>
        {roomGroups(objects.filter((o) => !o.secret), roomCopy.groups).map((g) => (
          <section key={g.key} aria-label={g.title} className="room-group">
            <p className="kicker room-group-title">{g.title}</p>
            <div className="room-grid">
              {g.items.map((o, i) => (
                <Link key={o.id} to={o.to} className="room-card" style={{ '--i': i }} aria-describedby={`room-hint-${o.id}`}>
                  <span className="room-thumb" style={thumbStyle(o.poly, ROOM_IMG)} aria-hidden="true" />
                  <span className="room-plaque">{o.label}</span>
                  <span className="room-hint" id={`room-hint-${o.id}`}>
                    {o.hint}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </nav>
    </>
  )
}

/** `layer`: dibujo dinámico sobre la imagen (lo que cambia con los datos), `cards`: la versión de móvil, `head`: el encabezado.
 *  `scene` cambia la imagen y los textos: el estudio de inicio y la oficina de correos de la Tertulia comparten todo lo demás. */
export default function Room({ objects, scene = ROOM_SCENE, photo = null, layer = null, cards = null, head = true }) {
  const wide = useWide()
  const shown = usePhoto(photo)
  const roomCopy = scene.copy
  return (
    <div className={`room${scene.className ? ` ${scene.className}` : ''}`}>
      {head && (
        <header className="room-head">
          <p className="kicker">{roomCopy.kicker}</p>
          <h1 className="font-display room-title">
            {roomCopy.title[0]} <em className="display-wonk">{roomCopy.title[1]}</em>
          </h1>
          <p className="room-sub">{roomCopy.sub}</p>
        </header>
      )}
      {wide ? <Scene objects={objects} scene={scene} photo={shown} layer={layer} /> : cards || <Cards objects={objects} scene={scene} photo={shown} layer={layer} />}
    </div>
  )
}
