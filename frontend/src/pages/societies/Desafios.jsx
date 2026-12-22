import { useCallback, useEffect, useState } from 'react'
import { societiesApi } from '../../lib/societies/api'
import { PRESETS, PRESET_GROUPS, presetForm } from '../../lib/societies/presets'
import { Head, useSociety } from './shared'

/** Small goals are counted stroke by stroke and on a notched line; large ones on a plain bar. */
function Progress({ row }) {
  const pct = Math.min(100, (row.done / row.goal) * 100)
  const notched = row.goal <= 30
  return (
    <>
      {notched && row.done > 0 && (
        <div className="soc-tally" aria-hidden="true">
          {Array.from({ length: Math.ceil(row.done / 5) }, (_, g) => {
            const n = Math.min(5, row.done - g * 5)
            return <span key={g} className={n === 5 ? 'is-five' : ''}>{Array.from({ length: Math.min(n, 4) }, (_, i) => <i key={i} />)}</span>
          })}
        </div>
      )}
      <div className="soc-progress" role="progressbar" aria-label={row.title} aria-valuemin={0} aria-valuemax={row.goal} aria-valuenow={row.done}>
        <i style={{ width: `${pct}%` }} />
        {notched && Array.from({ length: row.goal - 1 }, (_, i) => <b key={i} style={{ left: `${((i + 1) / row.goal) * 100}%` }} />)}
      </div>
    </>
  )
}

function Challenge({ row, guardian, run, societyId }) {
  const [note, setNote] = useState('')
  return (
    <article className="soc-parch soc-nailed soc-challenge">
      <h3>{row.title}</h3>
      <p className="soc-label">{row.done} de {row.goal}{row.unit ? ` ${row.unit}` : ''}</p>
      <Progress row={row} />
      {row.hands.length > 0 && <p className="soc-hands">{row.hands.join(', ')}</p>}
      {row.notes.map((n, i) => <p key={i} className="soc-note-small">«{n.note}» — {n.by}</p>)}
      <span className="soc-stamp">{row.completed ? 'Cumplido' : 'Activo'}</span>
      {!row.completed && (
        <form className="soc-row" onSubmit={(e) => { e.preventDefault(); run(async () => { await societiesApi.mark(societyId, row.id, note); setNote('') }) }}>
          <input className="soc-input" style={{ flex: '1 1 100%' }} value={note} maxLength={160} onChange={(e) => setNote(e.target.value)} placeholder="Nota (opcional)" aria-label={`Nota para ${row.title}`} />
          <button type="submit" className="soc-btn is-small">Sumar uno</button>
          {row.mine > 0 && <button type="button" className="soc-btn is-ghost is-small" onClick={() => run(() => societiesApi.unmark(societyId, row.id))}>Retirar el mío</button>}
        </form>
      )}
      {guardian && <button type="button" className="soc-btn is-danger is-small" onClick={() => { if (window.confirm(`¿Borrar el reto «${row.title}»?`)) run(() => societiesApi.removeChallenge(societyId, row.id)) }}>Borrar reto</button>}
    </article>
  )
}

/** Desafíos: retos que la sociedad cumple junta. Sin rachas, sin puntos, sin castigos. */
export default function Desafios() {
  const { society } = useSociety()
  const guardian = society.role !== 'member'
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [form, setForm] = useState({ title: '', goal: '', unit: '' })
  const [preset, setPreset] = useState(null)
  const themes = society.topics.filter((t) => !t.general)
  const [topic, setTopic] = useState(themes[0]?.name || 'un mismo tema')
  const choose = (p, name = topic) => { setPreset(p?.id || null); setForm(p ? presetForm(p, { topic: name, members: society.members }) : { title: '', goal: '', unit: '' }) }
  const active = (p) => (rows || []).some((r) => !r.completed && r.title === presetForm(p, { topic, members: society.members }).title)
  const load = useCallback(() => societiesApi.challenges(society.id).then(setRows), [society.id])
  useEffect(() => { load().catch((e) => setError(e.message)) }, [load])
  const run = async (fn) => { setError(null); try { await fn(); await load() } catch (e) { setError(e.message) } }
  return (
    <main className="soc-wrap">
      <Head title="Desafíos">Retos que la sociedad cumple junta.</Head>
      {error && <p className="soc-error" role="alert">{error}</p>}
      <section className="soc-wood" aria-label="Retos cooperativos">
        <h2 className="soc-plate">Retos cooperativos</h2>
        {rows && rows.length === 0 && <p className="soc-center">El tablero está libre.{guardian ? '' : ' Un Guardián puede clavar el primer reto.'}</p>}
        <div className="soc-board-grid">
          {(rows || []).map((r) => <Challenge key={r.id} row={r} guardian={guardian} run={run} societyId={society.id} />)}
        </div>
      </section>
      {guardian && (
        <section className="soc-wood" aria-label="Proponer un desafío">
          <h2 className="soc-plate">Proponer un desafío</h2>
          <div className="soc-row soc-center">
            {themes.length > 0 && <label className="soc-row"><span>Tema</span>
              <select className="soc-select" style={{ width: 'auto' }} value={topic} onChange={(e) => { setTopic(e.target.value); const p = PRESETS.find((x) => x.id === preset); if (p?.title.includes('{tema}')) choose(p, e.target.value) }}>
                {themes.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
              </select></label>}
            <button type="button" className="soc-tab" aria-pressed={!preset} onClick={() => choose(null)}>Crear uno propio</button>
          </div>
          {PRESET_GROUPS.map((g) => (
            <div key={g} role="group" aria-label={g}>
              <p className="soc-label soc-center">{g}</p>
              <div className="soc-presets">
                {PRESETS.filter((p) => p.group === g).map((p) => (
                  <button key={p.id} type="button" className="soc-parch soc-preset" aria-pressed={preset === p.id} disabled={active(p)} onClick={() => choose(p)}>
                    <strong>{presetForm(p, { topic, members: society.members }).title}</strong>
                    <span className="soc-label">{active(p) ? 'En el tablero' : `${presetForm(p, { members: society.members }).goal} ${p.unit}`}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          <form className="soc-parch soc-stack" onSubmit={(e) => { e.preventDefault(); run(async () => { await societiesApi.createChallenge(society.id, { ...form, goal: Number(form.goal) }); setForm({ title: '', goal: '', unit: '' }); setPreset(null) }) }}>
                        <input className="soc-input" value={form.title} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Título del reto" aria-label="Título del reto" />
            <div className="soc-row">
              <input className="soc-input" style={{ flex: '1 1 90px' }} type="number" min="1" max="500" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} placeholder="Meta" aria-label="Meta" />
              <input className="soc-input" style={{ flex: '2 1 130px' }} value={form.unit} maxLength={40} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="Qué se cuenta" aria-label="Qué se cuenta" />
            </div>
            <button type="submit" className="soc-btn is-small" disabled={form.title.trim().length < 3 || !form.goal}>Clavar en el tablero</button>
          </form>
        </section>
      )}
      <div className="soc-board-foot">
        <aside className="soc-parch soc-nailed">
          <p className="soc-label">Reglas de la casa</p>
          <p>Sin puntuaciones. Cooperativo. Al completarse, se asienta en el cuaderno de actas.</p>
        </aside>
      </div>
    </main>
  )
}
