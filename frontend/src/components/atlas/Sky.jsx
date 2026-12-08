import { useEffect, useRef } from 'react'
import { seeded } from '../../lib/atlas/geometry'

/** Paint the vault on a canvas: deep gradient, faint amber and violet nebulae, a Milky Way band, stars with glints. */
export function paintSky(ctx, W, H, seed = 7) {
  const R = seeded(seed)
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#04040a')
  g.addColorStop(0.5, '#080714')
  g.addColorStop(1, '#0b0810')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  ctx.globalCompositeOperation = 'lighter'
  for (const [nx, ny, nr, rgb, a] of [[0.82, 0.1, 0.5, '90,60,190', 0.24], [0.12, 0.85, 0.45, '190,120,50', 0.14], [0.5, 0.5, 0.6, '70,50,140', 0.1], [0.95, 0.7, 0.35, '150,90,200', 0.1], [0.2, 0.15, 0.3, '60,70,170', 0.1]]) {
    const r = nr * Math.max(W, H)
    const gr = ctx.createRadialGradient(nx * W, ny * H, 0, nx * W, ny * H, r)
    gr.addColorStop(0, `rgba(${rgb},${a})`)
    gr.addColorStop(1, `rgba(${rgb},0)`)
    ctx.fillStyle = gr
    ctx.fillRect(0, 0, W, H)
  }
  // the Milky Way: a soft diagonal band of dust
  const x0 = -0.05 * W
  const y0 = 0.95 * H
  const x1 = 1.05 * W
  const y1 = 0.05 * H
  const L = Math.hypot(x1 - x0, y1 - y0)
  const ux = (x1 - x0) / L
  const uy = (y1 - y0) / L
  const sg = Math.min(W, H) * 0.1
  for (let i = 0; i < 3600; i++) {
    const t = R() * L
    const o = (R() + R() + R() - 1.5) * sg * 1.7
    const px = x0 + ux * t - uy * o
    const py = y0 + uy * t + ux * o
    ctx.fillStyle = R() < 0.3 ? `rgba(240,200,130,${0.05 + R() * 0.18})` : `rgba(200,200,255,${0.05 + R() * 0.2})`
    const s = R() < 0.9 ? 0.8 : 1.4
    ctx.fillRect(px, py, s, s)
  }
  const n = Math.round((W * H) / 1600)
  for (let i = 0; i < n; i++) {
    const px = R() * W
    const py = R() * H
    const sz = Math.pow(R(), 7) * 1.9 + 0.35
    const al = 0.25 + R() * 0.7
    const k = R()
    ctx.fillStyle = k < 0.12 ? `rgba(160,140,255,${al})` : k < 0.22 ? `rgba(255,205,130,${al})` : `rgba(236,232,220,${al})`
    ctx.beginPath()
    ctx.arc(px, py, sz, 0, 6.3)
    ctx.fill()
    if (sz > 1.5) {
      const gr = ctx.createRadialGradient(px, py, 0, px, py, sz * 6)
      gr.addColorStop(0, 'rgba(236,232,220,.3)')
      gr.addColorStop(1, 'rgba(236,232,220,0)')
      ctx.fillStyle = gr
      ctx.fillRect(px - sz * 6, py - sz * 6, sz * 12, sz * 12)
      ctx.strokeStyle = 'rgba(236,232,220,.22)'
      ctx.lineWidth = 0.6
      ctx.beginPath()
      ctx.moveTo(px - sz * 5, py)
      ctx.lineTo(px + sz * 5, py)
      ctx.moveTo(px, py - sz * 5)
      ctx.lineTo(px, py + sz * 5)
      ctx.stroke()
    }
  }
  ctx.globalCompositeOperation = 'source-over'
}

/**
 * The vault behind the Atlas: a fixed painted sky that drifts a little with the pointer (parallax, off with
 * prefers-reduced-motion), an etching grain (one feTurbulence) and a vignette. Always under the text.
 */
export default function Sky() {
  const canvas = useRef(null)
  const root = useRef(null)
  useEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext?.('2d')
    if (!ctx) return undefined
    let t = 0
    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const W = window.innerWidth + 48
      const H = window.innerHeight + 48
      c.width = W * dpr
      c.height = H * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      paintSky(ctx, W, H)
    }
    draw()
    const onResize = () => {
      clearTimeout(t)
      t = setTimeout(draw, 150)
    }
    window.addEventListener('resize', onResize)
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const host = root.current?.closest('.atlas-root')
    const onMove = (e) => {
      if (!host) return
      host.style.setProperty('--px', ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3))
      host.style.setProperty('--py', ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3))
    }
    if (!still) window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      clearTimeout(t)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onMove)
    }
  }, [])
  return (
    <div ref={root} className="atlas-sky" aria-hidden="true">
      <canvas ref={canvas} />
      <svg className="atlas-grain" width="100%" height="100%">
        <filter id="atlas-etch">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch" />
          <feColorMatrix values="0 0 0 0 .9  0 0 0 0 .88  0 0 0 0 .8  0 0 0 1.4 -.35" />
        </filter>
        <rect width="100%" height="100%" filter="url(#atlas-etch)" />
      </svg>
      <div className="atlas-vignette" />
    </div>
  )
}
