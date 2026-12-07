import { studioBook as copy } from '../../../lib/copy'

/** Dedication, epigraph and preface, written on the book's own paper. */
export default function Preliminaries({ form, edit }) {
  const leaf = (key, label, hint, rows, max) => (
    <label className={`wk-leaf wk-leaf-${key} mb-6 block`}>
      <span className="kicker mb-1.5 block">{label}</span>
      <textarea className="field w-full" rows={rows} maxLength={max} value={form[key]} placeholder={hint} aria-label={label} onChange={(e) => edit({ [key]: e.target.value })} />
    </label>
  )
  return (
    <div>
      {leaf('dedication', copy.dedicationLabel, copy.dedicationHint, 3, 4000)}
      {leaf('epigraph', copy.epigraphLabel, copy.epigraphHint, 4, 4000)}
      {leaf('preface', copy.prefaceLabel, copy.prefaceHint, 12, 20000)}
    </div>
  )
}
