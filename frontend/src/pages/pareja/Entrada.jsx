import { useState } from 'react'
import Mesa from '../../components/pareja/mesa/Mesa'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { dayLabel } from '../../lib/pareja/kinds'
import { usePareja } from '../../store/usePareja'
import { useStore } from '../../store/useStore'

/** La Entrada es la Mesa. La fecha y cerrar el libro viven en un gesto aparte, discreto. */
export default function Entrada({ data, onAgain }) {
  const { couple, status } = data
  const toast = useStore((s) => s.toast)
  const act = usePareja((s) => s.act)
  const [care, setCare] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [date, setDate] = useState(couple.startedOn || '')
  const closed = status === 'closed'

  const run = async (fn) => {
    try {
      await act(fn)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }

  // la puerta de la mesa y el botón discreto abren lo mismo
  const entrance = () => (closed ? onAgain() : setCare(true))

  return (
    <>
      <Mesa
        lead={closed ? T.closed.badge : T.universe}
        title={couple.partner.name}
        note={couple.startedOn ? `${T.entrada.since} ${dayLabel(couple.startedOn)}` : null}
        summary={data.summary}
        onEntrance={entrance}
      >
        <button type="button" className="btn btn-sm mesa-keep" onClick={entrance}>
          {closed ? T.closed.again : T.entrada.care}
        </button>
      </Mesa>
      <Dialog open={care} onClose={() => setCare(false)} title={T.entrada.care} width="max-w-sm">
        <div className="grid gap-5">
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-sm text-ink-3">{T.entrada.setDate}
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="field w-auto" />
            </label>
            <button className="btn btn-sm" onClick={() => run(() => parejaApi.setStarted(date || null))} disabled={(date || '') === (couple.startedOn || '')}>{T.entrada.save}</button>
          </div>
          <button className="btn btn-ghost btn-sm w-fit" onClick={() => { setCare(false); setConfirm(true) }}>{T.closed.close}</button>
        </div>
      </Dialog>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => run(parejaApi.close)} title={T.closed.confirm} message={T.closed.confirmMsg} confirmLabel={T.closed.close} danger />
    </>
  )
}
