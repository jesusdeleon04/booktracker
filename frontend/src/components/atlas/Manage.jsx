import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { values } from '../../lib/atlas/vocab'
import { CATEGORIES } from '../../lib/atlas/sky'
import { kindLabel } from './Cards'
import { BASE_REL, BASE_STAGE, useAtlasConfig } from './Editing'
import { GroupSelect, inGroup } from './Analysis'
import { OriginTag } from './Origin'
import AtlasSelect from './AtlasSelect'
import Board from './Board'

const TARGET = { entity: 'la ficha', relation: 'una relación', order: 'un orden', evidence: 'una cita', alias: 'otro nombre', finding: 'un hallazgo', config: 'los menús del libro' }
const YOU = { create: 'Creaste', update: 'Cambiaste', move: 'Moviste', delete: 'Borraste', dismiss: 'Descartaste', accept: 'Aceptaste', lock: 'Fijaste',
  unlock: 'Soltaste', merge: 'Uniste a', split: 'Separaste un nombre de', alias_add: 'Añadiste otro nombre a', alias_remove: 'Quitaste un nombre de',
  unlink: 'Quitaste', postpone: 'Pospusiste', undo: 'Deshiciste un cambio de', keep: 'Conservaste', reassign: 'Reasignaste' }
const IT = { create: 'El Atlas creó', update: 'El Atlas cambió', delete: 'El Atlas borró' }
const UNDOABLE = new Set(['create', 'update', 'move', 'accept', 'lock', 'unlock', 'delete', 'dismiss', 'alias_add', 'alias_remove', 'split', 'merge', 'unlink'])

