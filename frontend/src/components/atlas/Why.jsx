import Expandable from './Expandable'
import { useEffect, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { Basis, BasisLegend, CorpusScore, useCorpus } from './Basis'
import CardSelect from './CardSelect'
import { contextKinds } from '../../lib/atlas/kinds'
import Board from './Board'
import CausalMap from './CausalMap'

const pct = (x) => `${Math.round((x || 0) * 100)} %`

/**
 * Bloque C2 · «¿Por qué?»: pick a card or a milestone and walk back to its causes and forward to its consequences.
 * Explicit links (a connector of the text, with its sentence; or the author's decision) and inferred ones (a chain of
 * explicit links, with its confidence, computed now and never stored) are kept apart and say which is which.
 */
export default function Why({ bookId, cards = [], onOpen }) {
  const corpus = useCorpus()
  const rev = useAtlasRevision(bookId)
  const [id, setId] = useState('')
  const [data, setData] = useState(null)
  const [loop, setLoop] = useState([])
  const [msg, setMsg] = useState('')
  useEffect(() => {
    if (!id) return setData(null)
    let live = true
    atlasApi.why(bookId, Number(id)).then((d) => live && setData(d)).catch((e) => live && setMsg(e?.message || 'No se pudo.'))
    return () => {
      live = false
    }
  }, [bookId, id, rev])
  const name = (n) => data?.nodes.find((x) => x.id === n)?.name || cards.find((c) => c.id === n)?.name || '?'
  const edge = (eid) => data?.edges.find((e) => e.id === eid)
  const Step = ({ e }) => (
    <li className="atlas-why-step">
      <label className="atlas-why-pick">
        <input type="checkbox" checked={loop.includes(e.id)} onChange={(ev) => setLoop((l) => (ev.target.checked ? [...l, e.id] : l.filter((x) => x !== e.id)))}
          aria-label={`Elegir ${name(e.a)} → ${name(e.b)} para un bucle`} />
      </label>
      <span>«{name(e.a)}» → «{name(e.b)}»</span>
      <small> {e.subLabel || e.type}{e.connector ? ` · «${e.connector}»` : ''}{e.distance ? ' · entre frases seguidas' : ''}</small>{' '}
      <Basis kind={e.basis === 'tuya' ? 'tuya' : 'regla'} /> <span className="atlas-method">explícita · confianza {pct(e.confidence)}</span>
      {e.loop && <span className="atlas-method">bucle «{e.loop}»</span>}
      {e.quotes?.[0] && <p className="atlas-kin-quote"><Basis kind="texto" /> <q>{e.quotes[0].quote}</q></p>}
      {e.rule && <small className="atlas-why-rule">Regla: {e.rule}</small>}
    </li>
  )
  const steps = (list) => {
    const seen = new Set()
    return list.filter((s) => (seen.has(s.edge) ? false : seen.add(s.edge))).map((s) => edge(s.edge)).filter(Boolean)
  }
  return (
    <section aria-label="¿Por qué?">
      <Expandable label="Mapa de causas"><CausalMap bookId={bookId} cards={cards} selected={id} onSelect={setId} onOpen={onOpen} /></Expandable>
      <details className="atlas-more atlas-quiet">
        <summary>Cómo leer este mapa</summary>
        <p className="atlas-lead">Hacia atrás, las causas; hacia delante, las consecuencias. Cada paso dice si viene de un conector del texto, de tu decisión o de una cadena calculada.</p>
        <BasisLegend />
        <CorpusScore corpus={corpus} method="causa" />
      </details>
      <span className="atlas-group-select">
        <span className="atlas-eyebrow">Ficha o hecho</span>
        <CardSelect cards={cards} kinds={contextKinds('porque')} value={id} onChange={setId} label="Ficha o hecho" placeholder="elige…" />
      </span>
      <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
      {data && data.edges.length === 0 && <p className="atlas-empty">Ninguna causa ni consecuencia de «{data.entity.name}» en el Atlas.</p>}
      {data && data.edges.length > 0 && (
        <>
          <div className="atlas-sec">Hacia atrás: por qué ocurre</div>
          {data.causes.length === 0 ? <p className="atlas-hint">Nada lo causa en el Atlas.</p> : <Board title="Causas"><ul className="atlas-why atlas-notes-grid is-wide">{steps(data.causes).map((e) => <Step key={e.id} e={e} />)}</ul></Board>}
          {data.roots.length > 0 && <p className="atlas-hint">Raíces (nada las causa): {data.roots.map((r) => `«${name(r)}»`).join(', ')}.</p>}
          <div className="atlas-sec">Hacia delante: a qué lleva</div>
          {data.consequences.length === 0 ? <p className="atlas-hint">No lleva a nada en el Atlas.</p> : <Board title="Consecuencias"><ul className="atlas-why atlas-notes-grid is-wide">{steps(data.consequences).map((e) => <Step key={e.id} e={e} />)}</ul></Board>}
          {data.sinks.length > 0 && <p className="atlas-hint">Finales (no llevan a nada): {data.sinks.map((r) => `«${name(r)}»`).join(', ')}.</p>}
          {data.longest.length > 1 && (
            <p className="atlas-hint">Camino más largo por aquí: {[edge(data.longest[0])?.a, ...data.longest.map((x) => edge(x)?.b)].map((n) => `«${name(n)}»`).join(' → ')}.</p>
          )}
          <div className="atlas-sec">Inferidas (cadenas, calculadas ahora y no guardadas)</div>
          {data.inferred.length === 0 && <p className="atlas-hint">Ninguna cadena de dos pasos o más.</p>}
          <ul className="atlas-derived">
            {data.inferred.map((x, i) => (
              <li key={i}>
                <b>{x.direction === 'causa' ? `«${x.name}» lleva a «${data.entity.name}»` : `«${data.entity.name}» lleva a «${x.name}»`}</b>{' '}
                <Basis kind="regla" /> <span className="atlas-method">inferida · {x.steps} pasos · confianza {pct(x.confidence)}</span>
                <small> por {x.chain.map((eid) => { const e = edge(eid); return e ? `«${name(e.a)}» → «${name(e.b)}»` : '' }).join(', ')}</small>
              </li>
            ))}
          </ul>
          {data.inferred[0] && <p className="atlas-hint">{data.rules?.inferida}</p>}
          <form className="atlas-tl-form" aria-label="Bucle intencional" onSubmit={(ev) => {
            ev.preventDefault()
            const group = ev.currentTarget.elements.namedItem('grupo').value.trim()
            if (!loop.length) return setMsg('Elige con las casillas los enlaces del bucle.')
            atlasApi.whyLoop(bookId, loop, group).then(() => { setMsg(group ? `Marcado como bucle «${group}»: ya no es un aviso.` : 'Ya no es un bucle.'); setLoop([]) })
              .catch((e) => setMsg(e?.message || 'No se pudo.'))
          }}>
            <label>Bucle a propósito <input autoComplete="off" name="grupo" maxLength={40} placeholder="nombre del bucle (vacío: quitar)" /></label>
            <button type="submit" className="atlas-btn is-sm">Marcar los elegidos</button>
          </form>
        </>
      )}
    </section>
  )
}
