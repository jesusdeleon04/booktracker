// La ventana (atardecer que se vuelve noche) y el polvo dorado del haz. Canvas 2D, todo pintado en código.

/** 0 = tarde dorada, 1 = noche cerrada, según la hora local de quien mira. */
export function nightness(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60
  if (h >= 20.5 || h < 5.5) return 1
  if (h >= 17) return (h - 17) / 3.5
  if (h < 8) return (8 - h) / 2.5
  return 0
}

const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`
const DUSK = [[62, 70, 126], [188, 112, 126], [244, 172, 100]]
const NIGHT = [[11, 16, 38], [26, 33, 76], [58, 52, 104]]

const seeded = (start) => {
  let n = start
  return () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646
}

function fit(canvas, maxDpr = 1.5) {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr)
  const { clientWidth: w, clientHeight: h } = canvas
  canvas.width = Math.max(1, Math.round(w * dpr))
  canvas.height = Math.max(1, Math.round(h * dpr))
  const ctx = canvas.getContext?.('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { ctx, w, h }
}

export function createSky(canvas) {
  const view = fit(canvas)
  const rnd = seeded(7)
  const stars = Array.from({ length: 90 }, () => ({ x: rnd(), y: rnd() * 0.8, r: 0.6 + rnd() * 1.2, p: rnd() * 6.3, s: 0.4 + rnd() * 1.8 }))
  let shoot = null
  let nextShoot = null
  return (t, night = nightness()) => {
    const { ctx, w, h } = view
    if (!ctx || !w) return
    nextShoot ??= t + 14 + rnd() * 20
    const g = ctx.createLinearGradient(0, 0, 0, h)
    DUSK.forEach((c, i) => g.addColorStop(i / 2, mix(c, NIGHT[i], night)))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
    // nebulosa a la deriva
    for (const [bx, by, rgb, k] of [[0.3, 0.3, '143,164,255', 1], [0.72, 0.45, '181,155,224', -1]]) {
      const x = w * bx + Math.sin(t / 23) * 26 * k
      const y = h * by + Math.cos(t / 31) * 14 * k
      const n = ctx.createRadialGradient(x, y, 0, x, y, w * 0.34)
      n.addColorStop(0, `rgba(${rgb},${0.05 + night * 0.16})`)
      n.addColorStop(1, `rgba(${rgb},0)`)
      ctx.fillStyle = n
      ctx.fillRect(0, 0, w, h)
    }
    ctx.fillStyle = '#fff6df'
    for (const s of stars) {
      ctx.globalAlpha = night * (0.45 + 0.55 * Math.sin(t * s.s + s.p) ** 2)
      ctx.fillRect(s.x * w, s.y * h, s.r, s.r)
    }
    ctx.globalAlpha = 1
    // estrella fugaz, rara
    if (!shoot && night > 0.6 && t > nextShoot) shoot = { at: t, x: 0.2 + rnd() * 0.5, y: 0.08 + rnd() * 0.25 }
    if (shoot) {
      const k = (t - shoot.at) / 0.9
      if (k >= 1) {
        shoot = null
        nextShoot = t + 25 + rnd() * 45
      } else {
        const x = (shoot.x + k * 0.3) * w
        const y = (shoot.y + k * 0.18) * h
        const tail = ctx.createLinearGradient(x - 60, y - 36, x, y)
        tail.addColorStop(0, 'rgba(255,246,223,0)')
        tail.addColorStop(1, `rgba(255,246,223,${1 - k})`)
        ctx.strokeStyle = tail
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.moveTo(x - 60, y - 36)
        ctx.lineTo(x, y)
        ctx.stroke()
      }
    }
    // colinas lejanas
    ctx.fillStyle = mix([86, 70, 96], [10, 13, 30], night)
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (let x = 0; x <= w + 8; x += 8) ctx.lineTo(x, h * 0.82 + Math.sin(x / 70) * h * 0.04 + Math.sin(x / 23) * h * 0.012)
    ctx.lineTo(w, h)
    ctx.fill()
  }
}

/** Polvo que solo se ve dentro del haz. `burst` lo convierte en polvo de estrellas que sube desde un punto. */
export function createDust(canvas, count) {
  const view = fit(canvas)
  const rnd = seeded(31)
  const motes = Array.from({ length: count }, () => ({ x: rnd(), y: rnd(), vx: (rnd() - 0.5) * 0.006, vy: -0.002 - rnd() * 0.006, r: 0.6 + rnd() * 1.4, p: rnd() * 6.3 }))
  let spray = []
  const draw = (dt, t, light) => {
    const { ctx, w, h } = view
    if (!ctx || !w) return
    ctx.clearRect(0, 0, w, h)
    ctx.fillStyle = '#ffdf9a'
    const reach = Math.max(w, h) * 0.34
    for (const m of motes) {
      m.x = (m.x + (m.vx + Math.sin(t / 3 + m.p) * 0.002) * dt + 1) % 1
      m.y = (m.y + m.vy * dt + 1) % 1
      const d = Math.hypot(m.x * w - light.x, m.y * h - light.y)
      if (d > reach) continue
      ctx.globalAlpha = Math.max(0, (1 - d / reach) * (0.35 + 0.35 * Math.sin(t * 1.3 + m.p)))
      ctx.beginPath()
      ctx.arc(m.x * w, m.y * h, m.r, 0, 6.3)
      ctx.fill()
    }
    spray = spray.filter((s) => s.life > 0)
    for (const s of spray) {
      s.life -= dt * 0.7
      s.x += s.vx * dt
      s.y += s.vy * dt
      ctx.globalAlpha = Math.max(0, Math.min(1, s.life))
      ctx.fillRect(s.x, s.y, s.r, s.r)
    }
    ctx.globalAlpha = 1
  }
  draw.burst = (x, y, spread) => {
    spray = Array.from({ length: 80 }, () => ({ x: x + (rnd() - 0.5) * spread, y: y + (rnd() - 0.5) * spread * 0.2, vx: (rnd() - 0.5) * 60, vy: -40 - rnd() * 170, r: 1 + rnd() * 2.2, life: 0.6 + rnd() }))
  }
  return draw
}
