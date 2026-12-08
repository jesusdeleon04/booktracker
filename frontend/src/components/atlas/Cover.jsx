import { useState } from 'react'
import { CATEGORIES } from '../../lib/atlas/sky'
import { OriginLegend } from './Origin'

const ICONS = {
  personajes: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.5 3.6-7 8-7s8 2.5 8 7"/>',
  relaciones: '<circle cx="6" cy="7" r="3"/><circle cx="18" cy="7" r="3"/><circle cx="12" cy="19" r="3"/><path d="M8.5 8.5 11 16.5M15.5 8.5 13 16.5M9 7h6"/>',
  cronologia: '<path d="M4 12h16M7 8v8M12 6v12M17 9v6"/>',
  lugares: '<path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  temas: '<path d="M5 5h14M5 10h14M5 15h9M5 20h6"/>',
  notas: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  simbolos: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>',
}
const NOUN = {
  personajes: ['ficha', 'fichas'], relaciones: ['vínculo', 'vínculos'], cronologia: ['hito', 'hitos'], lugares: ['lugar', 'lugares'],
  temas: ['tema', 'temas'], notas: ['nota', 'notas'], simbolos: ['símbolo', 'símbolos'],
}

export function countLabel(key, n) {
  const [one, many] = NOUN[key] || ['ficha', 'fichas']
  return n ? `${n} ${n === 1 ? one : many}` : `aún sin ${many} · añadir`
}

const CX = 230
const CY = 210

/** The celestial chart of the sketches: graduated ring, concentric orbits, the seven categories on alternate radii
 *  around the work, heptagon and inner star, dashed radii, curved formulae and orbital arcs. Bodies grow with what
 *  they hold; an empty one is drawn as a dashed, dimmed outline; pending findings close an amber arc round the work. */
