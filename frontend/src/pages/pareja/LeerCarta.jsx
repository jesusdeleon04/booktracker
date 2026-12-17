import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { EyeOff, Undo2 } from 'lucide-react'
import { Spinner } from '../../components/ui/Bits'
import { Stamp, WaxSeal } from '../../components/social/SocialBits'
import PegarDialog from '../../components/pareja/album/PegarDialog'
import { A } from '../../lib/pareja/album'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { STATIONERY, initials, longDate } from '../../lib/social'
import { useStore } from '../../store/useStore'
import { usePareja } from '../../store/usePareja'
import '../../components/pareja/escritorio.css'

const BASE = '/tertulia/pareja/carta'
const EASE = [0.2, 0.75, 0.2, 1]

/** Closed envelope → broken seal → open flap → the sheet comes out. */
function Opening({ letter, onOpened }) {
  const [phase, setPhase] = useState('sealed')
  const reduce = useReducedMotion()
  const open = () => {
    if (reduce) return onOpened()
    setPhase('breaking')
    setTimeout(() => setPhase('lifting'), 520)
    setTimeout(onOpened, 1500)
  }
  return (
    <motion.div className="mx-auto flex min-h-[78dvh] max-w-xl flex-col items-center justify-center px-4" exit={{ opacity: 0, y: 30, transition: { duration: 0.35 } }}>
      <div className="relative w-full" style={{ perspective: 1200 }}>
        <motion.div className={`manuscript letter-${letter.stationery} absolute inset-x-[7%] top-[8%] h-[80%] rounded-[3px] shadow-lg`} animate={phase === 'lifting' ? { y: '-62%' } : { y: 0 }} transition={{ duration: 0.85, ease: EASE, delay: 0.15 }} style={{ zIndex: 1 }}>
          <div className="typed p-5 text-[11px] opacity-60">{letter.subject}</div>
        </motion.div>
        <div className={`envelope envelope-${letter.stationery}`} style={{ overflow: 'visible', zIndex: 2 }}>
          <motion.div className="envelope-flap" animate={phase === 'sealed' ? { rotateX: 0 } : { rotateX: 180 }} transition={{ duration: 0.55, ease: EASE, delay: 0.2 }} style={{ transformStyle: 'preserve-3d', backfaceVisibility: 'visible', zIndex: phase === 'lifting' ? 0 : 3 }} />
          <div className="absolute top-3 right-3 z-[3]"><Stamp stationery={letter.stationery} /></div>
          <div className="absolute inset-x-5 bottom-4 z-[3]">
            <p className="handwritten text-[1.8rem] leading-none">{letter.authorName}</p>
          </div>
          <AnimatePresence>
            {phase === 'sealed' && (
              <motion.div className="absolute top-[58%] left-1/2 z-[4] -translate-x-1/2 -translate-y-1/2" exit={{ scale: 1.25, rotate: -18, opacity: 0, transition: { duration: 0.4 } }}>
                <WaxSeal seal={letter.seal} letter={initials(letter.authorName)[0]} size={64} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
      <motion.div animate={{ opacity: phase === 'sealed' ? 1 : 0 }} className="mt-10 text-center">
        <p className="text-sm text-ink-2">{longDate(letter.sentAt)}</p>
        <button className="btn btn-primary mt-5 h-12 px-7 text-base" onClick={open} disabled={phase !== 'sealed'} autoFocus>{T.carta.open}</button>
      </motion.div>
    </motion.div>
  )
}

function Reading({ letter }) {
  return (
    <motion.article initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE }} className="mx-auto w-full max-w-[52rem]" aria-label={letter.subject || 'Carta'}>
      <div className={`manuscript typewriter-sheet letter-${letter.stationery} relative rounded-[4px] px-6 pt-12 pb-16 sm:px-14 md:px-20`}>
        <div className="letter-body">
          <div className="mb-10 flex items-start justify-between gap-6">
            <div className="typed text-[12.5px] leading-relaxed opacity-75">De {letter.authorName}</div>
            <div className="flex shrink-0 items-start gap-3">
              <span className="typed hidden text-right text-[12.5px] opacity-75 sm:block">{longDate(letter.sentAt)}</span>
              <Stamp stationery={letter.stationery} size={34} />
            </div>
          </div>
          {letter.subject && <h1 className="typed mb-4 text-center text-[clamp(18px,2.4vw,24px)] font-bold tracking-[0.12em] uppercase">{letter.subject}</h1>}
          {letter.dedication && <p className="handwritten mb-10 text-center text-[1.7rem]">{letter.dedication}</p>}
          <div className="typed text-[clamp(16px,1.9vw,19px)] leading-[1.85] break-words whitespace-pre-wrap">{letter.content}</div>
          <div className="mt-14 flex justify-end">
            <WaxSeal seal={letter.seal} letter={initials(letter.authorName)[0]} size={40} style={{ opacity: 0.85, transform: 'rotate(-8deg)' }} />
          </div>
        </div>
      </div>
      <p className="mt-5 text-center font-mono text-[11px] text-ink-3">{STATIONERY[letter.stationery]?.label} · {letter.words} palabras</p>
    </motion.article>
  )
}

export default function LeerCarta() {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useStore((s) => s.toast)
  const refresh = usePareja((s) => s.refresh)
  const [state, setState] = useState({ status: 'loading' })
  const [opened, setOpened] = useState(false)
  const [paste, setPaste] = useState(null)

  useEffect(() => {
    let alive = true
    parejaApi.letter(id).then((letter) => {
      if (!alive) return
      setState({ status: 'ready', letter })
      setOpened(!letter.firstOpen)
      if (letter.firstOpen) refresh()
    }).catch((err) => alive && setState({ status: 'error', error: err.message }))
    return () => {
      alive = false
    }
  }, [id, refresh])

  const letter = state.letter
  const hide = async () => {
    try {
      await parejaApi.hideLetter(letter.id)
      navigate(BASE)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }
  const withdraw = async () => {
    try {
      await parejaApi.withdrawLetter(letter.id)
      navigate(BASE)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }

  return (
    <div className="eros-mueble pareja-wrap">
      {state.status === 'loading' && <div className="grid min-h-[50dvh] place-items-center"><Spinner /></div>}
      {state.status === 'error' && (
        <div className="mx-auto max-w-md py-20 text-center">
          <p className="pareja-title text-3xl">{state.error}</p>
          <Link to={BASE} className="btn mt-6">{T.carta.all}</Link>
        </div>
      )}
      {letter && (
        <AnimatePresence mode="wait">
          {!opened ? (
            <Opening key="opening" letter={letter} onOpened={() => { setOpened(true); window.scrollTo({ top: 0 }) }} />
          ) : (
            <div key="reading">
              <Reading letter={letter} />
              <div className="mx-auto mt-8 flex max-w-[52rem] flex-wrap justify-center gap-2">
                <Link to={BASE} className="btn btn-sm">{T.carta.all}</Link>
                {letter.status === 'sent' && letter.coupleStatus === 'active' && <button className="btn btn-sm" onClick={() => setPaste({ refKind: 'letter', refId: letter.id })}>{A.paste}</button>}
                <button className="btn btn-sm btn-ghost" onClick={hide}><EyeOff size={14} /> {T.carta.hide}</button>
                {letter.mine && letter.coupleStatus === 'closed' && <button className="btn btn-sm btn-ghost" onClick={withdraw}><Undo2 size={14} /> {T.carta.withdraw}</button>}
              </div>
            </div>
          )}
        </AnimatePresence>
      )}
      <PegarDialog target={paste} onClose={() => setPaste(null)} />
    </div>
  )
}
