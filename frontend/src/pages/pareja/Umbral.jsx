import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { motion } from 'motion/react'
import { ArrowLeft } from 'lucide-react'
import { Avatar } from '../../components/social/SocialBits'
import { Spinner } from '../../components/ui/Bits'
import { Book } from '../../components/pareja/Objects'
import { WaxSeal } from '../../components/social/SocialBits'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { usePareja } from '../../store/usePareja'
import { useStore } from '../../store/useStore'

/** Everything before the universe exists: no one yet, an invitation sent, an invitation received. */
export default function Umbral({ data, onAgain }) {
  const status = data?.status || 'none'
  const toast = useStore((s) => s.toast)
  const act = usePareja((s) => s.act)
  const [busy, setBusy] = useState(false)
  const [people, setPeople] = useState(null)
  const [target, setTarget] = useState(null) // the person being asked
  const [message, setMessage] = useState('')
  const [broken, setBroken] = useState(false)
  const partner = data?.couple?.partner

  useEffect(() => {
    if (status === 'none') parejaApi.candidates().then(setPeople).catch(() => setPeople([]))
  }, [status])

  const run = async (fn) => {
    setBusy(true)
    try {
      await act(fn)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto grid min-h-dvh max-w-xl place-items-center px-5 py-16">
      <div className="pareja-glass w-full px-5 py-9 text-center sm:px-10">
        <Link to="/tertulia" className="btn btn-sm absolute top-4 left-4"><ArrowLeft size={15} /> {T.back}</Link>
        <div className="mx-auto mb-4 w-fit"><Book size={84} /></div>
        {status === 'none' && (
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
            <p className="pareja-kicker">{T.none.kicker}</p>
            <h1 className="pareja-title mt-2 text-5xl sm:text-6xl">{T.none.title}</h1>
            {target ? (
              <div className="mt-8 text-left">
                <p className="pareja-kicker">{T.ask.to} {target.name}</p>
                <div className="manuscript letter-marfil mt-3 rounded-[3px] p-4">
                  <textarea className="typed min-h-36 w-full resize-none border-0 bg-transparent text-[16px] leading-relaxed outline-none placeholder:opacity-50" maxLength={280} placeholder={T.ask.write} aria-label={T.ask.write} value={message} onChange={(e) => setMessage(e.target.value)} />
                  <p className="typed text-right text-[11px] opacity-60">{message.length}/280</p>
                </div>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button className="btn btn-primary" disabled={busy} onClick={() => run(() => parejaApi.invite(target.id, message))}>{T.ask.send}</button>
                  <button className="btn" disabled={busy} onClick={() => setTarget(null)}>{T.ask.back}</button>
                </div>
              </div>
            ) : (<>
            <p className="mt-8 text-ink-2">{T.none.pick}</p>
            <div className="pareja-glass mt-4 divide-y divide-line text-left">
              {people === null && <div className="grid place-items-center p-6"><Spinner /></div>}
              {people?.length === 0 && <p className="p-5 text-center text-sm text-ink-3">{T.none.empty}</p>}
              {people?.map((p) => (
                <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar person={p} size={38} />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => setTarget(p)}>{T.ask.action}</button>
                </div>
              ))}
            </div>
            </>)}
            {onAgain && <button className="btn btn-ghost mt-6" onClick={onAgain}>{T.closed.back}</button>}
          </motion.div>
        )}
        {status === 'pending_out' && (
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
            <p className="pareja-kicker">{T.out.kicker}</p>
            <h1 className="pareja-title mt-2 text-4xl sm:text-5xl">{T.out.wait} {partner?.name}</h1>
            <button className="btn mt-10" disabled={busy} onClick={() => run(parejaApi.cancel)}>{T.out.cancel}</button>
          </motion.div>
        )}
        {status === 'pending_in' && (
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
            <p className="pareja-kicker">{T.inn.kicker}</p>
            {!broken ? (
              <>
                <div className="envelope envelope-sepia mx-auto mt-6 max-w-sm" data-open="false">
                  <div className="envelope-flap" />
                  <div className="absolute top-[58%] left-1/2 z-[4] -translate-x-1/2 -translate-y-1/2"><WaxSeal seal="lacre" letter={(partner?.name || '·')[0]} size={56} /></div>
                  <div className="absolute inset-x-4 bottom-3 z-[3]"><p className="handwritten text-[1.6rem] leading-none">{partner?.name}</p></div>
                </div>
                <button className="btn btn-primary mt-8 h-12 px-7 text-base" onClick={() => setBroken(true)} autoFocus>{T.ask.open}</button>
              </>
            ) : (
              <>
                <div className="manuscript typewriter-sheet letter-marfil mx-auto mt-6 rounded-[3px] px-6 py-8 text-left">
                  <p className="typed text-[12.5px] opacity-70">{T.ask.from} {partner?.name}</p>
                  {data.couple.message && <p className="typed mt-5 text-[17px] leading-[1.8] whitespace-pre-wrap">{data.couple.message}</p>}
                </div>
                <div className="mt-8 flex flex-wrap justify-center gap-3">
                  <button className="btn btn-primary h-12 px-7 text-base" disabled={busy} onClick={() => run(parejaApi.accept)}>{T.ask.yes}</button>
                  <button className="btn" disabled={busy} onClick={() => run(parejaApi.decline)}>{T.ask.notNow}</button>
                </div>
              </>
            )}
          </motion.div>
        )}
      </div>
    </div>
  )
}
