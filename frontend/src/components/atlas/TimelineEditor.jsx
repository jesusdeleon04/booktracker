import { useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { scanSummary } from '../../lib/atlas/scan'
import { values } from '../../lib/atlas/vocab'
import { Basis, CorpusScore, useCorpus } from './Basis'
import { Method, OriginTag } from './Origin'
import AtlasSelect from './AtlasSelect'
import Board from './Board'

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
  const [axis, setAxis] = useState('relato') // the list below shows the order being worked on
  const byId = Object.fromEntries(entities.map((e) => [e.id, e]))
  const told = timeline?.narrative || []
  const rank = (m) => timeline?.story?.layer?.[m.id] ?? Infinity
  const listed = axis === 'historia' ? [...told].sort((a, b) => rank(a) - rank(b) || 0) : told
  const listName = axis === 'historia' ? 'Hitos en el orden de la historia' : 'Hitos en el orden del relato'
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
      setPlacing(null)
      onChanged?.()
    } catch (err) {
      setMsg(err?.message || 'No se pudo.')
    }
  }
  const field = (form, k) => form.elements.namedItem(k)?.value?.trim() ?? ''
  const num = (v) => (v === '' ? null : Number(v))

  return (
    <section className="atlas-sheet atlas-tl-editor" aria-label="Hitos y órdenes">
      {told.length > 0 && (
        <div id="atlas-order-control">
          <div className="atlas-sec" style={{ marginTop: 0 }}>Ordenar o colocar</div>
          <p className="atlas-hint" style={{ margin: '0 0 6px' }}>Un solo control para los dos órdenes: el del relato (cómo lo cuenta el libro) y el de la historia (cuándo ocurre). Lo que fijas aquí es tuyo.</p>
          <OrderControl key={placing ? `${placing.preset ?? ''}-${placing.editing?.orderId ?? ''}-${placing.at ?? ''}` : 'base'} told={told} name={name}
            preset={placing?.preset} editing={placing?.editing} start={axis} onAxis={setAxis}
            onCancel={placing ? () => setPlacing(null) : undefined}
            onPlace={(id, body) => run(() => atlasApi.place(bookId, id, body), body.axis === 'relato' ? 'Colocado en el relato: posición fijada por ti.' : 'Orden de la historia fijado por ti.')}
            onOrder={(body) => run(() => atlasApi.createOrder(bookId, body), 'Orden fijado.')}
            onUpdate={(orderId, body) => run(() => atlasApi.updateOrder(bookId, orderId, body), 'Orden cambiado: ahora es tuyo.')} />
        </div>
      )}
      <div className="atlas-sec">{listName}</div>
      {told.length === 0 && <p className="atlas-hint">Sin hitos todavía.</p>}
      <Board title={listName}>
      <ol className="atlas-notes-grid is-wide atlas-tl-list">
        {listed.map((m, i) => {
          const e = byId[m.id] || { id: m.id, name: m.name, origin: m.origin, attrs: {} }
          const open = editing === m.id
          return (
            <li key={m.id}>
              <div className="atlas-tl-row">
                {axis !== 'historia'
                  ? <PositionBadge key={`${m.id}-${i}`} n={i + 1} max={told.length} label={e.name}
                      onSet={(n) => run(() => atlasApi.place(bookId, m.id, { axis: 'relato', where: 'posicion', n }), `«${e.name}» ahora es el hito ${n} del relato.`)} />
                  : <span className="atlas-tl-n">{rank(m) === Infinity ? '·' : rank(m) + 1}</span>}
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
                  run(() => atlasApi.updateEntity(bookId, m.id, { name: field(f, 'titulo') || e.name, attrs }), 'Hito guardado: ahora es tuyo.')
                }}>
                  <label>Nombre <input autoComplete="off" name="titulo" defaultValue={e.name} maxLength={200} /></label>
                  <label>Fecha <input autoComplete="off" name="fecha" defaultValue={e.attrs?.fecha || ''} placeholder="AAAA, AAAA-MM o AAAA-MM-DD" maxLength={10} /></label>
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
                  <button type="button" className="atlas-btn is-sm" onClick={() => { setPlacing({ preset: m.id, at: Date.now() }); document.getElementById('atlas-order-control')?.scrollIntoView?.({ block: 'nearest' }) }}>Colocar</button>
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
      </Board>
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
        const n = field(f, 'titulo')
        if (!n) return
        const fecha = field(f, 'fecha')
        atlasApi.createEntity(bookId, { name: n, kind: 'hito', attrs: fecha ? { fecha } : {} })
          .then((saved) => { setMsg(scanSummary(n, saved?.scan)); f.reset(); onChanged?.() })
          .catch((err) => setMsg(err?.message || 'No se pudo.'))
      }}>
        <label>Nuevo hito <input autoComplete="off" name="titulo" placeholder="Lo que ocurre" maxLength={200} /></label>
        <label>Fecha <input autoComplete="off" name="fecha" placeholder="opcional · AAAA-MM-DD" maxLength={10} /></label>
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
      <div className="atlas-sec">Lo que ordena la historia</div>
      <CorpusScore corpus={corpus} method="tiempo" />
      {stored.length === 0 && onTheFly.length === 0 && <p className="atlas-hint">Ningún orden guardado todavía.</p>}
      <Board title="Lo que ordena la historia">
      <ul className="atlas-notes-grid is-wide atlas-tl-list">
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
              <button type="button" className="atlas-btn is-sm" aria-label={`Editar el orden «${name(c.a)}» – «${name(c.b)}»`} onClick={() => { setPlacing({ editing: c, at: Date.now() }); document.getElementById('atlas-order-control')?.scrollIntoView?.({ block: 'nearest' }) }}>Editar</button>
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
      </Board>
      <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
    </section>
  )
}

