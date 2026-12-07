import { useEffect, useRef, useState } from 'react'
import { BookOpen, Download, Trash2, X } from 'lucide-react'
import { Link } from 'react-router'
import { ConfirmDialog } from '../../ui/Dialog'
import { Spinner } from '../../ui/Bits'
import { api, authHeaders } from '../../../lib/api'
import { shortDate } from '../../../lib/studio'
import { useStore } from '../../../store/useStore'
import { studioBook as copy } from '../../../lib/copy'

const m = copy.meta
const e = copy.editions
const g = copy.progress

/** A list of short labels: type one and press Enter; each has its own remove button. */
export function Tags({ label, values, onChange, add, max = 12 }) {
  const [text, setText] = useState('')
  const push = () => {
    const t = text.trim()
    setText('')
    if (t && !values.some((v) => v.toLowerCase() === t.toLowerCase())) onChange([...values, t].slice(0, max))
  }
  return (
    <div>
      <span className="kicker mb-1.5 block">{label}</span>
      <ul className="mb-2 flex flex-wrap gap-1.5">
        {values.map((v) => (
          <li key={v}>
            <button type="button" className="wk-chip wk-touch gap-1.5" onClick={() => onChange(values.filter((x) => x !== v))} aria-label={m.removeTag(v)}>
              {v} <X size={12} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <input
        className="field"
        value={text}
        maxLength={40}
        placeholder={add}
        aria-label={add}
        onChange={(ev) => setText(ev.target.value)}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ',') {
            ev.preventDefault()
            push()
          }
        }}
        onBlur={push}
      />
    </div>
  )
}

