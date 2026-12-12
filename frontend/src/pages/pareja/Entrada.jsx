import { useState } from 'react'
import { Link } from 'react-router'
import { motion } from 'motion/react'
import { Avatar } from '../../components/social/SocialBits'
import { ConfirmDialog } from '../../components/ui/Dialog'
import { Sealed } from '../../components/pareja/Pieces'
import { parejaApi } from '../../lib/pareja/api'
import { SPACES, T } from '../../lib/pareja/copy'
import { dayLabel } from '../../lib/pareja/kinds'
import { usePareja } from '../../store/usePareja'
import { useStore } from '../../store/useStore'

const BASE = '/tertulia/pareja'

/** La Entrada: the threshold. The partner, the last letter, a quick count and a way to each space. */
export default function Entrada({ data, onAgain }) {
  const { couple, summary, status } = data
  const toast = useStore((s) => s.toast)
  const act = usePareja((s) => s.act)
  const [confirm, setConfirm] = useState(false)
  const [date, setDate] = useState(couple.startedOn || '')
  const closed = status === 'closed'
  const last = summary?.lastLetter

  const saveDate = async () => {
    try {
      await act(() => parejaApi.setStarted(date || null))
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }
  const close = async () => {
    try {
      await act(parejaApi.close)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }
  const counts = [
    [summary.letters, T.entrada.letters],
    [summary.objects, T.entrada.pieces],
    [summary.drafts, T.entrada.drafts],
    [summary.plans, T.entrada.plans],
  ]

  return (
    <div className="pareja-wrap">
      <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="pt-4 text-center md:pt-10">
        <div className="mx-auto flex items-center justify-center gap-4">
          <Avatar person={couple.partner} size={56} />
        </div>
        <p className="pareja-kicker mt-5">{closed ? T.closed.badge : T.universe}</p>
        <h1 className="pareja-title mt-2 text-5xl sm:text-6xl md:text-7xl">{couple.partner.name}</h1>
        {couple.startedOn && <p className="mt-3 text-ink-2">{T.entrada.since} {dayLabel(couple.startedOn)}</p>}
      </motion.section>

      <div className="mt-12 grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-start">
        <section aria-label={T.entrada.last} >
          {last ? (
            <Link to={`${BASE}/carta/${last.id}`} className="group block">
              <p className="pareja-kicker mb-3">{T.entrada.last}</p>
              <div className="mx-auto max-w-md"><Sealed letter={last} /></div>
              <p className="mt-3 truncate text-center text-sm text-ink-2">{last.subject || last.excerpt}</p>
            </Link>
          ) : (
            <Link to={closed ? BASE : `${BASE}/carta/nueva`} className="pareja-glass grid min-h-44 place-items-center p-6 text-center text-ink-2 transition hover:border-accent">
              <span>{T.carta.empty}</span>
            </Link>
          )}
        </section>

        <section>
          <ul className="grid grid-cols-2 gap-3">
            {SPACES.filter((s) => s.key !== 'entrada').map((s) => (
              <li key={s.key}>
                <Link to={`${BASE}/${s.to}`} className="pareja-glass relative block p-4 transition hover:border-accent">
                  <span className="pareja-title text-2xl">{s.label.replace(/^(El|La) /, '')}</span>
                  {s.key === 'carta' && summary.unreadLetters > 0 && (
                    <span className="mt-1 block w-fit rounded-full bg-accent px-1.5 font-mono text-[10px] leading-4 text-accent-ink">{summary.unreadLetters} {T.entrada.unread}</span>
                  )}
                </Link>
              </li>
            ))}
            <li className="pareja-glass col-span-2 grid grid-cols-2 gap-x-4 gap-y-1 p-4 sm:grid-cols-4 md:grid-cols-2">
              {counts.map(([n, label]) => (
                <p key={label} className="flex items-baseline gap-1.5 text-sm whitespace-nowrap text-ink-2"><span className="font-mono text-base text-ink">{n}</span>{label}</p>
              ))}
            </li>
          </ul>
          {!closed && (
            <div className="mt-6 flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-sm text-ink-3">{T.entrada.setDate}
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="pareja-field w-auto" />
              </label>
              <button className="btn btn-sm" onClick={saveDate} disabled={(date || '') === (couple.startedOn || '')}>{T.entrada.save}</button>
            </div>
          )}
        </section>
      </div>

      <div className="mt-14 flex justify-center">
        {closed ? (
          <button className="btn" onClick={onAgain}>{T.closed.again}</button>
        ) : (
          <button className="btn btn-ghost btn-sm text-ink-3" onClick={() => setConfirm(true)}>{T.closed.close}</button>
        )}
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={close} title={T.closed.confirm} message={T.closed.confirmMsg} confirmLabel={T.closed.close} cancelLabel={T.closed.keep} danger />
    </div>
  )
}
