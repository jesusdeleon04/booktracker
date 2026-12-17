import { useCallback, useEffect, useState } from 'react'
import { BookPlus, Plus } from 'lucide-react'
import { Dialog } from '../../components/ui/Dialog'
import Mueble from '../../components/pareja/Mueble'
import PegarDialog from '../../components/pareja/album/PegarDialog'
import { A, PLAN_STATUS } from '../../lib/pareja/album'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { dayLabel } from '../../lib/pareja/kinds'
import { useStore } from '../../store/useStore'
import { usePareja } from '../../store/usePareja'

const ORDER = ['idea', 'proposed', 'planned', 'done']
const SLOTS = [[22, 55, -3], [36.5, 53, 2], [51, 56, -1], [65.5, 54, 3], [23, 76, 2], [37.5, 78, -2], [52, 75, 1], [66.5, 77, -3]]
const TABLE = { src: '/eros/citas-escena.webp', width: 1252, height: 644 }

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

  const ticket = (p) => (
    <>
      <button type="button" className={`ficha ${p.status === 'done' ? '' : 'es-boleto'}`} onClick={() => setOpen(p)}>
        <b>{p.title}</b>
        <small>{PLAN_STATUS[p.status]}{p.plannedFor ? ` · ${dayLabel(p.plannedFor)}` : ''}</small>
        {p.place && <small>{p.place}</small>}
      </button>
      {writable && <button type="button" className="escritorio-pegar" aria-label={`${A.paste}: ${p.title}`} title={A.paste} onClick={() => setPaste({ refKind: 'plan', refId: p.id })}><BookPlus size={17} /></button>}
    </>
  )

  return (
    <>
      <Mueble
        name="citas" title={T.lab.title} picture={TABLE} slots={SLOTS} empty={T.lab.empty} render={ticket}
        items={plans && [...plans].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status))}
        action={writable && <button type="button" className="escritorio-placa escritorio-escribir" onClick={() => setForm({ title: '', place: '', plannedFor: '', note: '' })}><Plus size={15} /> {T.lab.add}</button>}
      />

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
    </>
  )
}
