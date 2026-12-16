import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { atlasApi } from '../../lib/atlas/api'
import { squarify } from '../../lib/atlas/geometry'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { CATEGORIES } from '../../lib/atlas/sky'
import { kindLabel } from './Cards'
import { useAtlasConfig } from './Editing'
import { Method } from './Origin'
import CardSelect from './CardSelect'
import { contextKinds } from '../../lib/atlas/kinds'
import AtlasSelect from './AtlasSelect'
import Board from './Board'

/** The author's groups of one type, for a filter select. */
export function GroupSelect({ cfg, type = 'fichas', value, onChange, label = 'Grupo' }) {
  const groups = (cfg?.groups || []).filter((g) => g.type === type && !g.hidden)
  if (!groups.length) return null
  return (
    <label className="atlas-group-select">
      <span className="atlas-eyebrow">{label}</span>
      <AtlasSelect value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        <option value="">todos</option>
        {groups.map((g) => <option key={g.key} value={g.key}>{g.label} ({g.members.length})</option>)}
      </AtlasSelect>
    </label>
  )
}

export function inGroup(cfg, key, id) {
  if (!key) return true
  const g = (cfg?.groups || []).find((x) => x.key === key)
  return !g || g.members.map(Number).includes(Number(id))
}

const OPS = [
  ['co', 'CO-OCURRE', 'A y B en el mismo ámbito'],
  ['prox', 'PROXIMIDAD', 'A a N palabras o menos de B'],
  ['seq', 'SECUENCIA', 'A antes que B en el mismo ámbito'],
  ['aus', 'AUSENCIA', 'A donde no está B'],
  ['expr', 'Y / O / NO', 'términos combinados'],
]

/**
 * Bloque integral · the query builder: CO-OCURRE, PROXIMIDAD, SECUENCIA, AUSENCIA and expressions with Y / O / NO over
 * cards or groups of cards, in a scope (paragraph, scene, chapter) and optionally a group of writings. The answer is the
 * exact passages, the strength with its formula, and the method.
 */