/**
 * The milestone's number, editable in place: type the number you want and press Enter (or leave the field) and the
 * milestone takes that position in the telling; the others shift. It is the same "en la posición N" the control uses,
 * so what it fixes is the author's.
 */
export function PositionBadge({ n, max, label, onSet }) {
  const [v, setV] = useState(String(n))
  const commit = () => {
    const k = Math.round(Number(v))
    if (!Number.isFinite(k) || k < 1 || k === n) return setV(String(n))
    onSet(Math.min(k, max))
  }
  return (
    <input className="atlas-tl-n is-editable" type="number" min="1" max={max} value={v} inputMode="numeric"
      aria-label={`Número de hito de ${label}: escribe otro para moverlo`} title="Escribe un número para colocarlo en esa posición del relato"
      onChange={(ev) => setV(ev.target.value)} onBlur={commit}
      onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.currentTarget.blur() } else if (ev.key === 'Escape') { setV(String(n)); ev.currentTarget.blur() } }} />
  )
}

const WHERE = {
  relato: [['inicio', 'al inicio'], ['final', 'al final'], ['antes', 'antes de…'], ['despues', 'después de…'], ['posicion', 'en la posición…']],
  historia: [['inicio', 'al inicio'], ['final', 'al final'], ['antes', 'antes de…'], ['despues', 'después de…'], ['a_la_vez', 'a la vez que…'],
    ['relacion', 'con una relación precisa (días, ciclo)…']],
}

/**
 * Ajuste 3 · the one control to order a milestone, in the telling (the book's order: a position the author fixes) or in
 * the story (the order of time: the author's own order rows). Placing at the start, the end, before, after, with, at
 * position N, or with a precise relation (days, a cycle); and editing a stored order. Nothing else orders milestones.
 */
