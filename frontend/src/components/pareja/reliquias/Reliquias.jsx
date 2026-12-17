import { useCallback, useEffect, useState } from 'react'
import { Lock, Pencil, Plus, Trash2, Unlock } from 'lucide-react'
import { Dialog } from '../../ui/Dialog'
import { Spinner } from '../../ui/Bits'
import ReliquiaForm from './ReliquiaForm'
import PegarDialog from '../album/PegarDialog'
import { usePhoto } from '../Pieces'
import { parejaApi } from '../../../lib/pareja/api'
import { A } from '../../../lib/pareja/album'
import { KINDS, R, SKIES, kindOf } from '../../../lib/pareja/reliquias'
import { dayLabel, tilt } from '../../../lib/pareja/kinds'
import { useStore } from '../../../store/useStore'
import './reliquias.css'

const sky = (k) => SKIES.find(([key]) => key === k)?.[1] || ''

/** The thing as an object on the table. */
function Thing({ item, onOpen }) {
  const extra = item.extra || {}
  const src = usePhoto(item.photoUrl)
  const style = item.kind === 'place' ? { left: `${extra.x ?? 50}%`, top: `${extra.y ?? 50}%` } : { '--tilt': `${tilt(item.id, 2)}deg` }
  const shape = item.kind === 'music' ? `is-${extra.style || 'casete'}` : item.kind === 'photo' ? `is-${extra.format || 'polaroid'}`
    : item.sealed || item.kind === 'dedicated' || item.kind === 'capsule' ? `is-envelope env-${extra.envelope || 'kraft'}` : `is-${item.kind}`
  const label = item.title || item.body || extra.back || kindOf(item.kind).label
  return (
    <button type="button" className={`reliquia ${shape} ${item.sealed ? 'is-sealed' : ''}`} style={style} onClick={() => onOpen(item)} aria-label={`${label}${item.sealed ? ` · ${R.sealed}` : ''}`}>
      {item.kind === 'place' ? <><i className="alfiler" aria-hidden="true" /><span>{item.title}</span></> : (
        <>
          {src && <img src={src} alt="" />}
          {item.kind === 'weather' && <span className="sky" aria-hidden="true">{sky(extra.sky)}</span>}
          {item.kind === 'music' && <span className="reels" aria-hidden="true"><i /><i /></span>}
          {item.title && <span className="name">{item.title}</span>}
          {['slip', 'weather', 'word', 'voucher', 'film', 'story'].includes(item.kind) && item.body && <span className="words">{item.body.slice(0, 110)}</span>}
          {item.sealed && <span className="wax" aria-hidden="true" />}
          {item.kind === 'voucher' && item.redeemedAt && <span className="stamp">{dayLabel(item.redeemedAt)}</span>}
          {item.kind === 'film' && <span className="stamp">{extra.seen ? R.seen : R.want}</span>}
          <span className="by">{extra.day ? dayLabel(extra.day) : item.authorName}</span>
        </>
      )}
    </button>
  )
}

/** Own audio: private, fetched with the session and played from memory. */
function Sound({ url }) {
  const src = usePhoto(url) // same private fetch as photos
  return src ? <audio controls src={src} className="w-full" /> : <Spinner size={16} />
}

/** Spotify loads nothing until the person unfolds it. */
function Spotify({ id }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="grid gap-2">
      <button type="button" className="btn min-h-11 w-fit" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? R.hideSpotify : R.showSpotify}</button>
      {shown && <iframe title="Spotify" src={`https://open.spotify.com/embed/${id}`} className="h-[152px] w-full rounded-xl border-0" allow="encrypted-media" loading="lazy" referrerPolicy="no-referrer" />}
    </div>
  )
}

