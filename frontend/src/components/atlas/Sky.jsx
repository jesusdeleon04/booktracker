import { useEffect, useMemo, useRef } from 'react'
import { starLayers } from '../../lib/atlas/sky'

/**
 * The vault behind the Atlas: three layers of stars with a slight parallax, faint amber and violet nebulae,
 * the meridian grid and an etching grain (one feTurbulence). It sits under the text and never takes
 * contrast from it. With prefers-reduced-motion the parallax does not move.
 */
export default function Sky() {
  const layers = useMemo(() => starLayers(11), [])
  const root = useRef(null)
  useEffect(() => {
    const el = root.current
    if (!el || typeof window === 'undefined') return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (still) return
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => el.style.setProperty('--atlas-scroll', String(window.scrollY)))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [])
  return (
    <div ref={root} className="atlas-sky" aria-hidden="true">
      <div className="atlas-nebula" />
      {layers.map((stars, i) => (
        <svg key={i} className={`atlas-stars atlas-stars-${i}`} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
          {stars.map((s, j) => (
            <circle key={j} cx={s.x} cy={s.y} r={s.r / 6} opacity={s.o} />
          ))}
        </svg>
      ))}
      <svg className="atlas-grain" width="100%" height="100%">
        <filter id="atlas-etch">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch" />
          <feColorMatrix values="0 0 0 0 0.93  0 0 0 0 0.91  0 0 0 0 0.87  0 0 0 1.3 -0.4" />
        </filter>
        <rect width="100%" height="100%" filter="url(#atlas-etch)" />
      </svg>
    </div>
  )
}
