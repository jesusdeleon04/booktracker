import { useRef, useState } from 'react'
import { Link } from 'react-router'
import AtlasPortal from './AtlasPortal'
import { CATEGORIES } from '../../lib/atlas/sky'
import { OriginLegend } from './Origin'
import QuickNote, { shortNote } from './QuickNote'
import { scanSummary } from '../../lib/atlas/scan'
import { useAtlasCapabilities } from '../../lib/atlas/capabilities'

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

/**
 * The cover of the Atlas: the work's title beside the celestial table whose objects open each section, then the
 * summary of the work (the seven category plates, the poems, the quick inbox and how the Atlas works).
 */
export default function Cover({ title, counts, findings = 0, inboxCount = 0, analyzed = true, poetry = null, base, onOpen, onInbox, onAnalyze, onFindings }) {
  const [sent, setSent] = useState('')
  const caps = useAtlasCapabilities()
  const summaryRef = useRef(null)
  const toSummary = () => {
    summaryRef.current?.scrollIntoView?.({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    summaryRef.current?.focus({ preventScroll: true })
  }
  const labels = Object.fromEntries(CATEGORIES.map((c) => [c.key, countLabel(c.key, counts[c.key] || 0)]))
  const total = CATEGORIES.reduce((n, c) => n + (c.key === 'relaciones' ? 0 : counts[c.key] || 0), 0)
  return (
    <section aria-label="Portada del Atlas">
      <div className="atlas-front">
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
              <>
                {!analyzed && (caps.heavyAnalysis ? (
                  <button type="button" className="atlas-btn is-primary" onClick={onAnalyze}>
                    Leer libro
                  </button>
                ) : (
                  <p className="atlas-hint" role="note">{caps.message}</p>
                ))}
                <Link className="atlas-btn" to={`${base}/hallazgos`}>Abrir la revisión</Link>
              </>
            )}
          </div>
          <OriginLegend />
        </div>
        <AtlasPortal base={base} counts={counts} labels={labels} onWork={toSummary} />
      </div>
      <div className="atlas-resumen" ref={summaryRef} tabIndex={-1}>
        <h3>Resumen de la obra</h3>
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
      <QuickNote
        label={`Buzón rápido${inboxCount ? ` · ${inboxCount} por ordenar` : ''}`}
        onSave={async (text, media) => {
          const saved = await (media.length ? onInbox?.(text, media) : onInbox?.(text))
          setSent(`${scanSummary(shortNote(text), saved?.scan)} Espera en Notas.`)
        }}
      />
      <p className="atlas-hint" role="status" aria-live="polite">
        {sent || 'Se guarda como nota sin tipo; la ordenas cuando quieras.'}
      </p>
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
