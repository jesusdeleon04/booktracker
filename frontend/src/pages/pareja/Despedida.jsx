import { useState } from 'react'
import { motion } from 'motion/react'
import { Download } from 'lucide-react'
import { ConfirmDialog } from '../../components/ui/Dialog'
import { Book } from '../../components/pareja/Objects'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { longDate } from '../../lib/social'
import { usePareja } from '../../store/usePareja'

/** «Fue bonito mientras duró»: the book is closed; each person takes their copy, then the web copy is erased. */
export default function Despedida({ data, onRead, onAgain }) {
  const act = usePareja((s) => s.act)
  const [busy, setBusy] = useState(false)
  const [got, setGot] = useState(false)
  const [error, setError] = useState(null)
  const [confirm, setConfirm] = useState(false)
  const f = data.farewell || {}

  const download = async () => {
    setBusy(true)
    setError(null)
    try {
      await parejaApi.downloadCopy()
      setGot(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  const erase = async () => {
    setConfirm(false)
    setBusy(true)
    try {
      await act(parejaApi.confirmFarewell)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-xl place-items-center px-5 py-16">
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }} className="pareja-glass w-full px-5 py-10 text-center sm:px-10">
        <div className="mx-auto mb-4 w-fit opacity-90"><Book size={76} /></div>
        <p className="pareja-kicker">{data.couple.partner.name}</p>
        <h1 className="pareja-title mt-2 text-4xl sm:text-5xl">{T.farewell.title}</h1>
        <p className="mx-auto mt-5 max-w-md text-ink-2">{T.farewell.lead}</p>

        <div className="mt-8 grid justify-items-center gap-3">
          <button className="btn btn-primary h-12 px-7 text-base" onClick={download} disabled={busy}>
            <Download size={18} /> {busy && !got ? T.farewell.preparing : T.farewell.download}
          </button>
          {got && <p className="text-sm text-ink-2" role="status">{T.farewell.downloaded}</p>}
          {error && <p className="text-sm text-ember" role="alert">{error}</p>}

          {f.mine ? (
            <p className="mt-2 text-sm text-ink-2">{T.farewell.waiting}{f.deleteOn ? ` ${T.farewell.or} ${longDate(f.deleteOn)}` : ''}.</p>
          ) : (
            <button className="btn mt-2" onClick={() => setConfirm(true)} disabled={!got || busy}>{T.farewell.erase}</button>
          )}
          {f.theirs && !f.mine && <p className="text-sm text-ink-2">{T.farewell.theyDone}</p>}
          {f.deleteOn && !f.mine && <p className="text-xs text-ink-3">{T.farewell.deleteOn} {longDate(f.deleteOn)}</p>}
        </div>

        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <button className="btn btn-ghost btn-sm" onClick={onRead}>{T.farewell.read}</button>
          <button className="btn btn-ghost btn-sm" onClick={onAgain}>{T.farewell.again}</button>
        </div>
      </motion.div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={erase} title={T.farewell.eraseTitle} message={T.farewell.eraseMsg} confirmLabel={T.farewell.eraseYes} danger />
    </main>
  )
}
