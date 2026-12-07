import { useEffect, useRef, useState } from 'react'
import { BODY_FONTS, LEADINGS, MARGINS, SIZES, TRIMS, resolveDesign } from '../../../lib/print/design'
import { studioBook as copy } from '../../../lib/copy'

const d = copy.design

function Choice({ label, value, options, onChange }) {
  return (
    <fieldset>
      <legend className="kicker mb-1.5">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, text, hint]) => (
          <button key={v} type="button" className="wk-chip wk-touch" aria-pressed={value === v} onClick={() => onChange(v)} title={hint}>
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function Select({ label, value, options, onChange }) {
  return (
    <label className="block">
      <span className="kicker mb-1.5 block">{label}</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

/** A longer text saved a moment after the person stops (and when they leave the box). */
function LaterText({ label, value, max, rows, onSave }) {
  const [text, setText] = useState(value || '')
  const timer = useRef(null)
  const saved = useRef(value || '')
  const save = (t) => {
    clearTimeout(timer.current)
    if (t !== saved.current) {
      saved.current = t
      onSave(t)
    }
  }
  const latest = useRef(text)
  latest.current = text
  useEffect(() => () => save(latest.current), []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className="block">
      <span className="kicker mb-1.5 block">{label}</span>
      <textarea
        className="field"
        rows={rows}
        maxLength={max}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          clearTimeout(timer.current)
          const t = e.target.value
          timer.current = setTimeout(() => save(t), 900)
        }}
        onBlur={() => save(text)}
      />
    </label>
  )
}

/** How the book is set on paper: everything starts from the edition's style; a choice refines it. */
export default function DesignControls({ edition, chosen, onChange }) {
  const now = resolveDesign(edition, chosen)
  const set = (key) => (value) => onChange({ [key]: value })
  const fonts = Object.entries(BODY_FONTS)
  return (
    <div className="space-y-4 border-t border-line pt-4">
      <Choice label={d.trim} value={now.trim} onChange={set('trim')} options={Object.entries(TRIMS).map(([v, t]) => [v, t.label, t.hint])} />
      <p className="-mt-2 text-xs text-ink-3">{TRIMS[now.trim].hint}</p>
      <Choice label={d.margins} value={now.margins} onChange={set('margins')} options={Object.entries(MARGINS).map(([v, m]) => [v, m.label])} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <Select label={d.bodyFont} value={now.bodyFont} options={fonts} onChange={set('bodyFont')} />
        <Select label={d.titleFont} value={now.titleFont} options={fonts} onChange={set('titleFont')} />
      </div>
      <Choice label={d.size} value={now.size} onChange={set('size')} options={SIZES.map((s) => [s, `${s} pt`])} />
      <Choice label={d.leading} value={now.leading} onChange={set('leading')} options={Object.entries(LEADINGS).map(([v, l]) => [v, l.label])} />
      <div>
        {['justify', 'indent', 'dropcap'].map((k) => (
          <label key={k} className="wk-touch flex items-center gap-3 py-1">
            <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={now[k]} onChange={(e) => set(k)(e.target.checked)} />
            <span>{d[k]}</span>
          </label>
        ))}
      </div>
      <Choice label={d.columns} value={now.columns} onChange={set('columns')} options={[[1, d.oneColumn], [2, d.twoColumns]]} />
      <LaterText label={d.headerText} value={chosen.headerText} max={120} rows={1} onSave={set('headerText')} />
      <LaterText label={d.footerText} value={chosen.footerText} max={120} rows={1} onSave={set('footerText')} />
      <Choice label={d.separator} value={now.separator} onChange={set('separator')} options={Object.entries(d.separators)} />
      <Choice label={d.cover} value={now.cover} onChange={set('cover')} options={Object.entries(d.covers)} />
      <LaterText label={d.backText} value={chosen.backText} max={1200} rows={4} onSave={set('backText')} />
      <LaterText label={d.aboutText} value={chosen.aboutText} max={600} rows={3} onSave={set('aboutText')} />
      <p className="text-xs text-ink-3">{d.note}</p>
      <button type="button" className="btn btn-ghost btn-sm wk-touch" onClick={() => onChange({ reset: true })}>
        {d.reset}
      </button>
    </div>
  )
}
