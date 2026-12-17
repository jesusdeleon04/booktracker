import { useState } from 'react'
import { Link } from 'react-router'
import { motion } from 'motion/react'
import { Avatar } from '../../components/social/SocialBits'
import { ConfirmDialog } from '../../components/ui/Dialog'
import { Basket, Book, Candles, Envelopes } from '../../components/pareja/Objects'
import { Sealed } from '../../components/pareja/Pieces'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { dayLabel } from '../../lib/pareja/kinds'
import { usePareja } from '../../store/usePareja'
import { useStore } from '../../store/useStore'

const BASE = '/tertulia/pareja'

/** El claro de atardecer (la antigua Entrada). Guardado, sin ruta: en la fase 5 será el Jardín de las Citas. */
export default function Jardin({ data, onAgain }) {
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

  const objects = [
    ['libro', 'Nuestro Libro', Book, null],
    ['carta', 'La Carta', Envelopes, summary.unreadLetters],
    ['laboratorio', 'Las Citas', Candles, summary.proposals],
    ['archivo', 'El Archivo', Basket, null],
  ]

  return (
    <div className="pareja-wrap">
      <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="pt-2 text-center md:pt-6">
        <div className="mx-auto flex items-center justify-center"><Avatar person={couple.partner} size={52} /></div>
        <p className="pareja-kicker mt-3 text-[#4a3522]">{closed ? T.closed.badge : T.universe}</p>
        <h1 className="pareja-title mt-1 text-5xl sm:text-6xl md:text-7xl">{couple.partner.name}</h1>
        {couple.startedOn && <p className="mt-2 font-medium text-[#4a3522]">{T.entrada.since} {dayLabel(couple.startedOn)}</p>}
      </motion.section>

      <section className="clearing mt-4" aria-label={T.universe}>
        <div className="blanket" aria-hidden="true">
          <svg viewBox="0 0 1000 560" preserveAspectRatio="none">
            <defs>
              <pattern id="ikat" width="46" height="46" patternUnits="userSpaceOnUse" patternTransform="rotate(8)">
                <rect width="46" height="46" fill="#e3cf9b" /><path d="M0 23 12 11 23 23 34 11 46 23" stroke="#c4a35a" strokeWidth="3" fill="none" opacity=".7" />
              </pattern>
              <linearGradient id="fold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".18" /><stop offset=".5" stopColor="#000" stopOpacity=".05" /><stop offset="1" stopColor="#000" stopOpacity=".22" /></linearGradient>
            </defs>
            <path d="M70 120C250 70 760 60 940 118 990 300 980 440 930 520 700 550 300 552 60 520 10 400 20 250 70 120Z" fill="url(#ikat)" />
            <path d="M70 120C250 70 760 60 940 118 990 300 980 440 930 520 700 550 300 552 60 520 10 400 20 250 70 120Z" fill="url(#fold)" />
            <path d="M120 180C300 150 700 148 880 176" stroke="#8b6a30" strokeWidth="2" fill="none" opacity=".35" />
          </svg>
        </div>
        <span className="cushion a" aria-hidden="true" />
        <span className="cushion b" aria-hidden="true" />
        {objects.map(([key, label, Icon, n]) => (
          <Link key={key} to={`${BASE}/${key === 'libro' ? 'libro' : key}`} className="clearing-obj" data-k={key} aria-label={label}>
            <Icon />
            <span className="tag">{label}</span>
            {n > 0 && <span className="count" aria-label={`${n} ${T.entrada.unread}`}>{n}</span>}
          </Link>
        ))}
      </section>

      <div className="mt-8 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-start">
        <section aria-label={T.entrada.last} className="pareja-glass p-4">
          <p className="pareja-kicker mb-3">{T.entrada.last}</p>
          {last ? (
            <Link to={`${BASE}/carta/${last.id}`} className="block">
              <div className="mx-auto max-w-sm"><Sealed letter={last} /></div>
              <p className="mt-3 truncate text-center text-sm text-ink-2">{last.subject || last.excerpt}</p>
            </Link>
          ) : (
            <Link to={closed ? BASE : `${BASE}/carta/nueva`} className="grid min-h-28 place-items-center text-center text-ink-2">{T.carta.empty}</Link>
          )}
        </section>
        <section className="pareja-glass grid gap-4 p-4">
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4 md:grid-cols-2">
            {counts.map(([n, label]) => (
              <li key={label} className="flex items-baseline gap-1.5 text-sm whitespace-nowrap text-ink-2"><span className="font-mono text-base text-ink">{n}</span>{label}</li>
            ))}
          </ul>
          {!closed && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-sm text-ink-3">{T.entrada.setDate}
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="pareja-field w-auto" />
              </label>
              <button className="btn btn-sm" onClick={saveDate} disabled={(date || '') === (couple.startedOn || '')}>{T.entrada.save}</button>
            </div>
          )}
        </section>
      </div>

      <div className="mt-10 flex justify-center">
        {closed ? (
          <button className="btn" onClick={onAgain}>{T.closed.again}</button>
        ) : (
          <button className="btn btn-ghost btn-sm text-ink-2" onClick={() => setConfirm(true)}>{T.closed.close}</button>
        )}
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={close} title={T.closed.confirm} message={T.closed.confirmMsg} confirmLabel={T.closed.close} danger />
    </div>
  )
}
