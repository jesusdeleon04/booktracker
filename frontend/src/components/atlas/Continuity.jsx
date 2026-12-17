import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { kindLabel } from './Cards'
import { useAtlasConfig } from './Editing'
import { Method } from './Origin'
import CardSelect from './CardSelect'
import { contextKinds } from '../../lib/atlas/kinds'
import AtlasSelect from './AtlasSelect'

export const RULE_KINDS = [
  ['debe_aparecer', 'debe aparecer', 'en cada capítulo del tramo'],
  ['no_debe_aparecer', 'no debe aparecer', 'en el tramo'],
  ['solo_en', 'solo aparece', 'dentro del tramo'],
  ['exclusion', 'nunca junto a', 'otra ficha, en el mismo párrafo'],
  ['junto_a', 'siempre junto a', 'otra ficha, en el mismo párrafo'],
  ['estado', 'no va con', 'estas palabras, en el mismo párrafo'],
]

/**
 * Parte 2.1 · Continuidad: the author's rules («Aedo no sabe leer hasta el capítulo 5», «el anillo en la mano de Fia desde
 * el capítulo 3»), each contrasted with the text: coincidences, possible tensions with their passage, prolonged absences.
 * They are clues for the author (findings, method regla), never verdicts. Editing or deleting a rule withdraws its findings.
 */
export default function Continuity({ bookId, cards = [] }) {
  const cfg = useAtlasConfig(bookId)
  const rev = useAtlasRevision(bookId)
  const [results, setResults] = useState([])
  const [editing, setEditing] = useState(null) // index or 'new'
  const [msg, setMsg] = useState('')
  const rules = cfg.rules || []
  useEffect(() => {
    atlasApi.continuity?.(bookId)?.then((d) => setResults(d?.results || [])).catch(() => setResults([]))
  }, [bookId, rev])
  const save = async (next, text) => {
    try {
      await atlasApi.putConfig(bookId, { rules: next })
      setEditing(null)
      setMsg(text)
    } catch (e) {
      setMsg(e?.message || 'No se pudo guardar.')
    }
  }
  const result = (id) => results.find((r) => r.rule.id === id)
  return (
    <section aria-label="Continuidad">
      <p className="atlas-lead">Escribe las condiciones de tu historia y el Atlas las contrasta con el texto, por reglas: dónde se cumplen, dónde hay una posible tensión y dónde falta algo mucho tiempo. Son pistas para ti, no veredictos.</p>
      <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
      {rules.length === 0 && editing == null && <p className="atlas-empty">Aún no tienes reglas de continuidad.</p>}
      {rules.map((r, i) => {
        const res = result(r.id)
        return editing === i ? (
          <RuleForm key={r.id} rule={r} cards={cards} onCancel={() => setEditing(null)} onSave={(x) => save(rules.map((y, k) => (k === i ? x : y)), 'Regla guardada.')} />
        ) : (
          <article key={r.id} className={`atlas-sheet atlas-rule${r.active ? '' : ' is-off'}`}>
            <div className="atlas-actions" style={{ marginTop: 0 }}>
              <b>{res?.label || ruleText(r, cards)}</b>
              {!r.active && <span className="atlas-method">desactivada</span>}
              <button type="button" className="atlas-btn is-sm" onClick={() => setEditing(i)}>Editar</button>
              <button type="button" className="atlas-btn is-sm" onClick={() => save(rules.map((y, k) => (k === i ? { ...y, active: !y.active } : y)), r.active ? 'Regla desactivada.' : 'Regla activada.')}>
                {r.active ? 'Desactivar' : 'Activar'}
              </button>
              <button type="button" className="atlas-btn is-sm" onClick={() => save(rules.filter((_y, k) => k !== i), 'Regla borrada: sus hallazgos se retiraron. Puedes deshacerlo en Historial.')}>Borrar</button>
            </div>
            {r.note && <p className="atlas-hint">Tu nota: {r.note}</p>}
            {res && (
              <>
                <p className="atlas-proposal-rule">
                  <Method value={res.method} /> {res.coincidences} {res.coincidences === 1 ? 'coincidencia' : 'coincidencias'} · {res.tensionCount} {res.tensionCount === 1 ? 'posible tensión' : 'posibles tensiones'}
                  {res.absences.length ? ` · ausente ${res.absences.map((a) => `del capítulo ${a.from} al ${a.to}`).join(', ')}` : ''}
                </p>
                {res.tensions.map((t, k) => (
                  <blockquote key={k} className="atlas-quote is-small">«{t.quote}»
                    <small>{t.note} · <Link to={`/estudio/libro/${bookId}/escrito/${t.writingId}?cita=${t.start}-${t.end}`}>ir al pasaje</Link></small>
                  </blockquote>
                ))}
              </>
            )}
          </article>
        )
      })}
      {editing === 'new' ? (
        <RuleForm rule={{ kind: 'debe_aparecer', active: true }} cards={cards} onCancel={() => setEditing(null)}
          onSave={(x) => save([...rules, x], 'Regla creada: el Atlas ya la contrasta con el texto.')} />
      ) : (
        <button type="button" className="atlas-btn is-primary is-sm" onClick={() => setEditing('new')} disabled={!cards.length}>Nueva regla</button>
      )}
      <p className="atlas-hint">Las tensiones y ausencias también llegan a Hallazgos, con su cita; allí puedes posponerlas o descartarlas. Se vuelven a contrastar en cada «Leer libro».</p>
    </section>
  )
}