export function CelestialChart({ counts, findings = 0, onOpen }) {
  const max = Math.max(1, ...CATEGORIES.map((c) => counts[c.key] || 0))
  const pts = CATEGORIES.map((c, i) => {
    const ang = ((-90 + (i * 360) / 7) * Math.PI) / 180
    const r = i % 2 ? 112 : 150
    const n = counts[c.key] || 0
    const x = CX + r * Math.cos(ang)
    const y = CY + r * Math.sin(ang)
    const right = Math.cos(ang) > 0.2
    const left = Math.cos(ang) < -0.2
    return {
      ...c, n, x, y, ang,
      size: n ? 4.5 + 4.5 * (Math.log1p(n) / Math.log1p(max)) : 5,
      lx: x + (right ? 12 : left ? -12 : 0), ly: y + (Math.sin(ang) > 0.3 ? 24 : Math.sin(ang) < -0.3 ? -24 : 5),
      anchor: right ? 'start' : left ? 'end' : 'middle',
    }
  })
  const ticks = []
  for (let a = 0; a < 360; a += 10) {
    const r1 = 172
    const r2 = a % 30 ? 178 : 186
    const rad = (a * Math.PI) / 180
    ticks.push(<line key={a} x1={CX + r1 * Math.cos(rad)} y1={CY + r1 * Math.sin(rad)} x2={CX + r2 * Math.cos(rad)} y2={CY + r2 * Math.sin(rad)} stroke="rgba(236,232,220,.35)" />)
  }
  const pending = Math.min(1, findings / 12)
  const arcLen = 2 * Math.PI * 34
  return (
    <svg className="atlas-chart" viewBox="-20 -10 500 440" role="group" aria-label="Carta celeste del Atlas con sus siete categorías">
      {Array.from({ length: 6 }, (_, k) => (
        <circle key={k} cx={CX + 62 * Math.cos((k * Math.PI) / 3)} cy={CY + 62 * Math.sin((k * Math.PI) / 3)} r="62" fill="none" stroke="rgba(236,232,220,.1)" />
      ))}
      <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="rgba(155,140,240,.04)" stroke="rgba(236,232,220,.22)" />
      {pts.map((p, i) => {
        const b = pts[(i + 2) % 7]
        return <line key={`s${i}`} x1={p.x} y1={p.y} x2={b.x} y2={b.y} stroke="rgba(155,140,240,.35)" strokeWidth=".8" />
      })}
      {pts.map((p) => (
        <line key={`r${p.key}`} x1={CX} y1={CY} x2={p.x} y2={p.y} stroke="rgba(155,140,240,.28)" strokeDasharray="2 4" />
      ))}
      <path d={`M${CX - 90} ${CY} A90 90 0 0 1 ${CX} ${CY - 90}`} fill="none" stroke="#e0b25a" strokeOpacity=".5" />
      <path d={`M${CX + 130} ${CY} A130 130 0 0 1 ${CX} ${CY + 130}`} fill="none" stroke="#9b8cf0" strokeOpacity=".5" strokeDasharray="1 3" />
      <circle cx={CX} cy={CY} r="196" fill="none" stroke="rgba(236,232,220,.09)" />
      <path id="atlas-formula" d={`M${CX - 206} ${CY} a206 206 0 1 1 412 0 a206 206 0 1 1 -412 0`} fill="none" />
      <text style={{ fontFamily: 'var(--mono)', fontSize: 8.5, fill: 'rgba(236,232,220,.42)', letterSpacing: 2 }}>
        <textPath href="#atlas-formula">Σ  φ=1,618  ·  2π/7  ·  r²=x²+y²  ·  ∮ ds  ·  ∇  ·  ℵ  ·  Δt  ·  7·(7−3)/2 = 14  ·  ∞  ·  </textPath>
      </text>
      <text x={CX + 70} y={CY - 72} style={{ fontFamily: 'var(--mono)', fontSize: 8, fill: 'rgba(236,232,220,.4)' }}>r=62</text>
      <text x={CX - 96} y={CY + 84} style={{ fontFamily: 'var(--mono)', fontSize: 8, fill: 'rgba(236,232,220,.4)' }}>θ=51,4°</text>
      <circle cx={CX} cy={CY} r="172" fill="none" stroke="rgba(236,232,220,.4)" />
      <circle cx={CX} cy={CY} r="150" fill="none" stroke="rgba(236,232,220,.12)" strokeDasharray="1 5" />
      <circle cx={CX} cy={CY} r="112" fill="none" stroke="rgba(236,232,220,.18)" />
      <circle cx={CX} cy={CY} r="62" fill="none" stroke="rgba(224,178,90,.35)" />
      {ticks}
      {findings > 0 && (
        <circle cx={CX} cy={CY} r="34" fill="none" stroke="#e0b25a" strokeOpacity=".7" strokeDasharray={`${arcLen * pending} ${arcLen}`} transform={`rotate(-90 ${CX} ${CY})`}>
          <title>{findings} hallazgos por revisar</title>
        </circle>
      )}
      <circle cx={CX} cy={CY} r="24" fill="rgba(224,178,90,.18)" stroke="#e0b25a" />
      <circle cx={CX} cy={CY} r="5" fill="#e0b25a" />
      <text x={CX} y={CY + 46} textAnchor="middle" style={{ fontFamily: 'var(--mono)', fontSize: 10, fill: '#a5a2b6', letterSpacing: '.12em' }}>LA OBRA</text>
      {pts.map((p) => (
        <g key={p.key} className={`pt2 ${p.n ? '' : 'is-empty'}`} role="button" tabIndex={0} aria-label={`${p.title}: ${countLabel(p.key, p.n)}`}
          onClick={() => onOpen?.(p)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen?.(p))}>
          {p.n > 0 && <circle cx={p.x} cy={p.y} r={p.size + 6} fill="none" stroke="rgba(224,178,90,.25)" />}
          <circle className="body" cx={p.x} cy={p.y} r={p.size} fill="#06060b" stroke="#e0b25a" strokeWidth="1.4" />
          <text x={p.lx} y={p.ly} textAnchor={p.anchor}>{p.title}</text>
          <text className="ct" x={p.lx} y={p.ly + 12} textAnchor={p.anchor}>{countLabel(p.key, p.n)}</text>
        </g>
      ))}
    </svg>
  )
}