/** Description, tags and the people who worked on the book. */
export function BookMeta({ meta, onChange }) {
  const [description, setDescription] = useState(meta.description || '')
  const [people, setPeople] = useState(meta.collaborators || [])
  const savePeople = (list) => {
    setPeople(list)
    onChange({ collaborators: list.filter((p) => p.name.trim()) })
  }
  return (
    <div className="space-y-4">
      <label className="block">
        <span className="kicker mb-1.5 block">{m.description}</span>
        <textarea className="field" rows={3} maxLength={1000} value={description} onChange={(ev) => setDescription(ev.target.value)} onBlur={() => description !== (meta.description || '') && onChange({ description })} />
      </label>
      <Tags label={m.tags} add={m.addTag} values={meta.tags || []} onChange={(tags) => onChange({ tags })} />
      <div>
        <span className="kicker mb-1.5 block">{m.people}</span>
        <ul className="space-y-2">
          {people.map((p, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <input className="field min-w-0 flex-1" maxLength={120} value={p.name} aria-label={m.personName} placeholder={m.personName} onChange={(ev) => setPeople(people.map((x, k) => (k === i ? { ...x, name: ev.target.value } : x)))} onBlur={() => savePeople(people)} />
              <select className="field w-auto" value={p.role} aria-label={m.personRole} onChange={(ev) => savePeople(people.map((x, k) => (k === i ? { ...x, role: ev.target.value } : x)))}>
                {Object.entries(m.roles).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-ghost btn-icon btn-sm wk-touch" aria-label={m.removePerson(p.name)} onClick={() => savePeople(people.filter((_, k) => k !== i))}>
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-sm wk-touch mt-2" onClick={() => setPeople([...people, { name: '', role: 'proofreading' }])}>
          {m.addPerson}
        </button>
      </div>
      <p className="text-xs text-ink-3">{m.note}</p>
    </div>
  )
}

/** Saved editions: frozen copies of the book that can be read and downloaded, never changed. */
export function Editions({ bookId, flush }) {
  const toast = useStore((s) => s.toast)
  const [list, setList] = useState(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(null)
  const [gone, setGone] = useState(null)

  const load = () => api.get(`/studio/books/${bookId}/editions`).then((r) => setList(r.editions)).catch(() => setList([]))
  useEffect(() => {
    load()
  }, [bookId]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (key, fn) => {
    setBusy(key)
    try {
      await fn()
    } catch (err) {
      toast(err.message || e.failed, { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }
  const save = () =>
    run('save', async () => {
      await flush()
      const made = await api.post(`/studio/books/${bookId}/editions`, { note })
      setNote('')
      toast(e.saved(made.number), { tone: 'success' })
      await load()
    })
  const download = (ed, kind) =>
    run(`${kind}-${ed.id}`, async () => {
      if (kind === 'epub') {
        const res = await fetch(`/api/studio/editions/${ed.id}/file.epub`, { headers: authHeaders() })
        if (!res.ok) throw new Error(e.failed)
        const url = URL.createObjectURL(await res.blob())
        const a = document.createElement('a')
        a.href = url
        a.download = `${ed.title} (${e.name(ed.number)}).epub`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 4000)
        return
      }
      const book = await api.get(`/studio/editions/${ed.id}/read`)
      const named = { ...book, title: `${book.title}` }
      if (kind === 'pdf') await (await import('../../../lib/bookPdf')).downloadBookPdf(named)
      else await (await import('../../../lib/bookDocx')).downloadBookDocx(named)
    })

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-2">{e.intro}</p>
      <input className="field" maxLength={200} value={note} placeholder={e.note} aria-label={e.note} onChange={(ev) => setNote(ev.target.value)} />
      <button type="button" className="btn btn-primary btn-sm wk-touch" disabled={!!busy} onClick={save}>
        {busy === 'save' && <Spinner size={14} />} {e.save}
      </button>
      {list && list.length === 0 && <p className="text-sm text-ink-3">{e.none}</p>}
      <ul className="space-y-2">
        {(list || []).map((ed) => (
          <li key={ed.id} className="rounded-2xl border border-line p-3">
            <p className="font-display text-lg">
              {e.name(ed.number)}
              {ed.note ? ` · ${ed.note}` : ''}
            </p>
            <p className="wk-meta">{e.facts(shortDate(ed.createdAt), ed.chapters, ed.words)}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Link className="btn btn-sm wk-touch" to={`/leer/edicion/${ed.id}`}>
                <BookOpen size={14} /> {e.read}
              </Link>
              {['epub', 'pdf', 'docx'].map((k) => (
                <button key={k} type="button" className="btn btn-sm wk-touch" disabled={!!busy} onClick={() => download(ed, k)} aria-label={`${e[k]}, ${e.name(ed.number)}`}>
                  {busy === `${k}-${ed.id}` ? <Spinner size={14} /> : <Download size={14} />} {e[k]}
                </button>
              ))}
              <button type="button" className="btn btn-ghost btn-icon btn-sm wk-touch" onClick={() => setGone(ed)} aria-label={`${e.remove} ${e.name(ed.number)}`}>
                <Trash2 size={14} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={!!gone}
        onClose={() => setGone(null)}
        title={e.removeTitle}
        message={gone ? e.removeMessage(gone.number) : ''}
        confirmLabel={e.remove}
        danger
        onConfirm={() => {
          const target = gone
          setGone(null)
          run('del', async () => {
            await api.del(`/studio/editions/${target.id}`)
            await load()
          })
        }}
      />
    </div>
  )
}

/** How far along the book is. Pages are counted by laying out the print PDF, when asked. */
/** The author's own date (not UTC): a day of writing ends at their midnight. */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** The author's notebook for the book: notes, ideas and sources, one per line. Only the sources can be printed. */
export function Notebook({ meta, onChange }) {
  const [notes, setNotes] = useState(meta.notes || '')
  const [ideas, setIdeas] = useState((meta.ideas || []).join('\n'))
  const [sources, setSources] = useState((meta.sources || []).join('\n'))
  const lines = (t) => t.split('\n').map((x) => x.trim()).filter(Boolean)
  const box = (label, value, set, rows, key, shape, hint) => (
    <label className="block">
      <span className="kicker mb-1.5 block">{label}</span>
      <textarea className="field" rows={rows} maxLength={6000} value={value} onChange={(e) => set(e.target.value)} onBlur={() => onChange({ [key]: shape(value) })} />
      {hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
    </label>
  )
  return (
    <div className="space-y-3">
      {box(copy.notebook.notes, notes, setNotes, 5, 'notes', (t) => t, copy.notebook.private)}
      {box(copy.notebook.ideas, ideas, setIdeas, 4, 'ideas', lines, copy.notebook.perLine)}
      {box(copy.notebook.sources, sources, setSources, 4, 'sources', lines, copy.notebook.perLine)}
      <label className="wk-touch flex items-center gap-3">
        <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={!!meta.printSources} onChange={(e) => onChange({ sources: lines(sources), printSources: e.target.checked })} />
        <span>{copy.notebook.printSources}</span>
      </label>
    </div>
  )
}

/** The chapters that count (included, plus the loose ones) with their words and characters. */
export function bookTotals(tree, loose) {
  const writings = []
  const walk = (list, out) => (list || []).forEach((n) => (n.kind === 'writing' && n.included !== false && !out ? writings.push(n) : walk(n.children, out || n.included === false)))
  walk(tree, false)
  const all = [...writings, ...(loose || [])]
  return { all, words: all.reduce((n, w) => n + (w.words || 0), 0), chars: all.reduce((n, w) => n + (w.chars || 0), 0) }
}

export function Progress({ bookId, tree, loose, goal, onGoal, flush, dailyGoal, today, onMeta }) {
  const { all, words, chars } = bookTotals(tree, loose)
  const day = localDay()
  const startOfDay = today?.date === day ? today.start : null
  // the first look of the day sets where the day starts (only ever moves forward a day at a time)
  useEffect(() => {
    if (onMeta && startOfDay == null && all.length) onMeta({ today: { date: day, start: words } })
  }, [day, startOfDay]) // eslint-disable-line react-hooks/exhaustive-deps
  const todayWords = startOfDay == null ? 0 : words - startOfDay
  const [daily, setDaily] = useState(dailyGoal || '')
  const by = { draft: 0, revised: 0, final: 0 }
  all.forEach((w) => (by[w.status in by ? w.status : 'draft'] += 1))
  const [pages, setPages] = useState(null)
  const [value, setValue] = useState(goal || '')
  const live = useRef(true)
  useEffect(() => () => void (live.current = false), [])

  const count = async () => {
    setPages('busy')
    try {
      await flush()
      const book = await api.get(`/studio/books/${bookId}/read`)
      const { buildBookPdf } = await import('../../../lib/bookPdf')
      let n = null
      await buildBookPdf(book, { mode: 'print', onLayout: (l) => (n = l.pages.length) })
      if (live.current) setPages(n)
    } catch {
      if (live.current) setPages(null)
    }
  }

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-line p-3">
          <dt className="kicker">{g.words}</dt>
          <dd className="font-display text-2xl">{words.toLocaleString('es-ES')}</dd>
        </div>
        <div className="rounded-2xl border border-line p-3">
          <dt className="kicker">{g.chapters}</dt>
          <dd className="font-display text-2xl">{all.length}</dd>
        </div>
        <div className="col-span-2 rounded-2xl border border-line p-3">
          <dt className="kicker">{g.chars}</dt>
          <dd className="font-display text-2xl">{chars.toLocaleString('es-ES')}</dd>
        </div>
      </dl>
      {onMeta && (
        <div className="rounded-2xl border border-line p-3">
          <label className="block">
            <span className="kicker mb-1.5 block">{g.dailyGoal}</span>
            <input className="field" type="number" min="0" step="100" inputMode="numeric" value={daily} onChange={(ev) => setDaily(ev.target.value)} onBlur={() => onMeta({ dailyGoal: Number(daily) > 0 ? Math.min(100000, Math.round(Number(daily))) : null })} />
          </label>
          <p className="mt-2 text-sm text-ink-2" role="status">
            {g.today(todayWords, Number(daily) > 0 ? Number(daily) : 0)}
            {Number(daily) > 0 && todayWords >= Number(daily) && <span className="ml-2 text-sage">{g.todayDone}</span>}
          </p>
          {Number(daily) > 0 && (
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
              <div className="h-full bg-accent" style={{ width: `${Math.min(100, (Math.max(0, todayWords) / Number(daily)) * 100)}%` }} />
            </div>
          )}
        </div>
      )}
      <p className="text-sm text-ink-2">
        {g.byStatus}: {Object.entries(by).map(([k, n]) => `${copy.status[k]} ${n}`).join(' · ')}
      </p>
      <label className="block">
        <span className="kicker mb-1.5 block">{g.goal}</span>
        <input className="field" type="number" min="0" step="1000" inputMode="numeric" value={value} onChange={(ev) => setValue(ev.target.value)} onBlur={() => onGoal(Number(value) > 0 ? Math.round(Number(value)) : null)} />
      </label>
      {Number(value) > 0 && (
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={Number(value)} aria-valuenow={Math.min(words, Number(value))} aria-label={g.goal}>
            <div className="h-full bg-accent" style={{ width: `${Math.min(100, (words / Number(value)) * 100)}%` }} />
          </div>
          <p className="mt-1 text-sm text-ink-2">{g.of(words, Number(value))}</p>
        </div>
      )}
      <div className="flex items-center gap-3">
        <button type="button" className="btn btn-sm wk-touch" onClick={count} disabled={pages === 'busy'}>
          {pages === 'busy' ? g.counting : g.count}
        </button>
        {typeof pages === 'number' && (
          <p>
            {g.pages}: <strong>{pages}</strong>
          </p>
        )}
      </div>
    </div>
  )
}
