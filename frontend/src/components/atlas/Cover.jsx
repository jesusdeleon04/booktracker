import { useState } from 'react'
import { Link } from 'react-router'
import AtlasPortal from './AtlasPortal'
import { CATEGORIES } from '../../lib/atlas/sky'
import QuickNote, { shortNote } from './QuickNote'
import { scanSummary } from '../../lib/atlas/scan'
import { useAtlasCapabilities } from '../../lib/atlas/capabilities'

const MORE_VIEWS = [
  ['Fichas', [['fichas', 'Todas'], ['linaje', 'Linaje'], ['porque', '¿Por qué?']]],
  ['Lecturas', [['resonancias', 'Arcos'], ['familias', 'Familias'], ['huella', 'Huella'], ['tabla', 'Tabla'], ['peso', 'Peso'], ['consultas', 'Consultas'], ['continuidad', 'Continuidad']]],
  ['Revisión', [['hallazgos', 'Hallazgos'], ['huerfanos', 'Huérfanos'], ['historial', 'Historial'], ['ajustes', 'Menús']]],
]
const NOUN = {
  personajes: ['ficha', 'fichas'], relaciones: ['vínculo', 'vínculos'], cronologia: ['hito', 'hitos'], lugares: ['lugar', 'lugares'],
  temas: ['tema', 'temas'], notas: ['nota', 'notas'], simbolos: ['símbolo', 'símbolos'],
}

export function countLabel(key, n) {
  const [one, many] = NOUN[key] || ['ficha', 'fichas']
  return n ? `${n} ${n === 1 ? one : many}` : `aún sin ${many} · añadir`
}

/**
 * The cover of the Atlas: the work's title beside the celestial table whose objects open each section (there is no side
 * index here), links to the views without an object, the poems, the quick inbox and how the Atlas works.
 */
export default function Cover({ title, counts, findings = 0, inboxCount = 0, analyzed = true, poetry = null, base, onInbox, onAnalyze, onFindings }) {
  const [sent, setSent] = useState('')
  const caps = useAtlasCapabilities()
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
          {/* the views that have no object on the chart */}
          <nav className="atlas-more-views" aria-label="Más vistas del Atlas">
            {MORE_VIEWS.map(([group, views]) => (
              <div key={group}>
                <span>{group}</span>
                {views.map(([view, text]) => <Link key={view} to={`${base}/${view}`}>{text}</Link>)}
              </div>
            ))}
          </nav>
        </div>
        <AtlasPortal base={base} counts={counts} labels={labels} />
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