export function QueryBuilder({ bookId, cards = [] }) {
  const cfg = useAtlasConfig(bookId)
  const [op, setOp] = useState('co')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [scope, setScope] = useState('parrafo')
  const [distance, setDistance] = useState(30)
  const [writings, setWritings] = useState('')
  const [terms, setTerms] = useState([{ join: 'Y', id: '' }, { join: 'Y', id: '' }])
  const [out, setOut] = useState(null)
  const [err, setErr] = useState('')
  const operands = [
    ...(cfg.groups || []).filter((g) => g.type === 'fichas' && !g.hidden).map((g) => ({ value: `g:${g.key}`, label: `grupo · ${g.label}` })),
    ...(cfg.families || []).filter((f) => !f.hidden).map((f) => ({ value: `f:${f.key}`, label: `familia · ${f.label}` })),
    ...cards.map((c) => ({ value: String(c.id), label: `${c.name} · ${kindLabel(c.kind)}` })),
  ]
  const groupOptions = operands.filter((o) => o.value.startsWith('g:') || o.value.startsWith('f:')).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)
  const pick = (value, set, aria) => (
    <CardSelect cards={cards} kinds={contextKinds('consultas')} value={value} onChange={set} label={aria} placeholder="elige…" extra={groupOptions} />
  )
  const id = (v) => (v.startsWith('g:') || v.startsWith('f:') ? v : Number(v))
  const run = async (ev) => {
    ev.preventDefault()
    setErr('')
    try {
      const body = op === 'expr'
        ? { op, scope, terms: terms.filter((t) => t.id).map((t, i) => ({ id: id(t.id), ...(i ? { join: t.join } : {}) })) }
        : { op, scope, a: id(a), b: id(b), ...(op === 'prox' ? { distance: Number(distance) } : {}) }
      if (writings) body.writings = `g:${writings}`
      setOut(await atlasApi.query(bookId, body))
    } catch (e) {
      setErr(e?.message || 'No se pudo consultar.')
    }
  }
  return (
    <section aria-label="Consultas">
      <form className="atlas-sheet atlas-query" onSubmit={run}>
        <div className="atlas-seg" role="group" aria-label="Tipo de consulta">
          {OPS.map(([k, t, hint]) => <button key={k} type="button" aria-pressed={op === k} title={hint} onClick={() => setOp(k)}>{t}</button>)}
        </div>
        {op === 'expr' ? (
          <div className="atlas-query-terms">
            {terms.map((t, i) => (
              <div key={i} className="atlas-actions" style={{ marginTop: 4 }}>
                {i > 0 && (
                  <AtlasSelect value={t.join} onChange={(e) => setTerms((l) => l.map((x, k) => (k === i ? { ...x, join: e.target.value } : x)))} aria-label={`Unión del término ${i + 1}`}>
                    <option value="Y">Y</option><option value="O">O</option><option value="NO">NO</option>
                  </AtlasSelect>
                )}
                {pick(t.id, (v) => setTerms((l) => l.map((x, k) => (k === i ? { ...x, id: v } : x))), `Término ${i + 1}`)}
              </div>
            ))}
            {terms.length < 8 && <button type="button" className="atlas-btn is-sm" onClick={() => setTerms((l) => [...l, { join: 'Y', id: '' }])}>Añadir término</button>}
          </div>
        ) : (
          <div className="atlas-actions">
            <span className="atlas-eyebrow">A</span>{pick(a, setA, 'Ficha A')}
            <span className="atlas-eyebrow">B</span>{pick(b, setB, 'Ficha B')}
          </div>
        )}
        <div className="atlas-actions">
          {op === 'prox' ? (
            <label className="atlas-eyebrow">a
              <input type="number" min="1" max="500" value={distance} onChange={(e) => setDistance(e.target.value)} aria-label="Distancia en palabras" style={{ width: '5rem' }} /> palabras
            </label>
          ) : (
            <div className="atlas-seg is-solid" role="group" aria-label="Ámbito" style={{ margin: 0 }}>
              {[['parrafo', 'párrafo'], ['escena', 'escena'], ['capitulo', 'capítulo']].map(([k, t]) => (
                <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)}>{t}</button>
              ))}
            </div>
          )}
          <GroupSelect cfg={cfg} type="escritos" value={writings} onChange={setWritings} label="Solo en" />
          <button type="submit" className="atlas-btn is-primary is-sm">Consultar</button>
        </div>
        {err && <p className="atlas-hint" role="alert">{err}</p>}
      </form>
      {out && (
        <div className="atlas-sheet" aria-live="polite" aria-label="Resultado de la consulta">
          <div className="atlas-actions" style={{ marginTop: 0 }}>
            <Method value={out.method} />
            <b>Fuerza {Math.round(out.strength * 100)} %</b>
            <span className="atlas-hint" style={{ margin: 0 }}>{out.counts.hits} {out.counts.hits === 1 ? 'pasaje' : 'pasajes'}</span>
          </div>
          <p className="atlas-proposal-rule">{out.rule}</p>
          {out.passages.length === 0 && <p className="atlas-hint">Ningún pasaje cumple la consulta.</p>}
          {out.passages.map((p, i) => (
            <blockquote key={i} className="atlas-quote is-small">«{p.quote}»
              <small>cap. {p.chapter} · {p.title}{p.note ? ` · ${p.note}` : ''}{p.strength != null ? ` · fuerza ${Math.round(p.strength * 100)} %` : ''} ·{' '}
                <Link to={`/estudio/libro/${bookId}/escrito/${p.writingId}?cita=${p.start}-${p.end}`}>ir al pasaje</Link>
              </small>
            </blockquote>
          ))}
        </div>
      )}
    </section>
  )
}

/**
 * Bloque integral · the weight map (treemap): every card a rectangle in its category (or the author's group), its area
 * the card's enraizamiento (places in the text) or its densidad (cards it is joined to). Each rectangle says its name and
 * its value in words, not only colour; touching it opens the card. On a phone it is a list ordered by weight.
 */