export function OrderControl({ told, name, preset = null, editing = null, onPlace, onOrder, onUpdate, onCancel, start = 'relato', onAxis }) {
  const [axis, setAxis] = useState(editing ? 'historia' : start)
  const [where, setWhere] = useState(editing ? 'relacion' : 'inicio')
  const [who, setWho] = useState(String(editing?.a ?? preset ?? told[0]?.id ?? ''))
  const others = told.filter((x) => String(x.id) !== who)
  const needsRef = ['antes', 'despues', 'a_la_vez', 'relacion'].includes(where)
  const label = told.find((x) => String(x.id) === who)?.name || ''
  const lo = editing?.min_gap ?? editing?.minGap
  const hi = editing?.max_gap ?? editing?.maxGap
  const pickAxis = (a) => {
    setAxis(a)
    setWhere('inicio')
    onAxis?.(a)
  }
  return (
    <form className="atlas-tl-form atlas-order-control" aria-label={editing ? `Editar orden de ${label}` : `Colocar ${label}`} onSubmit={(ev) => {
      ev.preventDefault()
      const f = ev.currentTarget.elements
      const id = Number(who)
      const ref = needsRef ? Number(f.namedItem('ref').value) : null
      if (where === 'relacion') {
        const num = (k) => (f.namedItem(k).value === '' ? null : Number(f.namedItem(k).value))
        const body = { aId: id, bId: ref, rel: f.namedItem('rel').value, minGap: num('min'), maxGap: num('max'), cycleGroup: f.namedItem('ciclo').value.trim() || null }
        return editing ? onUpdate?.(editing.orderId, body) : onOrder?.(body)
      }
      const body = { axis, where }
      if (needsRef) body.ref = ref
      if (where === 'posicion') body.n = Number(f.namedItem('n').value)
      onPlace?.(id, body)
    }}>
      {!editing && (
        <div className="atlas-seg" role="group" aria-label="Qué orden">
          <button type="button" aria-pressed={axis === 'relato'} onClick={() => pickAxis('relato')}>Relato · orden del libro</button>
          <button type="button" aria-pressed={axis === 'historia'} onClick={() => pickAxis('historia')}>Historia · orden del tiempo</button>
        </div>
      )}
      <AtlasSelect aria-label="Hito" value={who} onChange={(e) => setWho(e.target.value)}>
        {told.map((m) => <option key={m.id} value={m.id}>{name(m.id)}</option>)}
      </AtlasSelect>
      {!editing && (
        <AtlasSelect aria-label="Dónde" value={where} onChange={(e) => setWhere(e.target.value)}>
          {WHERE[axis].map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </AtlasSelect>
      )}
      {where === 'relacion' && (
        <AtlasSelect name="rel" aria-label="Relación temporal" defaultValue={editing?.rel || 'antes'}>
          {values('order_rel').map((r) => <option key={r} value={r}>{REL_TEXT[r] || r}</option>)}
        </AtlasSelect>
      )}
      {needsRef && (
        <AtlasSelect name="ref" aria-label="Respecto a qué hito" defaultValue={editing?.b ?? others[0]?.id}>
          {others.map((x) => <option key={x.id} value={x.id}>{name(x.id)}</option>)}
        </AtlasSelect>
      )}
      {where === 'posicion' && <label>Posición <input name="n" type="number" min="1" max={told.length} defaultValue="1" /></label>}
      {where === 'relacion' && (
        <>
          <label>Días, mínimo <input name="min" type="number" min="0" defaultValue={lo ?? ''} /></label>
          <label>máximo <input name="max" type="number" min="0" defaultValue={hi ?? ''} /></label>
          <label>Ciclo <input autoComplete="off" name="ciclo" placeholder="opcional" maxLength={40} defaultValue={editing?.cycle_group || ''} /></label>
        </>
      )}
      <button type="submit" className="atlas-btn is-primary is-sm">{editing ? 'Guardar orden' : where === 'relacion' ? 'Fijar orden' : 'Colocar'}</button>
      {(editing || onCancel) && <button type="button" className="atlas-btn is-sm" onClick={onCancel}>Cancelar</button>}
    </form>
  )
}
