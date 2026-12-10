import { useState } from 'react'
import { Basis } from './Basis'
import { useAtlasCapabilities } from '../../lib/atlas/capabilities'

const ECO = {
  repeticion: 'Repetición', inversion: 'Inversión', escalada: 'Escalada', contraste: 'Contraste', ausencia_significativa: 'Ausencia significativa',
}

/** The draft of a symbol as plain lines, for the author's notes: only what she accepts, marked as Gemini's. */
export function symbolDraftText(r) {
  const lines = ['[Borrador de Gemini, aceptado por mí]', `Función simbólica: ${r.funcionSimbolica}`]
  for (const t of r.evolucion || []) lines.push(`${t.tramo}: ${t.cambio} «${t.quote}»`)
  for (const c of r.conexiones || []) lines.push(`Conexión con ${c.ficha}: ${c.motivo} «${c.quote}»`)
  return lines.join('\n')
}

/**
 * Optional, on demand: Gemini's structured reading of a card or an arc, as an UNCONFIRMED draft. Nothing is shown or
 * saved until the author asks; nothing is saved without her accepting. Without a key (or at a rate limit) the local
 * reading stays as it is and the status says so. `run({force})` → the API answer; `onAccept(draft)` (optional) saves it.
 * «Reanalizar» asks again ignoring the server's local cache (by default an unchanged chapter is answered from it).
 */
export default function GeminiDraft({ label, run, onAccept, renderResult, variant = 'atlas', expandable = false, hintText }) {
  const d = variant === 'drawer'
  const btn = d ? 'atlas-drawer-btn' : 'atlas-btn is-sm'
  const hint = d ? 'atlas-drawer-hint' : 'atlas-hint'
  const [state, setState] = useState({ phase: 'idle' })
  const caps = useAtlasCapabilities()
  const go = async (force = false, scope) => {
    setState({ phase: 'loading' })
    try {
      setState({ phase: 'done', out: await run({ force, ...(scope ? { scope } : {}) }), scope })
    } catch (err) {
      setState({ phase: 'done', out: { status: 'error', message: err?.message || 'No se pudo completar el análisis con Gemini.' } })
    }
  }
  const out = state.out
  if (!caps.gemini) return <section aria-label="Análisis con Gemini"><p className={hint} role="note">{caps.message}</p></section>
  return (
    <section className="atlas-gemini" aria-label="Análisis con Gemini">
      <div className={d ? 'atlas-drawer-row' : 'atlas-actions'} style={{ marginTop: 0 }}>
        <button type="button" className={btn} disabled={state.phase === 'loading'} onClick={() => go(false)}>{label}</button>
        <small className={hint}>{hintText || 'Opcional. Envía a Gemini el texto de los capítulos donde aparece esta ficha; no escribe prosa ni guarda nada sin tu aceptación.'}</small>
      </div>
      {state.phase === 'loading' && <p className={hint} role="status">Analizando con Gemini…</p>}
      {out && out.status !== 'ok' && <p className={hint} role="status">{out.message}</p>}
      {out && out.scope === 'citas' && out.quotesTotal > 0 && (
        <p className={hint} role="note">Se enviaron {out.quotesSent} de {out.quotesTotal} cita{out.quotesTotal === 1 ? '' : 's'} que anclaste a esta ficha{out.quotesSent < out.quotesTotal ? ' (una selección repartida entre capítulos, por el límite de tamaño)' : ''}. No se envió ningún capítulo.</p>
      )}
      {out && out.scope === 'capitulo' && out.chapters?.length > 0 && (
        <p className={hint} role="note">Se envió el texto completo de {out.chapters.length} capítulo{out.chapters.length === 1 ? '' : 's'}.</p>
      )}
      {out && out.available !== false && state.phase !== 'loading' && (
        <div className={d ? 'atlas-drawer-row' : 'atlas-actions'}>
          {out.status !== 'sin_citas' && <button type="button" className={btn} title="Vuelve a leer con Gemini, sin usar la caché local" onClick={() => go(true, state.scope)}>Reanalizar</button>}
          {expandable && out.scope !== 'capitulo' && <button type="button" className={btn} title="Envía a Gemini los capítulos completos donde aparece la ficha, no solo tus citas" onClick={() => go(false, 'capitulo')}>Ampliar al capítulo completo</button>}
        </div>
      )}
      {out?.status === 'ok' && (
        <div className="atlas-suggested" aria-label="Borrador de Gemini">
          <p><Basis kind="regla" /> <b>Borrador de Gemini</b> <small>· sin confirmar · {out.model}</small></p>
          {renderResult(out.result)}
          {out.fromCache && <p className={hint} role="note">Leído de la caché local: el texto no ha cambiado, no se ha llamado a Gemini. «Reanalizar» fuerza una nueva lectura.</p>}
          {out.partial && <p className={hint} role="note">Lectura parcial: faltan capítulos por leer (límite de uso o error). Pulsa «Reanalizar» o vuelve a intentarlo: lo ya leído queda en la caché local.</p>}
          {out.truncated && <p className={hint} role="note">Se leyeron solo los primeros capítulos (tope por análisis); elige capítulos para el resto.</p>}
          {out.discarded > 0 && <p className={hint}>{out.discarded} cita{out.discarded === 1 ? '' : 's'} devuelta{out.discarded === 1 ? '' : 's'} no era{out.discarded === 1 ? '' : 'n'} literal{out.discarded === 1 ? '' : 'es'} y se descartó.</p>}
          <div className={d ? 'atlas-drawer-row' : 'atlas-actions'}>
            {onAccept && <button type="button" className={btn} onClick={async () => { await onAccept(out.result); setState({ phase: 'idle' }) }}>Aceptar en mis notas</button>}
            <button type="button" className={btn} onClick={() => setState({ phase: 'idle' })}>{onAccept ? 'Descartar' : 'Descartar todo el borrador'}</button>
          </div>
        </div>
      )}
    </section>
  )
}

const Quote = ({ q }) => <p className="atlas-kin-quote"><Basis kind="texto" /> <q>{q}</q></p>

export function SymbolResult(r) {
  return (
    <>
      <p><b>Función simbólica observada.</b> {r.funcionSimbolica}</p>
      {(r.evolucion || []).length > 0 && <div className="atlas-sec">Evolución</div>}
      {(r.evolucion || []).map((t, i) => <div key={i}><p>{t.tramo}: {t.cambio}</p><Quote q={t.quote} /></div>)}
      {(r.conexiones || []).length > 0 && <div className="atlas-sec">Conexiones sugeridas</div>}
      {(r.conexiones || []).map((c, i) => <div key={i}><p>{c.ficha}: {c.motivo}</p><Quote q={c.quote} /></div>)}
      <div className="atlas-sec">Citas de respaldo</div>
      {(r.citas || []).map((c, i) => <div key={i}><Quote q={c.quote} /><small className="atlas-hint">{c.chapter}</small></div>)}
    </>
  )
}

export function ResonanceResult(r) {
  return (
    <>
      <p><b>Tipo de eco:</b> {ECO[r.tipoEco] || r.tipoEco}</p>
      <p><b>Eje de tensión:</b> {r.ejeDeTension}</p>
      <div className="atlas-sec">Evidencia literal</div>
      {(r.evidenciaLiteral || []).map((c, i) => <div key={i}><Quote q={c.quote} /><small className="atlas-hint">{c.chapter}</small></div>)}
    </>
  )
}