function ruleText(r, cards) {
  const name = (id) => cards.find((c) => c.id === Number(id))?.name || '?'
  const k = RULE_KINDS.find((x) => x[0] === r.kind)
  return `«${name(r.subject)}» ${k?.[1] || r.kind}${r.other ? ` «${name(r.other)}»` : ''}${r.words?.length ? ` (${r.words.join(', ')})` : ''}`
}

export function RuleForm({ rule, cards, onSave, onCancel }) {
  const [kind, setKind] = useState(rule.kind)
  return (
    <form className="atlas-sheet atlas-tl-form" aria-label="Regla de continuidad" onSubmit={(ev) => {
      ev.preventDefault()
      const f = ev.currentTarget.elements
      const num = (n) => (f.namedItem(n).value ? Number(f.namedItem(n).value) : null)
      onSave({
        ...(rule.id ? { id: rule.id } : {}), kind, subject: Number(f.namedItem('subject').value), active: rule.active !== false,
        other: ['exclusion', 'junto_a'].includes(kind) ? Number(f.namedItem('other').value) : null,
        words: kind === 'estado' ? f.namedItem('words').value.split(',').map((w) => w.trim()).filter(Boolean) : [],
        from: num('from'), to: num('to'), note: f.namedItem('note').value.trim(),
      })
    }}>
      <span className="atlas-label">Ficha
        <CardSelect cards={cards} kinds={contextKinds('continuidad')} name="subject" defaultValue={rule.subject ?? cards[0]?.id} label="Ficha" />
      </span>
      <label>Condición
        <AtlasSelect value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Condición">
          {RULE_KINDS.map(([k, t, hint]) => <option key={k} value={k}>{t} ({hint})</option>)}
        </AtlasSelect>
      </label>
      {['exclusion', 'junto_a'].includes(kind) && (
        <span className="atlas-label">Otra ficha
          <CardSelect cards={cards} kinds={contextKinds('continuidad')} name="other" defaultValue={rule.other ?? cards[1]?.id} label="Otra ficha" />
        </span>
      )}
      {kind === 'estado' && <label>Palabras <input autoComplete="off" name="words" defaultValue={(rule.words || []).join(', ')} placeholder="leer, leyó, leía" /></label>}
      <label>Desde el capítulo <input name="from" type="number" min="1" defaultValue={rule.from ?? ''} placeholder="el primero" /></label>
      <label>Hasta el capítulo <input name="to" type="number" min="1" defaultValue={rule.to ?? ''} placeholder="el último" /></label>
      <label>Nota <input autoComplete="off" name="note" maxLength={500} defaultValue={rule.note || ''} placeholder="por qué, para ti" /></label>
      <button type="submit" className="atlas-btn is-primary is-sm">Guardar regla</button>
      <button type="button" className="atlas-btn is-sm" onClick={onCancel}>Cancelar</button>
    </form>
  )
}
