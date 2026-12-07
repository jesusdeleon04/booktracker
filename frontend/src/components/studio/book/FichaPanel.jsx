import { useEffect, useId, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ChevronDown, ImagePlus, PenLine, X } from 'lucide-react'
import { EDITION_LIST } from '../../../reading/editions'
import { look as lookCopy, studioBook as copy } from '../../../lib/copy'
import { levelName } from '../../../lib/outline'
import DesignControls from './DesignControls'
import { Tags } from './BookData'
import { WORK_TYPES, typeOf } from '../../../lib/workTypes'

const SUMMARY_MAX = 160

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="kicker mb-1.5 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
    </label>
  )
}

/** One group of the sheet that opens and closes (a real button with aria-expanded). */
function Group({ id: name, title, open, onToggle, children }) {
  const id = useId()
  return (
    <section className="border-b border-line" data-group={name}>
      <h3>
        <button type="button" className="wk-touch flex w-full items-center justify-between gap-2 py-3 text-left font-display text-xl" aria-expanded={open} aria-controls={id} onClick={onToggle}>
          {title}
          <ChevronDown size={18} aria-hidden="true" className={`text-ink-3 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
        </button>
      </h3>
      <div id={id} hidden={!open} className="space-y-4 pb-5">
        {children}
      </div>
    </section>
  )
}

/** An editorial piece chosen in the index: its words and where it goes. */
function Piece({ node, onChange }) {
  const kind = copy.matter[node.matterKind] || copy.levels.matter
  return (
    <div className="space-y-3 rounded-2xl border border-line bg-surface-2/60 p-4">
      <p className="kicker">{copy.selected} · {kind}</p>
      <Field label={copy.matterTitle}>
        <input className="field" maxLength={300} value={node.title} placeholder={kind} onChange={(e) => onChange(node.key, { title: e.target.value })} />
      </Field>
      <Field label={copy.matterBody} hint={node.matterKind === 'credits' ? copy.creditsHint : !node.body ? copy.matterEmpty : undefined}>
        <textarea className="field" rows={7} maxLength={40000} value={node.body || ''} onChange={(e) => onChange(node.key, { body: e.target.value })} />
      </Field>
      <Field label={copy.matterZone}>
        <select className="field" value={node.zone || 'front'} onChange={(e) => onChange(node.key, { zone: e.target.value })}>
          {Object.entries(copy.zones).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </Field>
    </div>
  )
}

const NOTES_MAX = 4000

/** A chapter's own aim (words) and the author's notes on it: only for the author, never printed. */
function ChapterAims({ node, onChange }) {
  const goal = Number(node.extra?.goal) || 0
  const notes = node.extra?.notes || ''
  const [value, setValue] = useState(goal ? String(goal) : '')
  const words = node.words || 0
  const set = (patch) => onChange(node.key, (n) => {
    const extra = { ...(n.extra || {}), ...patch }
    for (const k of Object.keys(patch)) if (patch[k] == null || patch[k] === '') delete extra[k]
    return { extra }
  })
  return (
    <div className="mt-3 space-y-3">
      <Field label={copy.chapterGoal}>
        <input
          className="field"
          type="number"
          min="0"
          step="100"
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => set({ goal: Number(value) > 0 ? Math.min(500000, Math.round(Number(value))) : null })}
        />
      </Field>
      {goal > 0 && (
        <div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(words, goal)} aria-label={copy.chapterGoal}>
            <div className="h-full bg-accent" style={{ width: `${Math.min(100, (words / goal) * 100)}%` }} />
          </div>
          <p className="mt-1 text-xs text-ink-2">{copy.progress.of(words, goal)}</p>
        </div>
      )}
      <Field label={copy.chapterNotes} hint={copy.chapterNotesHint}>
        <textarea className="field" rows={5} maxLength={NOTES_MAX} value={notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
    </div>
  )
}

/** The item chosen in the index: its name, its summary for the cards, whether it is read. */
function Selected({ at, onChange, onTags }) {
  const { categoryId: bookId } = useParams()
  if (!at) return <p className="rounded-2xl border border-dashed border-line-strong p-4 text-sm text-ink-2">{copy.pickSomething}</p>
  const { node, depth } = at
  if (node.kind === 'matter') return <Piece node={node} onChange={onChange} />
  const name = copy.levels[levelName(node, depth)]
  const title = node.title || (node.kind === 'section' ? copy.untitledPart : copy.untitled)
  const summary = node.extra?.summary || ''
  return (
    <div className="rounded-2xl border border-line bg-surface-2/60 p-4">
      <p className="kicker mb-1">{copy.selected} · {name}</p>
      {node.kind === 'section' ? (
        <Field label={copy.rename}>
          <input className="field" maxLength={300} value={node.title} onChange={(e) => onChange(node.key, { title: e.target.value })} />
        </Field>
      ) : (
        <p className="font-display text-2xl leading-tight">{title}</p>
      )}
      {node.guest && <p className="wk-guest mt-1 text-sm">{copy.guestFrom(node.home)} · {copy.guestHint}</p>}
      {node.kind === 'writing' && (
        <p className="mt-1 font-mono text-[11px] text-ink-3">
          {copy.words(node.words || 0)} · {copy.status[node.status] || copy.status.draft}
        </p>
      )}
      <div className="mt-3">
        <Field label={copy.summary} hint={copy.summaryHint}>
          <textarea
            className="field"
            rows={3}
            maxLength={SUMMARY_MAX}
            value={summary}
            placeholder={node.excerpt || ''}
            aria-label={copy.summaryOf(title)}
            onChange={(e) => onChange(node.key, (n) => ({ extra: { ...(n.extra || {}), summary: e.target.value } }))}
          />
        </Field>
        <p className="mt-1 text-right font-mono text-[11px] text-ink-3">{summary.length}/{SUMMARY_MAX}</p>
      </div>
      {node.kind === 'writing' && <ChapterAims key={node.key} node={node} onChange={onChange} />}
      {node.kind === 'writing' && onTags && (
        <div className="mt-3">
          <Tags label={copy.tagsLabel} add={copy.addWritingTag} values={node.tags || []} onChange={(tags) => onTags(node, tags)} />
        </div>
      )}
      {node.kind === 'writing' && (
        <Link to={bookId ? `/estudio/libro/${bookId}/escrito/${node.writingId}` : `/estudio/escrito/${node.writingId}`} className="btn btn-sm wk-touch mt-2">
          <PenLine size={14} /> {copy.openWriting}
        </Link>
      )}
    </div>
  )
}

/** The sheet of the book, grouped: cover and spine, edition, front matter, state and kind. */
export default function FichaPanel({ form, edit, selected, onNode, onCover, onLook, design, onDesign, extras = [], onTags, reveal, onType, onPieces }) {
  const [open, setOpen] = useState(() => new Set(['cover']))
  const groups = useRef(null)
  // a band above or below asks for one of the groups: open it and bring it into view
  useEffect(() => {
    if (!reveal) return
    setOpen((s) => new Set(s).add(reveal.id))
    requestAnimationFrame(() => groups.current?.querySelector(`[data-group="${reveal.id}"]`)?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }))
  }, [reveal])
  const toggle = (k) => setOpen((s) => {
    const n = new Set(s)
    n.has(k) ? n.delete(k) : n.add(k)
    return n
  })
  return (
    <div className="space-y-5">
      <Selected at={selected} onChange={onNode} onTags={onTags} />
      <div>
        <Field label={copy.titleLabel}>
          <input className="field" maxLength={200} value={form.title} onChange={(e) => edit({ title: e.target.value })} />
        </Field>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <Field label={copy.subtitleLabel}>
            <input className="field" maxLength={200} value={form.subtitle} onChange={(e) => edit({ subtitle: e.target.value })} />
          </Field>
          <Field label={copy.authorLabel}>
            <input className="field" maxLength={120} value={form.author} onChange={(e) => edit({ author: e.target.value })} />
          </Field>
        </div>
      </div>

      <div className="border-t border-line" ref={groups}>
        <Group title={copy.sections.cover} open={open.has('cover')} onToggle={() => toggle('cover')}>
          <div className="flex items-center gap-3">
            {form.cover ? (
              <img src={form.cover.url} alt="" className="h-24 w-16 rounded-[3px] object-cover shadow" />
            ) : (
              <span className="grid h-24 w-16 place-items-center rounded-[3px] border border-dashed border-line-strong text-ink-3">
                <ImagePlus size={18} />
              </span>
            )}
            <div className="min-w-0 flex-1">
              {!form.cover && <p className="mb-2 text-xs text-ink-3">{copy.coverAuto}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-sm wk-touch" onClick={onCover}>
                  {form.cover ? copy.coverChange : copy.coverChoose}
                </button>
                <button type="button" className="btn btn-sm wk-touch" onClick={onLook}>
                  {lookCopy.open}
                </button>
                {form.cover && (
                  <button type="button" className="btn btn-ghost btn-sm wk-touch" onClick={() => edit({ cover: null })}>
                    <X size={14} /> {copy.coverRemove}
                  </button>
                )}
              </div>
            </div>
          </div>
        </Group>

        <Group id="edition" title={copy.sections.edition} open={open.has('edition')} onToggle={() => toggle('edition')}>
          <div className="grid grid-cols-1 gap-2">
            {EDITION_LIST.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => edit({ edition: e.id })}
                aria-pressed={form.edition === e.id}
                className={`rounded-2xl border p-3 text-left transition ${form.edition === e.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface-2'}`}
              >
                <span className="flex items-center gap-2 font-display text-lg">
                  <span className="h-3 w-3 rounded-full border border-line-strong" style={{ background: e.paper.bg }} /> {e.name}
                </span>
                <span className="mt-0.5 block text-xs text-ink-3">{e.note}</span>
              </button>
            ))}
          </div>
          {design && <DesignControls edition={form.edition} chosen={design} onChange={onDesign} />}
        </Group>

        <Group title={copy.sections.front} open={open.has('front')} onToggle={() => toggle('front')}>
          <Field label={copy.dedicationLabel} hint={copy.dedicationHint}>
            <textarea className="field" rows={2} maxLength={4000} value={form.dedication} onChange={(e) => edit({ dedication: e.target.value })} />
          </Field>
          <Field label={copy.epigraphLabel} hint={copy.epigraphHint}>
            <textarea className="field" rows={3} maxLength={4000} value={form.epigraph} onChange={(e) => edit({ epigraph: e.target.value })} />
          </Field>
          <Field label={copy.prefaceLabel} hint={copy.prefaceHint}>
            <textarea className="field" rows={6} maxLength={20000} value={form.preface} onChange={(e) => edit({ preface: e.target.value })} />
          </Field>
        </Group>

        {extras.map((x) => (
          <Group key={x.id} id={x.id} title={copy.sections[x.id]} open={open.has(x.id)} onToggle={() => toggle(x.id)}>
            {open.has(x.id) ? x.render() : null}
          </Group>
        ))}

        <Group title={copy.sections.state} open={open.has('state')} onToggle={() => toggle('state')}>
          <Field label={copy.bookState}>
            <select className="field" value={form.state || ''} onChange={(e) => edit({ state: e.target.value })}>
              {Object.entries(copy.states).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label={copy.bookKind} hint={typeOf(form.kind) ? WORK_TYPES[typeOf(form.kind)].hint : copy.typeHint}>
            <select className="field" value={typeOf(form.kind) || form.kind || ''} onChange={(e) => (typeOf(e.target.value) ? onType?.(e.target.value) : edit({ kind: e.target.value }))}>
              <option value="">{copy.noType}</option>
              {form.kind && !typeOf(form.kind) && <option value={form.kind}>{form.kind}</option>}
              {Object.entries(WORK_TYPES).map(([v, t]) => (
                <option key={v} value={v}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>
          {typeOf(form.kind) && onPieces && (
            <button type="button" className="btn btn-sm wk-touch" onClick={() => onPieces(WORK_TYPES[typeOf(form.kind)].pieces)}>
              {copy.addTypePieces}
            </button>
          )}
        </Group>
      </div>
    </div>
  )
}
