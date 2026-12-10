import { useState } from 'react'
import { KIND_FIELDS, kindPayload } from '../../lib/atlas/kinds'
import { Basis } from './Basis'
import KindForm from './KindForm'

/**
 * Ajuste 2 · the fields each kind asks for (lib/atlas/kinds.KIND_FIELDS), in the card: saved when the author leaves the
 * field, as the author's. A note's own text is the card's «Notas» box, so it is not repeated here. A symbol also shows the
 * engine's suggested reading, if the author accepted one: marked as generated, with its data and passages, never merged
 * into the author's own meaning.
 */
export default function KindFields({ entity, cards = [], onSave }) {
  const fields = (KIND_FIELDS[entity.kind] || []).filter((f) => !f.notes)
  const [vals, setVals] = useState({})
  const values = Object.fromEntries(fields.map((f) => [f.key, vals[f.key] ?? entity.attrs?.[f.key] ?? '']))
  const save = (f, v) => {
    if (String(v ?? '') === String(entity.attrs?.[f.key] ?? '')) return
    onSave?.(kindPayload(entity.kind, { [f.key]: v }, entity.attrs || {}))
  }
  const sug = entity.kind === 'simbolo' ? entity.attrs?.significadoSugerido : null
  if (!fields.length && !sug) return null
  return (
    <section className="atlas-kindfields" aria-label={`Campos de ${entity.name}`}>
      <KindForm kind={entity.kind} values={values} cards={cards} exclude={[entity.id]} skip={(KIND_FIELDS[entity.kind] || []).filter((f) => f.notes).map((f) => f.key)}
        idPrefix={`kf${entity.id}`} onChange={(k, v) => setVals((x) => ({ ...x, [k]: v }))} onCommit={save} />
      {sug?.texto && (
        <div className="atlas-suggested" aria-label="Lectura sugerida">
          <p><Basis kind="regla" /> <b>Lectura sugerida por plantilla</b> <small>· sin confirmar · confianza {Math.round((sug.confidence || 0) * 100)} %</small></p>
          <p>{sug.texto}</p>
          {(sug.citas || []).map((q, i) => <p key={i} className="atlas-kin-quote"><Basis kind="texto" /> <q>{q}</q></p>)}
          <p className="atlas-hint">Sale de contar en el texto lugares, fichas del mismo párrafo y palabras repetidas. No es tu significado: el tuyo va arriba.</p>
        </div>
      )}
    </section>
  )
}
