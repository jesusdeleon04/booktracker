// The two horizontal bands of the desk: the design above (the choices used most, one click away) and the
// progress below. The full lists live in the sheet on the right; each band has a button that takes you there.
import { useEffect } from 'react'
import { SlidersHorizontal, Target } from 'lucide-react'
import { EDITION_LIST } from '../../../reading/editions'
import { BODY_FONTS, LEADINGS, MARGINS, SIZES, TRIMS, resolveDesign } from '../../../lib/print/design'
import { studioBook as copy } from '../../../lib/copy'
import { bookTotals, localDay } from './BookData'
import { WORK_TYPES, typeOf } from '../../../lib/workTypes'

const d = copy.design
const g = copy.progress

function Pick({ label, value, options, onChange }) {
  return (
    <label className="wk-pick">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

export function DesignBand({ edition, design, onEdition, onChange, onMore, kind, onType }) {
  const now = resolveDesign(edition, design || {})
  const set = (key, number) => (v) => onChange({ [key]: number ? Number(v) : v })
  return (
    <div className="wk-band wk-band-top" role="toolbar" aria-label={copy.sections.edition}>
      <Pick label={copy.bookKind} value={typeOf(kind) || ''} options={[['', kind && !typeOf(kind) ? kind : copy.noType], ...Object.entries(WORK_TYPES).map(([v, t]) => [v, t.label])]} onChange={(v) => v && onType(v)} />
      <Pick label={d.base} value={edition} options={EDITION_LIST.map((e) => [e.id, e.name])} onChange={onEdition} />
      {design && (
        <>
          <Pick label={d.trim} value={now.trim} options={Object.entries(TRIMS).map(([v, t]) => [v, `${t.label} · ${t.hint}`])} onChange={set('trim')} />
          <Pick label={d.margins} value={now.margins} options={Object.entries(MARGINS).map(([v, m]) => [v, m.label])} onChange={set('margins')} />
          <Pick label={d.bodyFont} value={now.bodyFont} options={Object.entries(BODY_FONTS)} onChange={set('bodyFont')} />
          <Pick label={d.size} value={now.size} options={SIZES.map((s) => [s, `${s} pt`])} onChange={set('size', true)} />
          <Pick label={d.leading} value={now.leading} options={Object.entries(LEADINGS).map(([v, l]) => [v, l.label])} onChange={set('leading')} />
          <Pick label={d.columns} value={now.columns} options={[[1, d.oneColumn], [2, d.twoColumns]]} onChange={set('columns', true)} />
        </>
      )}
      <button type="button" className="btn btn-sm wk-band-more" onClick={onMore}>
        <SlidersHorizontal size={14} aria-hidden="true" /> {copy.moreDesign}
      </button>
    </div>
  )
}

function Bar({ value, max, label }) {
  return (
    <span className="wk-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(max, Math.max(0, value))}>
      <span style={{ width: `${Math.min(100, (Math.max(0, value) / max) * 100)}%` }} />
    </span>
  )
}

export function ProgressBand({ tree, loose, meta, onMeta, onMore }) {
  const { all, words, chars } = bookTotals(tree, loose)
  const day = localDay()
  const start = meta?.today?.date === day ? meta.today.start : null
  // the first look of the day sets where the day starts
  useEffect(() => {
    if (meta && start == null && all.length) onMeta({ today: { date: day, start: words } })
  }, [!meta, day, start]) // eslint-disable-line react-hooks/exhaustive-deps
  const today = start == null ? 0 : words - start
  return (
    <div className="wk-band wk-band-bottom">
      <span>
        <strong>{words.toLocaleString('es-ES')}</strong> {g.words.toLowerCase()}
      </span>
      <span>
        <strong>{chars.toLocaleString('es-ES')}</strong> {g.chars.toLowerCase()}
      </span>
      <span>
        <strong>{all.length}</strong> {g.chapters.toLowerCase()}
      </span>
      {meta?.goal > 0 && (
        <span className="wk-band-goal">
          <Bar value={words} max={meta.goal} label={g.goal} /> {g.of(words, meta.goal)}
        </span>
      )}
      <span className="wk-band-goal">
        {meta?.dailyGoal > 0 && <Bar value={today} max={meta.dailyGoal} label={g.dailyGoal} />}
        {g.today(today, meta?.dailyGoal || 0)}
      </span>
      <button type="button" className="btn btn-ghost btn-sm wk-band-more" onClick={onMore}>
        <Target size={14} aria-hidden="true" /> {copy.goals}
      </button>
    </div>
  )
}