/**
 * The cover of the Atlas, as in the sketches: the work's title and what the Atlas holds, the celestial chart, then
 * the seven category plates, the quick inbox and the reminder of how the Atlas works.
 */
export default function Cover({ title, counts, findings = 0, inboxCount = 0, analyzed = true, poetry = null, onOpen, onInbox, onAnalyze, onFindings }) {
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
  const total = CATEGORIES.reduce((n, c) => n + (c.key === 'relaciones' ? 0 : counts[c.key] || 0), 0)
  return (
    <section aria-label="Portada del Atlas">
      <div className="atlas-hero">
        <div>
          <div className="atlas-eyebrow">Atlas de la obra · carta celeste</div>
          <h2 className="atlas-title">{title}</h2>
          <p className="atlas-subtitle">
            {total} {total === 1 ? 'ficha' : 'fichas'} · {counts.relaciones || 0} {counts.relaciones === 1 ? 'conexión' : 'conexiones'}
          </p>
          <p className="atlas-lead">
            El Atlas nace de lo que escribes. Detecta personajes, vínculos, hitos y símbolos en tu libro, y tú aceptas, corriges o añades lo tuyo.
          </p>
          <div className="atlas-actions">
            {findings > 0 ? (
              <button type="button" className="atlas-btn is-primary" onClick={onFindings}>
                Revisar {findings} {findings === 1 ? 'hallazgo' : 'hallazgos'}
              </button>
            ) : (
              !analyzed && (
                <button type="button" className="atlas-btn is-primary" onClick={onAnalyze}>
                  Leer libro
                </button>
              )
            )}
          </div>
          <OriginLegend />
        </div>
        <CelestialChart counts={counts} findings={findings} onOpen={onOpen} />
      </div>
      <div className="atlas-plates">
        {CATEGORIES.map((c) => {
          const n = counts[c.key] || 0
          return (
            <button key={c.key} type="button" className={`atlas-plate ${c.key === 'simbolos' ? 'is-wide' : ''}`} onClick={() => onOpen?.(c)}>
              <svg viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[c.key] }} />
              <b>{c.title}</b>
              <span>{c.hint}</span>
              <div className={`n ${n ? '' : 'is-empty'}`}>{countLabel(c.key, n)}</div>
            </button>
          )
        })}
      </div>
      {poetry?.isPoetry && <PoemsTable poetry={poetry} />}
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
      <div className="atlas-note">Texto de tu libro → propuestas del Atlas → tu decisión. Lo que edites queda fijo y el Atlas no lo pisa.</div>
    </section>
  )
}

/** The poems of the book measured by rule (GET /poetry): verses, stanzas, dominant measure and form. */
export function PoemsTable({ poetry }) {
  return (
    <section className="atlas-sheet" aria-label="Los poemas">
      <div className="atlas-eyebrow">Métrica de los poemas</div>
      <table className="atlas-poems">
        <thead>
          <tr><th>Poema</th><th>Versos</th><th>Estrofas</th><th>Medida dominante</th><th>Forma</th></tr>
        </thead>
        <tbody>
          {poetry.poems.map((p) => (
            <tr key={p.writingId}>
              <td><b>{p.title || 'Sin título'}</b><small>«{p.firstVerse}»</small></td>
              <td data-label="Versos">{p.verses}</td>
              <td data-label="Estrofas">{p.stanzas}</td>
              <td data-label="Medida">{p.dominant} sílabas <small>{Math.round(p.dominantShare * 100)} % de los versos</small></td>
              <td data-label="Forma">{p.form}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="atlas-hint"><span className="atlas-pill is-regla">regla</span> {poetry.note}</p>
    </section>
  )
}
