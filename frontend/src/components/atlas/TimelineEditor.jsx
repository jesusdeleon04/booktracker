import { useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { scanSummary } from '../../lib/atlas/scan'
import { values } from '../../lib/atlas/vocab'
import { Basis, CorpusScore, useCorpus } from './Basis'
import { Method, OriginTag } from './Origin'

const MARKS = { age: 'edad', season: 'estación', weekday: 'día', cycle: 'ciclo' }
export const REL_TEXT = { antes: 'ocurre antes que', simultaneo: 'ocurre a la vez que', durante: 'ocurre durante', solapa: 'se solapa con', incomparable: 'no tiene orden con' }
const gapText = (c) => {
  const lo = c.min_gap ?? c.minGap
  const hi = c.max_gap ?? c.maxGap
  if (lo == null && hi == null) return ''
  if (hi == null) return ` · al menos ${lo} día${lo === 1 ? '' : 's'}`
  if (lo === hi) return ` · ${lo} día${lo === 1 ? '' : 's'}`
  return ` · entre ${lo ?? 0} y ${hi} días`
}

/**
 * The editing side of Cronología (Bloque 2): every milestone with where the book tells it and its quote, every stored
 * order with its method and sentence, and forms to add, change, confirm, dismiss or delete them. Nothing here writes
 * text: the author does, and what the author writes is theirs (the server marks it).
 */
export default function TimelineEditor({ bookId, timeline, entities = [], onChanged }) {
  const [msg, setMsg] = useState('')
  const [editing, setEditing] = useState(null)
  const [sure, setSure] = useState(null)
  const [placing, setPlacing] = useState(null)
  const byId = Object.fromEntries(entities.map((e) => [e.id, e]))
  const told = timeline?.narrative || []
  const name = (id) => byId[id]?.name || told.find((m) => m.id === id)?.name || `#${id}`
  const stored = (timeline?.constraints || []).filter((c) => c.orderId)
  const onTheFly = (timeline?.constraints || []).filter((c) => !c.orderId && ['regla', 'derivada'].includes(c.source))
  const corpus = useCorpus()
  const run = async (fn, text) => {
    try {
      await fn()
      setMsg(text)
      setEditing(null)
      setSure(null)
      onChanged?.()
    } catch (err) {
      setMsg(err?.message || 'No se pudo.')
    }
  }
  const field = (form, k) => form.elements.namedItem(k)?.value?.trim() ?? ''
  const num = (v) => (v === '' ? null : Number(v))

  return (
    <section className="atlas-sheet atlas-tl-editor" aria-label="Hitos y órdenes">
      <div className="atlas-sec" style={{ marginTop: 0 }}>Hitos en el orden del relato</div>
      {told.length === 0 && <p className="atlas-hint">Sin hitos todavía.</p>}
      <ol className="atlas-tl-list">
        {told.map((m, i) => {
          const e = byId[m.id] || { id: m.id, name: m.name, origin: m.origin, attrs: {} }
          const open = editing === m.id
          return (
            <li key={m.id}>
              <div className="atlas-tl-row">
                <span className="atlas-tl-n">{i + 1}</span>
                <b>{e.name}</b>
                <OriginTag row={e} />
                {m.method && <Method value={m.method} />}
                {m.evidence?.chapter && <span className="atlas-hint" style={{ margin: 0 }}>cap. {m.evidence.chapterIndex + 1} · {m.evidence.chapter}</span>}
                {(m.date || m.textDate) && <span className="atlas-method">{m.date ? `fecha ${m.date}` : `en el texto: ${m.textDate}`}</span>}
                {m.flashback && <span className="atlas-method">analepsis</span>}
                {Object.entries(m.marks || {}).map(([k, v]) => <span key={k} className="atlas-method">{MARKS[k]} {k === 'age' ? `${v} años` : v}</span>)}
                {m.duration && <span className="atlas-method">dura {m.duration[0]}–{m.duration[1]} días</span>}
              </div>
              {m.evidence?.quote && <blockquote className="atlas-quote is-small">«{m.evidence.quote}»</blockquote>}
              {placing === m.id && (
                <PlaceForm milestone={m} told={told} name={name} onPlace={(body) => run(() => atlasApi.place(bookId, m.id, body),
                  body.axis === 'relato' ? 'Colocado en el relato: posición fijada por ti.' : 'Orden de la historia fijado por ti.')} />
              )}
              {open ? (
                <form className="atlas-tl-form" onSubmit={(ev) => {
                  ev.preventDefault()
                  const f = ev.currentTarget
                  const attrs = { ...(e.attrs || {}) }
                  const fecha = field(f, 'fecha')
                  const relato = field(f, 'relato')
                  if (fecha) attrs.fecha = fecha
                  else delete attrs.fecha
                  if (relato) attrs.relato = Number(relato)
                  else delete attrs.relato
                  run(() => atlasApi.updateEntity(bookId, m.id, { name: field(f, 'name') || e.name, attrs }), 'Hito guardado: ahora es tuyo.')
                }}>
                  <label>Nombre <input name="name" defaultValue={e.name} maxLength={200} /></label>
                  <label>Fecha <input name="fecha" defaultValue={e.attrs?.fecha || ''} placeholder="AAAA, AAAA-MM o AAAA-MM-DD" maxLength={10} /></label>
                  <label>Posición en el relato <input name="relato" type="number" step="0.1" defaultValue={e.attrs?.relato ?? ''} placeholder="automática" /></label>
                  <button type="submit" className="atlas-btn is-primary is-sm">Guardar</button>
                  <button type="button" className="atlas-btn is-sm" onClick={() => setEditing(null)}>Cancelar</button>
                </form>
              ) : (
                <div className="atlas-actions" style={{ marginTop: 4 }}>
                  {e.origin === 'generated_unconfirmed' && (
                    <>
                      <button type="button" className="atlas-btn is-primary is-sm" onClick={() => run(() => atlasApi.act(bookId, 'entities', m.id, 'accept'), 'Hito confirmado.')}>Confirmar</button>
                      <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.act(bookId, 'entities', m.id, 'dismiss'), 'Hito descartado: no volverá.')}>Descartar</button>
                    </>
                  )}
                  <button type="button" className="atlas-btn is-sm" onClick={() => setEditing(m.id)}>Editar</button>
                  <button type="button" className="atlas-btn is-sm" aria-expanded={placing === m.id} onClick={() => setPlacing(placing === m.id ? null : m.id)}>Colocar</button>
                  {sure === `h${m.id}` ? (
                    <button type="button" className="atlas-btn is-sm is-danger" onClick={() => run(() => atlasApi.deleteEntity(bookId, m.id), 'Hito borrado. Puedes deshacerlo desde el historial.')}>Sí, borrar</button>
                  ) : (
                    <button type="button" className="atlas-btn is-sm" onClick={() => setSure(`h${m.id}`)}>Borrar</button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ol>
      {(timeline?.unanchored || []).length > 0 && (
        <div className="atlas-diagnostic" role="status">
          <p style={{ margin: 0 }}>Marcas de tiempo sin ancla: el Atlas no inventa a qué escena se refieren.</p>
          <ul>
            {timeline.unanchored.map((u) => (
              <li key={u.id}>«{u.match}» en «{u.name}»: {u.reason}. {u.fix || 'Colócalo tú con «Colocar».'}</li>
            ))}
          </ul>
        </div>
      )}
      <form className="atlas-tl-form" aria-label="Nuevo hito" onSubmit={(ev) => {
        ev.preventDefault()
        const f = ev.currentTarget
        const n = field(f, 'name')
        if (!n) return
        const fecha = field(f, 'fecha')
        atlasApi.createEntity(bookId, { name: n, kind: 'hito', attrs: fecha ? { fecha } : {} })
          .then((saved) => { setMsg(scanSummary(n, saved?.scan)); f.reset(); onChanged?.() })
          .catch((err) => setMsg(err?.message || 'No se pudo.'))
      }}>
        <label>Nuevo hito <input name="name" placeholder="Lo que ocurre" maxLength={200} /></label>
        <label>Fecha <input name="fecha" placeholder="opcional · AAAA-MM-DD" maxLength={10} /></label>
        <button type="submit" className="atlas-btn is-sm">Añadir hito</button>
      </form>

      {(timeline?.disjunctions || []).length > 0 && (
        <div className="atlas-diagnostic" role="status" aria-label="Disyunciones">
          <p style={{ margin: 0 }}>El texto dice «antes o después»: una restricción disyuntiva. La cronología no la calcula; ordénalo tú si lo sabes.</p>
          <ul>
            {timeline.disjunctions.map((d) => (
              <li key={d.id}>«{d.name}» <Basis kind="texto" /> <q>{d.quote}</q></li>
            ))}
          </ul>
        </div>
      )}
      <div className="atlas-sec">Órdenes de la historia</div>
      <CorpusScore corpus={corpus} method="tiempo" />
      {stored.length === 0 && onTheFly.length === 0 && <p className="atlas-hint">Ningún orden guardado todavía.</p>}
      <ul className="atlas-tl-list">
        {stored.map((c) => (
          <li key={c.id}>
            <div className="atlas-tl-row">
              <span>«{name(c.a)}» <em>{REL_TEXT[c.rel] || c.rel}</em> «{name(c.b)}»{gapText(c)}{c.cycle_group ? ` · ciclo «${c.cycle_group}»` : ''}</span>
              <Basis kind={c.basis || (c.source === 'autor' ? 'tuya' : 'regla')} />
              {c.origen && <span className="atlas-origen">{c.origen}</span>}
              <OriginTag row={c} />
              {c.method && <Method value={c.method} />}
              {c.state && c.state !== 'activa' && <span className="atlas-method">{c.state === 'apartada' ? 'apartada: choca con lo tuyo' : c.state.replace('_', ' ')}</span>}
            </div>
            {c.quote && <blockquote className="atlas-quote is-small">«{c.quote}»</blockquote>}
            <div className="atlas-actions" style={{ marginTop: 4 }}>
              <select aria-label="Cambiar la relación" value={c.rel} onChange={(ev) => run(() => atlasApi.updateOrder(bookId, c.orderId, { rel: ev.target.value }), 'Orden cambiado: ahora es tuyo.')}>
                {values('order_rel').map((r) => <option key={r} value={r}>{REL_TEXT[r] || r}</option>)}
              </select>
              {c.origin === 'generated_unconfirmed' && (
                <>
                  <button type="button" className="atlas-btn is-primary is-sm" onClick={() => run(() => atlasApi.act(bookId, 'order', c.orderId, 'accept'), 'Orden confirmado.')}>Confirmar</button>
                  <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.act(bookId, 'order', c.orderId, 'dismiss'), 'Orden descartado: no volverá.')}>Descartar</button>
                </>
              )}
              <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.deleteOrder(bookId, c.orderId), 'Orden borrado.')}>Borrar</button>
            </div>
          </li>
        ))}
        {onTheFly.map((c) => (
          <li key={c.id}>
            <div className="atlas-tl-row"><span>{c.desc}</span><Basis kind="regla" />{c.origen && <span className="atlas-origen">{c.origen}</span>}<Method value={c.method || 'regla'} />
              <span className="atlas-method">{c.source === 'derivada' ? 'derivada: no se guarda ni se fija sola' : 'calculado al vuelo'}</span>
              {c.state && c.state !== 'activa' && <span className="atlas-method">{c.state === 'apartada' ? 'apartada: choca con lo tuyo' : c.state.replace('_', ' ')}</span>}</div>
            {c.quote && <p className="atlas-kin-quote"><Basis kind="texto" /> <q>{c.quote}</q></p>}
          </li>
        ))}
      </ul>
      {told.length >= 2 && (
        <form className="atlas-tl-form" aria-label="Nuevo orden" onSubmit={(ev) => {
          ev.preventDefault()
          const f = ev.currentTarget
          run(() => atlasApi.createOrder(bookId, { aId: Number(field(f, 'a')), bId: Number(field(f, 'b')), rel: field(f, 'rel'), minGap: num(field(f, 'min')), maxGap: num(field(f, 'max')), cycleGroup: field(f, 'ciclo') || null }), 'Orden fijado.')
        }}>
          <select name="a" aria-label="Primer hito" defaultValue={told[0].id}>{told.map((m) => <option key={m.id} value={m.id}>{name(m.id)}</option>)}</select>
          <select name="rel" aria-label="Relación temporal" defaultValue="antes">{values('order_rel').map((r) => <option key={r} value={r}>{REL_TEXT[r] || r}</option>)}</select>
          <select name="b" aria-label="Segundo hito" defaultValue={told[1].id}>{told.map((m) => <option key={m.id} value={m.id}>{name(m.id)}</option>)}</select>
          <label>Días, mínimo <input name="min" type="number" min="0" /></label>
          <label>máximo <input name="max" type="number" min="0" /></label>
          <label>Ciclo <input name="ciclo" placeholder="opcional" maxLength={40} /></label>
          <button type="submit" className="atlas-btn is-sm">Fijar orden</button>
        </form>
      )}
      <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
    </section>
  )
}

const WHERE = {
  relato: [['inicio', 'al inicio'], ['final', 'al final'], ['antes', 'antes de…'], ['despues', 'después de…'], ['posicion', 'en la posición…']],
  historia: [['inicio', 'al inicio'], ['final', 'al final'], ['antes', 'antes de…'], ['despues', 'después de…'], ['a_la_vez', 'a la vez que…']],
}

/** Put a milestone in its place: in the telling (a position the author fixes) or in the story (the author's own order). */
export function PlaceForm({ milestone, told, name, onPlace }) {
  const [axis, setAxis] = useState('relato')
  const [where, setWhere] = useState('inicio')
  const others = told.filter((x) => x.id !== milestone.id)
  const needsRef = ['antes', 'despues', 'a_la_vez'].includes(where)
  return (
    <form className="atlas-tl-form" aria-label={`Colocar ${milestone.name}`} onSubmit={(ev) => {
      ev.preventDefault()
      const f = ev.currentTarget
      const body = { axis, where }
      if (needsRef) body.ref = Number(f.elements.namedItem('ref').value)
      if (where === 'posicion') body.n = Number(f.elements.namedItem('n').value)
      onPlace(body)
    }}>
      <select aria-label="En qué orden" value={axis} onChange={(e) => { setAxis(e.target.value); setWhere('inicio') }}>
        <option value="relato">En el relato (orden del libro)</option>
        <option value="historia">En la historia (orden del tiempo)</option>
      </select>
      <select aria-label="Dónde" value={where} onChange={(e) => setWhere(e.target.value)}>
        {WHERE[axis].map(([k, t]) => <option key={k} value={k}>{t}</option>)}
      </select>
      {needsRef && (
        <select name="ref" aria-label="Respecto a qué hito" defaultValue={others[0]?.id}>
          {others.map((x) => <option key={x.id} value={x.id}>{name(x.id)}</option>)}
        </select>
      )}
      {where === 'posicion' && <label>Posición <input name="n" type="number" min="1" max={told.length} defaultValue="1" /></label>}
      <button type="submit" className="atlas-btn is-primary is-sm">Colocar</button>
    </form>
  )
}
