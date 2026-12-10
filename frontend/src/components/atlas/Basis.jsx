import { useEffect, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { wordLine } from '../../lib/atlas/families'

/**
 * Bloque C10 · on what a deduction rests, in three kinds that never mix, the same badges everywhere:
 *  - «Dato del texto»: a quote of the manuscript, exactly as written;
 *  - «Regla · inferencia»: what a rule computed (which rule, from which premises), or a proposal nobody confirmed;
 *  - «Decisión tuya»: what the author wrote or confirmed.
 * No text of these badges is generated: they are fixed labels, the quotes are the manuscript's and the rules are declared.
 */
export const BASIS = {
  texto: ['Dato del texto', 'Una cita literal de tu manuscrito'],
  regla: ['Regla · inferencia', 'Lo calculó una regla declarada a partir de premisas; no es un hecho hasta que lo decides'],
  tuya: ['Decisión tuya', 'Lo escribiste o lo confirmaste tú'],
}

export function Basis({ kind }) {
  const [text, title] = BASIS[kind] || BASIS.regla
  return <span className={`atlas-basis is-${kind in BASIS ? kind : 'regla'}`} title={title}>{text}</span>
}

export const originBasis = (origin) => (origin && origin !== 'generated_unconfirmed' ? 'tuya' : 'regla')

export function BasisLegend() {
  return (
    <div className="atlas-legend" aria-label="Base de cada dato">
      <b>BASE</b>
      {Object.keys(BASIS).map((k) => <Basis key={k} kind={k} />)}
    </div>
  )
}

const pct = (x) => `${Math.round((x || 0) * 100)} %`

/**
 * The evidence of a finding, sorted by kind: the quotes of the text, the premises (the author's or proposals), and the
 * rule with its confidence. Older findings carry bare quotes: those are «dato del texto» too.
 */
export function EvidenceList({ evidence = [] }) {
  const items = (evidence || []).filter((e) => e && (e.quote || e.kind === 'premisa' || e.kind === 'regla'))
  if (!items.length) return null
  return (
    <ul className="atlas-evidence" aria-label="En qué se basa">
      {items.map((e, i) => {
        if (e.kind === 'premisa') {
          return (
            <li key={i}><Basis kind={originBasis(e.origin)} /> <span>{e.desc}</span>{e.origin === 'generated_unconfirmed' && <small> · propuesta sin confirmar</small>}</li>
          )
        }
        if (e.kind === 'regla') {
          return <li key={i}><Basis kind="regla" /> <span>{e.rule}</span>{e.confidence != null && <small> · confianza {pct(e.confidence)}</small>}</li>
        }
        return (
          <li key={i}><Basis kind="texto" /> <q className="atlas-evidence-quote">{e.quote}</q>{e.note && <small> · {e.note}</small>}{e.termino_texto && <small> · {wordLine(e)}</small>}</li>
        )
      })}
    </ul>
  )
}

let corpusCache = null
/** The measures of the test corpus (read once). */
export function useCorpus() {
  const [c, setC] = useState(corpusCache)
  useEffect(() => {
    if (corpusCache) return
    let live = true
    Promise.resolve(atlasApi.corpus?.()).then((d) => {
      if (d && live) setC((corpusCache = d))
    }).catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return c
}

/** «Este método acertó N de M en el corpus de prueba» — the measure kept in docs (services/atlas/corpus_c.json). */
export function CorpusScore({ corpus, method }) {
  const m = corpus?.methods?.[method]
  if (!m) return null
  return (
    <p className="atlas-hint atlas-corpus">
      En el corpus de prueba, {m.label}: acertó {m.tp} de {m.tp + m.fp} propuestas (precisión {pct(m.precision)}) y encontró {m.tp} de {m.tp + m.fn} casos
      (cobertura {pct(m.recall)}).
    </p>
  )
}
