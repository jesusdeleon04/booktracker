// El polvo dorado del haz. Canvas 2D, pintado en código.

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
