import { useState } from 'react'
import { KIND_FIELDS, kindPayload } from '../../lib/atlas/kinds'
import { Basis } from './Basis'
import CardSelect from './CardSelect'

/**
 * Ajuste 2 · the fields each kind asks for (lib/atlas/kinds.KIND_FIELDS), in the card: saved when the author leaves the
 * field, as the author's. A symbol also shows the engine's suggested reading, if the author accepted one: marked as
 * generated, with its data and passages, never merged into the author's own meaning.
 */
export default function KindFields({ entity, cards = [], onSave }) {
  const fields = (KIND_FIELDS[entity.kind] || []).filter((f) => !f.notes)
  const [vals, setVals] = useState({})
  const value = (f) => vals[f.key] ?? entity.attrs?.[f.key] ?? ''
  const save = (f, v) => {
    if (String(v ?? '') === String(entity.attrs?.[f.key] ?? '')) return
    onSave?.(kindPayload(entity.kind, { [f.key]: v }, entity.attrs || {}))
  }
  const sug = entity.kind === 'simbolo' ? entity.attrs?.significadoSugerido : null
  if (!fields.length && !sug) return null
  return (
    <section className="atlas-kindfields" aria-label={`Campos de ${entity.name}`}>
      {fields.map((f) => (
        <div key={f.key} className="atlas-kindfield">
          {f.card ? (
            <span className="atlas-label">{f.label}
              <CardSelect cards={cards} kinds={f.card} exclude={[entity.id]} value={String(value(f) || '')} label={f.label} placeholder="ninguno"
                onChange={(v) => save(f, v)} />
            </span>
          ) : (
            <label>{f.label}
              {f.area ? (
                <textarea value={value(f)} rows={3} maxLength={4000} onChange={(e) => setVals((x) => ({ ...x, [f.key]: e.target.value }))}
                  onBlur={(e) => save(f, e.target.value.trim())} placeholder={f.hint} />
              ) : (
                <input type={f.number ? 'number' : 'text'} step={f.number ? '0.1' : undefined} value={value(f)} maxLength={300}
                  onChange={(e) => setVals((x) => ({ ...x, [f.key]: e.target.value }))} onBlur={(e) => save(f, e.target.value.trim())} placeholder={f.hint} />
              )}
            </label>
          )}
        </div>
      ))}
      {sug?.texto && (
        <div className="atlas-suggested" aria-label="Lectura sugerida">
          <p><Basis kind="regla" /> <b>Lectura sugerida por plantilla</b> <small>· sin confirmar · confianza {Math.round((sug.confidence || 0) * 100)} %</small></p>
          <p>{sug.texto}</p>
          {(sug.citas || []).map((q, i) => <p key={i} className="atlas-kin-quote"><Basis kind="texto" /> <q>{q}</q></p>)}
          <p className="atlas-hint">Sale de contar en el texto lugares, fichas del mismo párrafo y palabras repetidas. No es tu significado: el tuyo va arriba.</p>
        </div>
      )}
      {entity.kind === 'simbolo' && (
        <p className="atlas-hint">Las citas se suman poco a poco: selecciona un pasaje en la máquina de escribir, elige «Símbolo» y pulsa «Como cita».</p>
      )}
    </section>
  )
}