function Inside({ item, writable, run }) {
  const extra = item.extra || {}
  const src = usePhoto(item.photoUrl)
  const [back, setBack] = useState(false)
  const [turn, setTurn] = useState('')
  if (item.sealed) {
    return (
      <div className="grid justify-items-center gap-4 py-4 text-center">
        <span className="reliquia is-envelope is-sealed pointer-events-none" aria-hidden="true"><span className="wax" /></span>
        <p className="text-ink-2">{R.from} {item.authorName}</p>
        {item.canOpen ? <button type="button" className="btn btn-primary min-h-11" onClick={() => run(() => parejaApi.openKeepsake(item.id))}>{R.open}</button>
          : <p>{R.notYet} {dayLabel(item.openAt)}</p>}
      </div>
    )
  }
  const last = extra.turns?.length ? extra.turns[extra.turns.length - 1].mine : item.mine && Boolean(item.body)
  return (
    <div className={`sheet-of paper-${item.paper}`}>
      {item.kind === 'photo' && (
        <div className={`flip ${back ? 'is-back' : ''}`}>
          <div className="face front">{src && <img src={src} alt={item.title} />}<p>{item.title}</p></div>
          <div className="face rear"><p className="whitespace-pre-wrap">{extra.back}</p></div>
        </div>
      )}
      {item.kind === 'photo' && <button type="button" className="btn btn-sm min-h-11 w-fit" aria-pressed={back} onClick={() => setBack(!back)}>{R.flip}</button>}
      {item.kind === 'weather' && <p className="text-5xl" aria-hidden="true">{sky(extra.sky)}</p>}
      {item.kind !== 'photo' && item.title && <p className="font-display text-2xl">{item.title}</p>}
      {item.body && <p className="leading-relaxed whitespace-pre-wrap">{item.body}</p>}
      {extra.lyric && <p className="whitespace-pre-wrap italic">{extra.lyric}</p>}
      {extra.note && <p className="whitespace-pre-wrap text-sm">{extra.note}</p>}
      {extra.turns?.map((t, i) => <p key={i} className="whitespace-pre-wrap border-l-2 border-current/30 pl-3">{t.text}<span className="block font-mono text-[10px] opacity-60">{t.name}</span></p>)}
      {item.kind === 'story' && writable && (last ? <p className="text-sm opacity-70">{R.wait}</p> : (
        <div className="grid gap-2">
          <textarea className="pareja-field min-h-20" aria-label={R.turn} placeholder={R.turn} value={turn} maxLength={2000} onChange={(e) => setTurn(e.target.value)} />
          <button type="button" className="btn min-h-11 w-fit" disabled={!turn.trim()} onClick={async () => { if (await run(() => parejaApi.addTurn(item.id, turn))) setTurn('') }}>{R.addTurn}</button>
        </div>
      ))}
      {item.audioUrl && <Sound url={item.audioUrl} />}
      {extra.spotify && <Spotify id={extra.spotify} />}
      {item.kind === 'voucher' && (item.redeemedAt ? <p className="font-mono text-xs">{R.redeemed} {dayLabel(item.redeemedAt)}</p>
        : !item.mine && writable && <button type="button" className="btn min-h-11 w-fit" onClick={() => run(() => parejaApi.redeemVoucher(item.id))}>{R.redeem}</button>)}
      <p className="font-mono text-[11px] opacity-60">{[item.authorName, extra.day && dayLabel(extra.day)].filter(Boolean).join(' · ')}</p>
    </div>
  )
}

