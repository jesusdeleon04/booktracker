import { useState } from 'react'
import { heptagram, spherePositions, ticks } from '../../lib/atlas/sky'

const SIZE = 460

/**
 * The cover of the Atlas: a celestial chart. Seven spheres orbit the work; each orbit's radius grows with
 * what the category holds. Behind them, the engraved figure (a heptagram), graduated ring and meridians.
 * The quick inbox sits under it: one line, and the note waits in «Notas» to be sorted later.
 */
export default function Cover({ title, counts, onOpen, onInbox, inboxCount = 0 }) {
  const pts = spherePositions(counts, SIZE)
  const c = SIZE / 2
  const [note, setNote] = useState('')
  const [sent, setSent] = useState('')
  const send = async (e) => {
    e.preventDefault()
    const text = note.trim()
    if (!text) return
    await onInbox?.(text)
    setNote('')
    setSent(text)
  }
  return (
    <section className="atlas-cover" aria-label="Portada del Atlas">
      <svg className="atlas-chart" viewBox={`-56 -10 ${SIZE + 112} ${SIZE + 20}`} role="group" aria-label="Carta celeste de las siete categorías">
        <circle cx={c} cy={c} r={SIZE * 0.46} className="atlas-ring" />
        {ticks(SIZE).map((t, i) => (
          <line key={i} {...t} className={t.major ? 'atlas-tick is-major' : 'atlas-tick'} />
        ))}
        {[0.16, 0.28, 0.4].map((k) => (
          <circle key={k} cx={c} cy={c} r={SIZE * k} className="atlas-orbit" />
        ))}
        {Array.from({ length: 6 }, (_, k) => (
          <line key={k} x1={c} y1={c} x2={c + SIZE * 0.46 * Math.cos((k * Math.PI) / 3)} y2={c + SIZE * 0.46 * Math.sin((k * Math.PI) / 3)} className="atlas-meridian" />
        ))}
        <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} className="atlas-heptagon" />
        {heptagram(pts).map(([a, b], i) => (
          <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="atlas-star-line" />
        ))}
        <circle cx={c} cy={c} r={14} className="atlas-core" />
        <text x={c} y={c + 34} className="atlas-core-label">
          {title}
        </text>
        {pts.map((p) => {
          const right = Math.cos(p.angle) > 0.2
          const left = Math.cos(p.angle) < -0.2
          const anchor = right ? 'start' : left ? 'end' : 'middle'
          const lx = p.x + (right ? 14 : left ? -14 : 0)
          const ly = p.y + (Math.sin(p.angle) > 0.3 ? 26 : Math.sin(p.angle) < -0.3 ? -22 : 5)
          return (
            <g key={p.key} className="atlas-sphere" role="button" tabIndex={0} aria-label={`${p.title}: ${p.count}`}
              onClick={() => onOpen?.(p)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen?.(p))}>
              <circle cx={p.x} cy={p.y} r={p.r + 9} className="atlas-halo" />
              <circle cx={p.x} cy={p.y} r={p.r} className="atlas-body" />
              <text x={lx} y={ly} textAnchor={anchor} className="atlas-sphere-title">
                {p.title}
              </text>
              <text x={lx} y={ly + 14} textAnchor={anchor} className="atlas-sphere-count">
                {p.count}
              </text>
            </g>
          )
        })}
      </svg>
      <form className="atlas-inbox" onSubmit={send}>
        <label className="atlas-eyebrow" htmlFor="atlas-inbox">
          Buzón rápido{inboxCount ? ` · ${inboxCount} por ordenar` : ''}
        </label>
        <div className="atlas-inbox-row">
          <input id="atlas-inbox" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Una idea, un nombre, una duda…" />
          <button type="submit" className="atlas-btn is-primary" disabled={!note.trim()}>
            Guardar
          </button>
        </div>
        <p className="atlas-hint" role="status" aria-live="polite">
          {sent ? `«${sent}» espera en Notas.` : 'Se guarda como nota sin tipo; la ordenas cuando quieras.'}
        </p>
      </form>
    </section>
  )
}
