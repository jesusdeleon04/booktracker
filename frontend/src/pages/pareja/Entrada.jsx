import { useState } from 'react'
import Tiles from '../../components/pareja/Tiles'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { dayLabel } from '../../lib/pareja/kinds'
import { usePareja } from '../../store/usePareja'
import { useStore } from '../../store/useStore'

/** La Entrada es la mesa con sus cinco objetos. La fecha y cerrar el libro viven en un gesto aparte, discreto. */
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

  return (
    <>
      <div className="mesa">
        <header className="mesa-title">
          <p>{closed ? T.closed.badge : T.universe}</p>
          <h1>{couple.partner.name}</h1>
          {couple.startedOn && <p className="hand">{`${T.entrada.since} ${dayLabel(couple.startedOn)}`}</p>}
        </header>
        <Tiles summary={data.summary} />
        <button type="button" className="btn btn-sm mesa-keep" onClick={() => (closed ? onAgain() : setCare(true))}>
          {closed ? T.closed.again : T.entrada.care}
        </button>
      </div>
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