/** Reliquias: songs, sealed envelopes, polaroids, capsules, their weather, words, vouchers, places and films. */
export default function Reliquias({ data }) {
  const toast = useStore((s) => s.toast)
  const [shelf, setShelf] = useState(null)
  const [kind, setKind] = useState('music')
  const [openId, setOpenId] = useState(null)
  const [form, setForm] = useState(null) // { kind, item, seed }
  const [paste, setPaste] = useState(null)
  const writable = data.status === 'active' && !data.locked
  const load = useCallback(() => parejaApi.keepsakes().then(setShelf).catch((err) => {
    toast(err.message, { tone: 'error' })
    setShelf({ available: false, items: [] })
  }), [toast])
  useEffect(() => {
    load()
  }, [load])

  const run = async (fn) => {
    try {
      const result = await fn()
      await load()
      return result
    } catch (err) {
      toast(err.message, { tone: 'error' })
      return null
    }
  }
  if (!shelf) return <div className="grid min-h-40 place-items-center"><Spinner /></div>
  if (!shelf.available) return <p className="pareja-glass mt-8 p-8 text-center text-ink-2">{R.off}</p>

  const items = shelf.items.filter((i) => i.kind === kind)
  const open = shelf.items.find((i) => i.id === openId)
  const add = (seed) => setForm({ kind, item: null, seed })
  const pin = (e) => {
    if (!writable || e.target !== e.currentTarget) return
    const box = e.currentTarget.getBoundingClientRect()
    add({ x: Math.round(((e.clientX - box.left) / box.width) * 1000) / 10, y: Math.round(((e.clientY - box.top) / box.height) * 1000) / 10 })
  }

  return (
    <>
      <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label={R.tab}>
        {KINDS.map((k) => <button key={k.key} type="button" className="pareja-chip min-h-11 shrink-0" aria-pressed={kind === k.key} onClick={() => setKind(k.key)}>{k.label}</button>)}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {writable && <button type="button" className="btn btn-primary min-h-11" onClick={() => add(undefined)}><Plus size={15} /> {kindOf(kind).add}</button>}
        {kind === 'slip' && items.length > 0 && <button type="button" className="btn min-h-11" onClick={() => setOpenId(items[Math.floor(Math.random() * items.length)].id)}>{R.draw}</button>}
      </div>
      {kind === 'place' ? (
        <>
          {writable && <p className="mt-3 text-sm text-ink-3">{R.pin}</p>}
          <div className="pliego" onClick={pin}>{items.map((i) => <Thing key={i.id} item={i} onOpen={(x) => setOpenId(x.id)} />)}</div>
        </>
      ) : (
        <>
          {items.length === 0 && <p className="pareja-glass mt-6 p-8 text-center text-ink-2">{R.empty}</p>}
          <div className="reliquia-board">{items.map((i) => <Thing key={i.id} item={i} onOpen={(x) => setOpenId(x.id)} />)}</div>
        </>
      )}

      <Dialog
        open={Boolean(open) && !form} onClose={() => setOpenId(null)} title={open ? kindOf(open.kind).label : ''}
        footer={open && !open.sealed && writable ? (
          <>
            {open.mine && <button type="button" className="btn min-h-11" onClick={() => run(() => parejaApi.editKeepsake(open.id, { locked: !open.locked }))}>{open.locked ? <Unlock size={14} /> : <Lock size={14} />} {open.locked ? R.unlock : R.lock}</button>}
            {open.mine && !open.locked && <button type="button" className="btn min-h-11" onClick={() => setForm({ kind: open.kind, item: open })}><Pencil size={14} /> {R.edit}</button>}
            {open.mine && !open.locked && <button type="button" className="btn min-h-11 text-ember" onClick={async () => { if (await run(() => parejaApi.withdrawKeepsake(open.id))) setOpenId(null) }}><Trash2 size={14} /> {R.withdraw}</button>}
            <button type="button" className="btn btn-primary min-h-11" onClick={() => { setPaste({ refKind: 'keepsake', refId: open.id }); setOpenId(null) }}>{A.paste}</button>
          </>
        ) : null}
      >
        {open && <Inside key={open.id} item={open} writable={writable} run={run} />}
      </Dialog>
      <ReliquiaForm kind={form?.kind} item={form?.item} seed={form?.seed} onClose={() => setForm(null)} onSaved={load} />
      <PegarDialog target={paste} onClose={() => setPaste(null)} />
    </>
  )
}
