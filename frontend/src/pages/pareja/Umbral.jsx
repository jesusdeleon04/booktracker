import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { motion } from 'motion/react'
import { ArrowLeft } from 'lucide-react'
import { Avatar } from '../../components/social/SocialBits'
import { Spinner } from '../../components/ui/Bits'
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
      <div className="w-full text-center">
        <Link to="/tertulia" className="btn btn-ghost btn-sm absolute top-4 left-4"><ArrowLeft size={15} /> {T.back}</Link>
        <svg viewBox="0 0 120 40" className="mx-auto mb-6 h-10 text-accent" aria-hidden="true">
          <path d="M8 30 38 12 66 26 96 8 112 20" fill="none" stroke="currentColor" strokeOpacity=".4" strokeWidth="1" />
          {[[8, 30], [38, 12], [66, 26], [96, 8], [112, 20]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === 2 ? 3.2 : 2.2} fill="currentColor" />)}
        </svg>
        {status === 'none' && (
          <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
            <p className="pareja-kicker">{T.none.kicker}</p>
            <h1 className="pareja-title mt-2 text-5xl sm:text-6xl">{T.none.title}</h1>
            <p className="mt-8 text-ink-2">{T.none.pick}</p>
            <div className="pareja-glass mt-4 divide-y divide-line text-left">
              {people === null && <div className="grid place-items-center p-6"><Spinner /></div>}
              {people?.length === 0 && <p className="p-5 text-center text-sm text-ink-3">{T.none.empty}</p>}
              {people?.map((p) => (
                <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar person={p} size={38} />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => run(() => parejaApi.invite(p.id))}>{T.none.invite}</button>
                </div>
              ))}
            </div>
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
            <div className="mt-5 flex justify-center"><Avatar person={partner} size={72} /></div>
            <h1 className="pareja-title mt-4 text-4xl sm:text-5xl">{partner?.name}</h1>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <button className="btn btn-primary h-12 px-7 text-base" disabled={busy} onClick={() => run(parejaApi.accept)}>{T.inn.accept}</button>
              <button className="btn" disabled={busy} onClick={() => run(parejaApi.decline)}>{T.inn.decline}</button>
            </div>
          </motion.div>
        )}
      </div>
    </div>
  )
}