export function WeightMap({ bookId, cards = [], onOpen, phone = false }) {
  const cfg = useAtlasConfig(bookId)
  const rev = useAtlasRevision(bookId)
  const [measure, setMeasure] = useState('grounded')
  const [group, setGroup] = useState('')
  const [list, setList] = useState(cards)
  useEffect(() => {
    atlasApi.entities(bookId).then((d) => setList(d?.entities || [])).catch(() => setList(cards))
  }, [bookId, rev]) // eslint-disable-line react-hooks/exhaustive-deps
  const W = 960
  const H = 520
  const value = (e) => (measure === 'grounded' ? e.presence?.grounded || 0 : e.presence?.density || 0)
  const blocks = useMemo(() => {
    const shown = list.filter((e) => inGroup(cfg, group, e.id) && value(e) > 0)
    const cats = CATEGORIES.filter((c) => c.kinds.length).map((c) => ({ key: c.key, title: c.title, cards: shown.filter((e) => c.kinds.includes(e.kind)) }))
      .map((c) => ({ ...c, value: c.cards.reduce((s, e) => s + value(e), 0) }))
    return squarify(cats, W, H).map((c) => ({ ...c, items: squarify(c.cards.map((e) => ({ ...e, key: e.id, value: value(e) })), Math.max(0, c.w - 4), Math.max(0, c.h - 22)) }))
  }, [list, cfg, group, measure]) // eslint-disable-line react-hooks/exhaustive-deps
  const unit = measure === 'grounded' ? 'lugares en el texto' : 'fichas unidas'
  return (
    <section aria-label="Mapa de peso">
      <div className="atlas-actions" style={{ marginTop: 0 }}>
        <div className="atlas-seg is-solid" role="group" aria-label="Medida" style={{ margin: 0 }}>
          <button type="button" aria-pressed={measure === 'grounded'} onClick={() => setMeasure('grounded')}>Enraizamiento</button>
          <button type="button" aria-pressed={measure === 'density'} onClick={() => setMeasure('density')}>Densidad</button>
        </div>
        <GroupSelect cfg={cfg} value={group} onChange={setGroup} />
      </div>
      <p className="atlas-hint">{measure === 'grounded'
        ? 'Área = enraizamiento: los lugares de la ficha en el texto (menciones por regla y pasajes que anclaste; uno anclado sobre una mención cuenta una vez).'
        : 'Área = densidad: cuántas fichas distintas están unidas a esta por una relación tuya o confirmada.'}</p>
      {blocks.length === 0 && <p className="atlas-empty">Nada que pesar todavía con esta medida.</p>}
      {phone ? (
        <Board title="Mapa de peso">
        <ul className="atlas-notes-grid atlas-list" aria-label="Fichas por peso">
          {blocks.flatMap((c) => c.items).sort((x, y) => y.value - x.value).map((e) => (
            <li key={e.id}><button type="button" className="atlas-row" onClick={() => onOpen?.(e)}>
              <span className="atlas-row-name">{e.name}</span><span className="atlas-row-meta">{kindLabel(e.kind)} · {e.value} {unit}</span>
            </button></li>
          ))}
        </ul>
        </Board>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="atlas-drawing atlas-treemap" role="img" aria-label={`Mapa de peso por ${measure === 'grounded' ? 'enraizamiento' : 'densidad'}`}>
          {blocks.map((c) => (
            <g key={c.key}>
              <rect x={c.x + 1} y={c.y + 1} width={Math.max(0, c.w - 2)} height={Math.max(0, c.h - 2)} className="atlas-tm-cat" />
              <text x={c.x + 8} y={c.y + 15} className="atlas-axis">{c.title.toUpperCase()} · {c.value}</text>
              {c.items.map((e) => (
                <g key={e.id} className="atlas-tm-item" role="button" tabIndex={0} aria-label={`${e.name}: ${e.value} ${unit}`}
                  onClick={() => onOpen?.(e)} onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === ' ') && onOpen?.(e)}>
                  <rect x={c.x + 2 + e.x} y={c.y + 20 + e.y} width={Math.max(0, e.w - 2)} height={Math.max(0, e.h - 2)} className={`atlas-tm-cell is-${e.origin === 'generated_unconfirmed' ? 'g' : 'm'}`} />
                  {e.w > 46 && e.h > 22 && (
                    <text x={c.x + 7 + e.x} y={c.y + 34 + e.y} className="atlas-tm-label">
                      {e.name.length > e.w / 7 ? `${e.name.slice(0, Math.max(3, Math.floor(e.w / 7) - 1))}…` : e.name}
                      <tspan x={c.x + 7 + e.x} dy="13" className="atlas-tm-value">{e.value}</tspan>
                    </text>
                  )}
                  <title>{e.name}: {e.value} {unit}</title>
                </g>
              ))}
            </g>
          ))}
        </svg>
      )}
    </section>
  )
}
