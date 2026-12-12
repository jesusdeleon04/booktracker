import { useEffect, useRef } from 'react'

const COLORS = ['236,232,220', '236,232,220', '224,178,90', '155,140,240']

/** The night of the universe: a painted canvas of stars. Still when the reader prefers reduced motion. */
export default function Sky() {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let stars = []
    let raf = 0
    let w = 0
    let h = 0
    const make = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.round((w * h) / 5200)
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.15 + 0.2,
        c: COLORS[Math.floor(Math.random() * COLORS.length)], p: Math.random() * Math.PI * 2, s: 0.4 + Math.random() * 1.1,
        a: 0.25 + Math.random() * 0.6,
      }))
    }
    const draw = (t) => {
      ctx.clearRect(0, 0, w, h)
      for (const s of stars) {
        const tw = reduce ? 1 : 0.65 + 0.35 * Math.sin(t / 1000 * s.s + s.p)
        ctx.fillStyle = `rgba(${s.c},${(s.a * tw).toFixed(3)})`
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2)
        ctx.fill()
      }
      if (!reduce) raf = requestAnimationFrame(draw)
    }
    make()
    draw(0)
    const onResize = () => {
      make()
      if (reduce) draw(0)
    }
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
    }
  }, [])
  return (
    <div className="pareja-sky" aria-hidden="true">
      <canvas ref={ref} />
      <div className="pareja-nebula" />
      <div className="pareja-vignette" />
    </div>
  )
}
