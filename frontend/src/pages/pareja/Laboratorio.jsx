import { useCallback, useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { Dialog } from '../../components/ui/Dialog'
import { Spinner } from '../../components/ui/Bits'
import PegarDialog from '../../components/pareja/album/PegarDialog'
import { A } from '../../lib/pareja/album'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { dayLabel, tilt } from '../../lib/pareja/kinds'
import { useStore } from '../../store/useStore'
import { usePareja } from '../../store/usePareja'

const COLS = ['idea', 'proposed', 'planned', 'done']

function Ticket({ plan, onOpen }) {
  return (
    <button type="button" className="pareja-piece" style={{ '--tilt': `${tilt(plan.id, 2)}deg` }} onClick={() => onOpen(plan)}>
      <span className="pin" aria-hidden="true" />
      <div className={plan.status === 'done' ? 'piece-note' : 'piece-ticket'}>
        <p className="pareja-title text-xl leading-tight">{plan.title}</p>
        {plan.place && <p className="mt-1 text-sm opacity-80">{plan.place}</p>}
        {plan.plannedFor && <p className="mt-2 font-mono text-[10px] opacity-70">{dayLabel(plan.plannedFor)}</p>}
        <p className="mt-2 font-mono text-[10px] tracking-widest uppercase opacity-60">{plan.authorName}</p>
      </div>
    </button>
  )
}

/** El Laboratorio de Citas: a board that starts empty. Ideas, proposals, dates to live, dates lived. */
export default function Laboratorio({ data }) {
  const toast = useStore((s) => s.toast)
  const refresh = usePareja((s) => s.refresh)
  const [plans, setPlans] = useState(null)
  const [form, setForm] = useState(null) // new plan fields
  const [open, setOpen] = useState(null)
  const [memory, setMemory] = useState(null)
  const [paste, setPaste] = useState(null)
  const writable = data.status === 'active' && !data.locked
  const load = useCallback(() => parejaApi.plans().then(setPlans).catch(() => setPlans([])), [])
  useEffect(() => {
    load()
  }, [load])

  const run = async (fn) => {
    try {
      await fn()
      setOpen(null)
      setMemory(null)
      setForm(null)
      await load()
      refresh()
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }
  const actions = (p) => {
    if (!writable) return []
    const act = (action, extra) => () => run(() => parejaApi.editPlan(p.id, { action, ...extra }))
    if (p.status === 'idea') return [p.mine && [T.lab.propose, act('propose')], [T.lab.done, () => setMemory('')]].filter(Boolean)
    if (p.status === 'proposed') return [!p.mine && [T.lab.accept, act('accept')], !p.mine && [T.lab.decline, act('decline')], [T.lab.done, () => setMemory('')]].filter(Boolean)
    if (p.status === 'planned') return [[T.lab.done, () => setMemory('')]]
    return []
  }

  return (
    <div className="pareja-wrap">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="pareja-title text-5xl md:text-6xl">{T.lab.title}</h1>
        {writable && <button className="btn btn-primary" onClick={() => setForm({ title: '', place: '', plannedFor: '', note: '' })}><Plus size={15} /> {T.lab.add}</button>}
      </header>
      {plans === null && <div className="grid min-h-40 place-items-center"><Spinner /></div>}
      {plans?.length === 0 && <p className="pareja-glass mt-8 p-8 text-center text-ink-2">{T.lab.empty}</p>}
      {plans?.length > 0 && (
        <div className="no-scrollbar mt-8 flex snap-x gap-5 overflow-x-auto pb-4 md:grid md:grid-cols-4 md:overflow-visible">
          {COLS.map((c) => (
            <section key={c} className="w-[72vw] shrink-0 snap-start md:w-auto" aria-label={T.lab.cols[c]}>
              <h2 className="pareja-kicker mb-4 border-b border-line pb-2">{T.lab.cols[c]}</h2>
              <div className="grid gap-5">{plans.filter((p) => p.status === c).map((p) => <Ticket key={p.id} plan={p} onOpen={setOpen} />)}</div>
            </section>
          ))}
        </div>
      )}

      <Dialog open={!!open} onClose={() => { setOpen(null); setMemory(null) }} title={open?.title}
        footer={open && (
          <>
            {writable && memory === null && <button className="btn" onClick={() => { setPaste({ refKind: 'plan', refId: open.id }); setOpen(null) }}>{A.paste}</button>}
            {open.mine && writable && <button className="btn btn-ghost text-ember" onClick={() => run(() => parejaApi.withdrawPlan(open.id))}>{T.lab.withdraw}</button>}
            {memory === null ? actions(open).map(([label, fn]) => <button key={label} className="btn" onClick={fn}>{label}</button>)
              : <button className="btn btn-primary" onClick={() => run(async () => { await parejaApi.editPlan(open.id, { action: 'done', memory }); setPaste({ refKind: 'plan', refId: open.id }) })}>{T.lab.done}</button>}
          </>
        )}>
        {open && (
          <div className="grid gap-3">
            {open.place && <p className="text-ink-2">{open.place}</p>}
            {open.plannedFor && <p className="font-mono text-xs text-ink-3">{dayLabel(open.plannedFor)}</p>}
            {open.note && <p className="leading-relaxed whitespace-pre-wrap">{open.note}</p>}
            {open.memory && <p className="leading-relaxed whitespace-pre-wrap border-l-2 border-accent pl-3">{open.memory}</p>}
            {memory !== null && <textarea className="pareja-field min-h-32" autoFocus placeholder={T.lab.remember} value={memory} onChange={(e) => setMemory(e.target.value)} />}
            <p className="font-mono text-[11px] text-ink-3">{open.authorName}</p>
          </div>
        )}
      </Dialog>

      <PegarDialog target={paste} onClose={() => setPaste(null)} />

      <Dialog open={!!form} onClose={() => setForm(null)} title={T.lab.add}
        footer={<button className="btn btn-primary" disabled={!form?.title.trim()} onClick={() => run(() => parejaApi.createPlan(form))}>{T.piece.save}</button>}>
        {form && (
          <div className="grid gap-3">
            <input className="pareja-field" autoFocus placeholder={T.piece.title} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={200} />
            <input className="pareja-field" placeholder="Lugar" value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} maxLength={200} />
            <input type="date" className="pareja-field" value={form.plannedFor} onChange={(e) => setForm({ ...form, plannedFor: e.target.value })} />
            <textarea className="pareja-field min-h-24" placeholder={T.piece.body} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>
        )}
      </Dialog>
    </div>
  )
}