/** Bloque A · the history of the book's Atlas (atlas_changes), newest first, with «Deshacer» where it can be undone. */
export function History({ bookId, names = {} }) {
  const rev = useAtlasRevision(bookId)
  const [rows, setRows] = useState(null)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    atlasApi.changes(bookId).then((d) => setRows(d?.changes || [])).catch(() => setRows([]))
  }, [bookId, rev])
  if (!rows) return <p className="atlas-hint">Abriendo el historial…</p>
  if (!rows.length) return <p className="atlas-empty">Aún no hay cambios en el Atlas de este libro.</p>
  return (
    <section className="atlas-sheet" aria-label="Historial">
      <p className="atlas-hint">Cada cambio tuyo queda aquí. «Deshacer» devuelve las cosas a como estaban; se deshace del último hacia atrás en cada ficha.</p>
      <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
      <Board title="Historial">
      <ul className="atlas-notes-grid is-wide atlas-tl-list">
        {rows.map((c) => {
          const what = c.after?.name || c.before?.name || (c.target === 'evidence' ? names[c.after?.targetId] : names[c.targetId]) || ''
          const verb = c.actor === 'motor' ? IT[c.action] || `El Atlas: ${c.action}` : YOU[c.action] || c.action
          return (
            <li key={c.id} className={c.undone ? 'is-undone' : ''}>
              <div className="atlas-tl-row">
                <span className="atlas-method">{new Date(c.createdAt).toLocaleString()}</span>
                <span>{verb} {TARGET[c.target] || c.target}{what ? ` ${c.target === 'evidence' ? 'de' : ''} «${what}»`.replace('  ', ' ') : ''}</span>
                {c.undone && <span className="atlas-method">deshecho</span>}
                {!c.undone && c.actor === 'autor' && UNDOABLE.has(c.action) && (
                  <button type="button" className="atlas-btn is-sm" onClick={async () => {
                    try {
                      await atlasApi.undo(bookId, c.id)
                      setMsg('Deshecho.')
                    } catch (e) {
                      setMsg(e?.message || 'No se pudo deshacer.')
                    }
                  }}>Deshacer</button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      </Board>
    </section>
  )
}

function TypeList({ title, items, base, baseLabels, onSave, withDirection }) {
  const [rows, setRows] = useState(items)
  const [err, setErr] = useState('')
  useEffect(() => setRows(items), [items])
  const set = (i, patch) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  return (
    <section className="atlas-sheet" aria-label={title}>
      <div className="atlas-sec" style={{ marginTop: 0 }}>{title}</div>
      {rows.length === 0 && <p className="atlas-hint">Aún no tienes tipos propios aquí.</p>}
      {rows.map((t, i) => (
        <div key={t.key || `n${i}`} className="atlas-tl-form">
          <label>Nombre <input autoComplete="off" value={t.label} maxLength={40} onChange={(e) => set(i, { label: e.target.value })} aria-label={`Nombre del tipo ${i + 1}`} /></label>
          <label>Se apoya en
            <AtlasSelect value={t.base} onChange={(e) => set(i, { base: e.target.value })} aria-label={`Tipo base de ${t.label || 'el tipo nuevo'}`}>
              {base.map((b) => <option key={b} value={b}>{baseLabels[b] || b}</option>)}
            </AtlasSelect>
          </label>
          {withDirection && <label className="atlas-check"><input type="checkbox" checked={!!t.directed} onChange={(e) => set(i, { directed: e.target.checked })} /> con dirección</label>}
          <label className="atlas-check"><input type="checkbox" checked={!!t.hidden} onChange={(e) => set(i, { hidden: e.target.checked })} /> ocultar del menú</label>
        </div>
      ))}
      <div className="atlas-actions">
        <button type="button" className="atlas-btn is-sm" onClick={() => setRows((r) => [...r, { label: '', base: base[0], hidden: false }])}>Añadir uno</button>
        <button type="button" className="atlas-btn is-primary is-sm" onClick={async () => {
          try {
            setErr('')
            await onSave(rows.filter((r) => r.label.trim()))
          } catch (e) {
            setErr(e?.message || 'No se pudo guardar.')
          }
        }}>Guardar</button>
      </div>
      {err && <p className="atlas-hint" role="alert">{err}</p>}
    </section>
  )
}

/** Bloque A · the book's own menus: relation types and work stages, each resting on a base one of the system. */
export function Settings({ bookId }) {
  const cfg = useAtlasConfig(bookId)
  const [msg, setMsg] = useState('')
  return (
    <section aria-label="Menús del libro">
      <p className="atlas-lead">Añade, renombra u oculta tus propios tipos de relación y etapas de trabajo. Cada uno se apoya en uno de la lista base, que es el que usan el grafo, la cronología, la huella y los hallazgos.</p>
      <TypeList title="Tipos de relación" items={cfg.relationTypes || []} base={values('relation_type')} baseLabels={BASE_REL} withDirection
        onSave={async (rows) => { await atlasApi.putConfig(bookId, { relationTypes: rows }); setMsg('Tipos de relación guardados.') }} />
      <GroupsEditor bookId={bookId} cfg={cfg} onSaved={setMsg} />
      <TypeList title="Etapas de trabajo" items={cfg.stages || []} base={values('stage')} baseLabels={BASE_STAGE}
        onSave={async (rows) => { await atlasApi.putConfig(bookId, { stages: rows }); setMsg('Etapas guardadas.') }} />
      <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
    </section>
  )
}

/** Groups / families of cards or writings made by the author (filters for queries, network, footprint, table, weight). */
function GroupsEditor({ bookId, cfg, onSaved }) {
  const [rows, setRows] = useState(cfg.groups || [])
  const [cards, setCards] = useState([])
  const [writings, setWritings] = useState([])
  const [err, setErr] = useState('')
  useEffect(() => setRows(cfg.groups || []), [cfg.groups])
  useEffect(() => {
    atlasApi.entities?.(bookId)?.then((d) => setCards(d?.entities || [])).catch(() => {})
    atlasApi.table?.(bookId)?.then((d) => setWritings(d?.chapters || [])).catch(() => {})
  }, [bookId])
  const set = (i, patch) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  return (
    <section className="atlas-sheet" aria-label="Grupos">
      <div className="atlas-sec" style={{ marginTop: 0 }}>Grupos y familias</div>
      <p className="atlas-hint">Agrupa fichas (una trama, una familia, un bando) o escritos (una parte, una voz). Sirven de filtro en Consultas, Relaciones, Huella, Tabla y Peso.</p>
      {rows.map((g, i) => {
        const pool = g.type === 'escritos' ? writings.map((w) => ({ id: w.writingId, name: `${w.number}. ${w.title}` })) : cards
        return (
          <fieldset key={g.key || `n${i}`} className="atlas-group-edit">
            <legend className="atlas-sr">Grupo {i + 1}</legend>
            <div className="atlas-tl-form">
              <label>Nombre <input autoComplete="off" value={g.label} maxLength={40} onChange={(e) => set(i, { label: e.target.value })} aria-label={`Nombre del grupo ${i + 1}`} /></label>
              <label>De
                <AtlasSelect value={g.type} onChange={(e) => set(i, { type: e.target.value, members: [] })} aria-label={`Tipo del grupo ${i + 1}`}>
                  <option value="fichas">fichas</option><option value="escritos">escritos</option>
                </AtlasSelect>
              </label>
              <label className="atlas-check"><input type="checkbox" checked={!!g.hidden} onChange={(e) => set(i, { hidden: e.target.checked })} /> ocultar</label>
            </div>
            <div className="atlas-group-members" role="group" aria-label={`Miembros de ${g.label || 'el grupo'}`}>
              {pool.map((m) => (
                <label key={m.id} className="atlas-check">
                  <input type="checkbox" checked={(g.members || []).map(Number).includes(Number(m.id))}
                    onChange={(e) => set(i, { members: e.target.checked ? [...(g.members || []), m.id] : (g.members || []).filter((x) => Number(x) !== Number(m.id)) })} />
                  {m.name}
                </label>
              ))}
            </div>
          </fieldset>
        )
      })}
      <div className="atlas-actions">
        <button type="button" className="atlas-btn is-sm" onClick={() => setRows((r) => [...r, { label: '', type: 'fichas', members: [] }])}>Añadir grupo</button>
        <button type="button" className="atlas-btn is-primary is-sm" onClick={async () => {
          try {
            setErr('')
            await atlasApi.putConfig(bookId, { groups: rows.filter((g) => g.label.trim()) })
            onSaved?.('Grupos guardados.')
          } catch (e) {
            setErr(e?.message || 'No se pudo guardar.')
          }
        }}>Guardar grupos</button>
      </div>
      {err && <p className="atlas-hint" role="alert">{err}</p>}
    </section>
  )
}

const LIMIT = 60

/**
 * Bloque A · the cross table Fichas × Capítulos (a Code-Document Table): a row per card, a column per chapter in reading
 * order, each cell with its count and its weight in the row (a bar and a number: not only colour), totals per row and
 * column, sortable; a cell opens its quotes, which jump to the passage.
 */
export function CrossTable({ bookId, onOpen }) {
  const rev = useAtlasRevision(bookId)
  const [data, setData] = useState(null)
  const [cat, setCat] = useState('')
  const [sort, setSort] = useState('total')
  const [more, setMore] = useState(false)
  const [cell, setCell] = useState(null)
  const [detail, setDetail] = useState(null)
  const cfg = useAtlasConfig(bookId)
  const [group, setGroup] = useState('')
  useEffect(() => {
    atlasApi.table(bookId).then(setData).catch(() => setData({ chapters: [], rows: [], columnTotals: [] }))
  }, [bookId, rev])
  useEffect(() => {
    setDetail(null)
    if (cell) atlasApi.cell(bookId, cell.entity, cell.writing).then(setDetail).catch(() => setDetail({ anchored: [], mentions: [] }))
  }, [bookId, cell, rev])
  const rows = useMemo(() => {
    const kinds = CATEGORIES.find((c) => c.key === cat)?.kinds
    const list = (data?.rows || []).filter((r) => (!kinds || kinds.includes(r.kind)) && inGroup(cfg, group, r.id))
    const by = sort === 'total' ? (r) => -r.total : sort === 'name' ? null : (r) => -(r.cells[Number(sort)] || 0)
    return by ? [...list].sort((a, b) => by(a) - by(b) || a.name.localeCompare(b.name)) : [...list].sort((a, b) => a.name.localeCompare(b.name))
  }, [data, cat, sort, cfg, group])
  if (!data) return <p className="atlas-hint">Calculando…</p>
  const chapters = data.chapters || []
  const shown = more ? rows : rows.slice(0, LIMIT)
  return (
    <section aria-label="Tabla Fichas por Capítulos">
      <div className="atlas-seg" role="group" aria-label="Qué fichas">
        <button type="button" aria-pressed={!cat} onClick={() => setCat('')}>Todas</button>
        {CATEGORIES.filter((c) => c.kinds.length).map((c) => (
          <button key={c.key} type="button" aria-pressed={cat === c.key} onClick={() => setCat(c.key)}>{c.title}</button>
        ))}
      </div>
      <GroupSelect cfg={cfg} value={group} onChange={setGroup} />
      {rows.length === 0 ? (
        <p className="atlas-empty">Ninguna ficha de este tipo aparece aún en el texto.</p>
      ) : (
        <div className="atlas-sheet atlas-foot-wrap">
          <table className="atlas-cross">
            <thead>
              <tr>
                <th scope="col"><button type="button" onClick={() => setSort('name')} aria-pressed={sort === 'name'}>Ficha</button></th>
                {chapters.map((ch, i) => (
                  <th key={ch.writingId} scope="col" title={ch.title}>
                    <button type="button" onClick={() => setSort(String(i))} aria-pressed={sort === String(i)} aria-label={`Ordenar por el capítulo ${ch.number}, ${ch.title}`}>{ch.number}</button>
                  </th>
                ))}
                <th scope="col"><button type="button" onClick={() => setSort('total')} aria-pressed={sort === 'total'}>Total</button></th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <th scope="row">
                    <button type="button" className="atlas-foot-name" onClick={() => onOpen?.(r)}>{r.name}</button>
                    <small>{kindLabel(r.kind)}</small>
                  </th>
                  {r.cells.map((n, i) => {
                    const pct = r.total ? Math.round((n / r.total) * 100) : 0
                    const on = cell?.entity === r.id && cell?.writing === chapters[i]?.writingId
                    return (
                      <td key={i} className={`${n ? 'is-on' : ''}${on ? ' is-sel' : ''}`}>
                        {n ? (
                          <button type="button" onClick={() => setCell({ entity: r.id, writing: chapters[i].writingId, name: r.name, chapter: chapters[i] })}
                            aria-label={`${r.name} en el capítulo ${i + 1}: ${n}, ${pct} % de la fila`}>
                            <span className="atlas-cross-n">{n}</span>
                            <span className="atlas-cross-bar" style={{ width: `${Math.max(8, pct)}%` }} aria-hidden="true" />
                            <span className="atlas-cross-pct">{pct} %</span>
                          </button>
                        ) : ''}
                      </td>
                    )
                  })}
                  <td className="atlas-cross-total">{r.total}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                {(data.columnTotals || []).map((n, i) => <td key={i} className="atlas-cross-total">{n}</td>)}
                <td className="atlas-cross-total">{data.total}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {rows.length > LIMIT && !more && <button type="button" className="atlas-btn is-sm" onClick={() => setMore(true)}>Ver las {rows.length - LIMIT} fichas restantes</button>}
      <p className="atlas-hint">{data.rule}</p>
      {cell && (
        <aside className="atlas-sheet atlas-reso-panel" aria-live="polite" aria-label={`${cell.name} en el capítulo ${cell.chapter.number}`}>
          <div className="atlas-actions" style={{ marginTop: 0 }}>
            <h3 className="atlas-name" style={{ margin: 0, fontSize: '1.4rem' }}>{cell.name} · capítulo {cell.chapter.number} «{cell.chapter.title}»</h3>
            <button type="button" className="atlas-btn is-sm" style={{ marginLeft: 'auto' }} onClick={() => setCell(null)} aria-label="Cerrar">×</button>
          </div>
          {!detail && <p className="atlas-hint">Leyendo…</p>}
          {detail && (
            <>
              {detail.anchored.length > 0 && <div className="atlas-sec">Citas ancladas por ti</div>}
              {detail.anchored.map((q) => (
                <blockquote key={q.id} className="atlas-quote is-small">«{q.quote}» <OriginTag row={q} />
                  <small><Link to={`/estudio/libro/${bookId}/escrito/${cell.writing}?cita=${q.start}-${q.end}`}>ir al pasaje</Link></small>
                </blockquote>
              ))}
              <div className="atlas-sec">Donde el texto la nombra ({detail.mentionCount})</div>
              {detail.mentions.map((q, i) => (
                <blockquote key={i} className="atlas-quote is-small">«{q.quote}»
                  <small><Link to={`/estudio/libro/${bookId}/escrito/${cell.writing}?cita=${q.start}-${q.end}`}>ir al pasaje</Link></small>
                </blockquote>
              ))}
            </>
          )}
        </aside>
      )}
    </section>
  )
}
