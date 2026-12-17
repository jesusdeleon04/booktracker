import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { BookPlus, Feather, Send } from 'lucide-react'
import { Spinner } from '../../components/ui/Bits'
import { ConfirmDialog } from '../../components/ui/Dialog'
import { Sealed } from '../../components/pareja/Pieces'
import PegarDialog from '../../components/pareja/album/PegarDialog'
import Mueble from '../../components/pareja/Mueble'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { SEALS, STATIONERY, longDate, newKey } from '../../lib/social'
import { A } from '../../lib/pareja/album'
import { useStore } from '../../store/useStore'
import { usePareja } from '../../store/usePareja'

const BASE = '/tertulia/pareja/carta'
const BOXES = [['all', 'all'], ['received', 'received'], ['sent', 'sent'], ['drafts', 'drafts']]
/** Where the envelopes lie on the desk (% of the picture): the pigeon holes first, then the writing surface. */
const SLOTS = [[22, 62, -3], [36.5, 64, 2], [51, 61, -1], [65.5, 63, 3], [23, 39, 2], [37, 40, -2], [51, 39, 1], [65, 40, -3]]
const DESK = { src: '/eros/carta-escena.webp', width: 1268, height: 648 }

/** La Carta Abierta: the letters between the two, and the page to write the next one. */
export default function CartaAbierta({ data, composing }) {
  return composing ? <Composer data={data} /> : <Box data={data} />
}

function Box({ data }) {
  const [box, setBox] = useState('all')
  const [letters, setLetters] = useState(null)
  const [paste, setPaste] = useState(null)
  const closed = data.status === 'closed' || data.locked
  useEffect(() => {
    setLetters(null)
    parejaApi.letters(box).then(setLetters).catch(() => setLetters([]))
  }, [box])
  const label = (l) => [
    l.status === 'draft' ? 'Borrador' : l.mine ? 'Carta enviada' : l.read ? 'Carta recibida' : 'Carta sin abrir',
    l.authorName && `de ${l.authorName}`, l.sentAt && longDate(l.sentAt), l.subject,
  ].filter(Boolean).join(', ')
  const envelope = (l) => (
    <div className={!l.mine && !l.read && l.status !== 'draft' ? 'sin-abrir' : ''}>
      <Link to={l.status === 'draft' ? `${BASE}/borrador/${l.id}` : `${BASE}/${l.id}`} className="escritorio-sobre" aria-label={label(l)}>
        {l.status === 'draft' ? <Draft letter={l} /> : <Sealed letter={l} />}
      </Link>
      {l.status === 'sent' && data.status === 'active' && !data.locked && (
        <button type="button" className="escritorio-pegar" aria-label={A.paste} title={A.paste} onClick={() => setPaste({ refKind: 'letter', refId: l.id })}><BookPlus size={17} /></button>
      )}
    </div>
  )
  return (
    <>
      <Mueble
        key={box} name="cartas" title="La Carta Abierta" picture={DESK} slots={SLOTS} items={letters} render={envelope} empty={T.carta.empty}
        action={!closed && <Link to={`${BASE}/nueva`} className="escritorio-placa escritorio-escribir"><Feather size={15} /> {T.carta.new}</Link>}
        filters={BOXES.map(([key]) => <button key={key} type="button" className="escritorio-placa" aria-pressed={box === key} onClick={() => setBox(key)}>{T.carta[key]}</button>)}
      />
      <PegarDialog target={paste} onClose={() => setPaste(null)} />
    </>
  )
}

function Draft({ letter }) {
  return (
    <div className={`manuscript letter-${letter.stationery} escritorio-borrador`}>
      <p className="typed text-[10px] tracking-widest uppercase opacity-60">Borrador</p>
      <p className="typed mt-1 line-clamp-3 text-xs">{letter.subject || letter.excerpt}</p>
    </div>
  )
}

function Composer({ data }) {
  const { id: draftId } = useParams()
  const navigate = useNavigate()
  const toast = useStore((s) => s.toast)
  const refresh = usePareja((s) => s.refresh)
  const key = useRef(newKey())
  const [id, setId] = useState(draftId ? Number(draftId) : null)
  const [f, setF] = useState({ subject: '', dedication: '', content: '', stationery: 'marfil', seal: 'lacre', chapterId: '' })
  const [chapters, setChapters] = useState([])
  const [ready, setReady] = useState(!draftId)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState(null)
  const [confirm, setConfirm] = useState(false)
  const [sending, setSending] = useState(false)
  const closed = data.status === 'closed' || data.locked

  useEffect(() => {
    parejaApi.book().then((b) => setChapters(b.chapters)).catch(() => {})
  }, [])
  useEffect(() => {
    if (!draftId) return
    parejaApi.letter(draftId).then((l) => {
      if (l.status === 'sent') return navigate(`${BASE}/${l.id}`, { replace: true })
      setF({ subject: l.subject, dedication: l.dedication, content: l.content, stationery: l.stationery, seal: l.seal, chapterId: l.chapterId || '' })
      setReady(true)
    }).catch((err) => toast(err.message, { tone: 'error' }))
  }, [draftId, navigate, toast])

  const save = useCallback(async () => {
    setSaving(true)
    try {
      const body = { ...f, chapterId: f.chapterId || null, clientKey: key.current }
      let current = id
      if (current) await parejaApi.editLetter(current, body)
      else {
        current = (await parejaApi.createLetter(body)).id
        setId(current)
        window.history.replaceState(null, '', `${BASE}/borrador/${current}`)
      }
      setDirty(false)
      setSavedAt(new Date())
      return current
    } finally {
      setSaving(false)
    }
  }, [f, id])

  // Autosave a moment after the last keystroke.
  useEffect(() => {
    if (!dirty || closed || !(f.content.trim() || f.subject.trim())) return undefined
    const t = setTimeout(() => save().catch(() => {}), 1500)
    return () => clearTimeout(t)
  }, [dirty, f, closed, save])

  const set = (k) => (e) => {
    setF((s) => ({ ...s, [k]: e.target.value }))
    setDirty(true)
  }
  const pick = (k, v) => {
    setF((s) => ({ ...s, [k]: v }))
    setDirty(true)
  }
  const send = async () => {
    setSending(true)
    try {
      const current = await save()
      await parejaApi.sendLetter(current)
      refresh()
      navigate(`${BASE}/${current}`, { replace: true })
    } catch (err) {
      toast(err.message, { tone: 'error' })
      setSending(false)
    }
  }
  const discard = async () => {
    try {
      if (id) await parejaApi.deleteDraft(id)
      navigate(BASE)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }

  if (closed) return <div className="pareja-wrap"><p className="pareja-glass p-8 text-center text-ink-2">{T.closed.badge}</p></div>
  if (!ready) return <div className="grid min-h-[50dvh] place-items-center"><Spinner /></div>

  return (
    <div className="eros-mueble pareja-wrap">
      <div className="mx-auto max-w-3xl">
        <p className="pareja-kicker mb-3">Para {data.couple.partner.name}</p>
        <div className={`manuscript typewriter-sheet letter-${f.stationery} rounded-[4px] px-5 pt-8 pb-10 sm:px-12`}>
          <div className="letter-body">
            <input className="typed w-full border-0 bg-transparent text-center text-lg font-bold tracking-[0.12em] uppercase outline-none placeholder:opacity-40" placeholder={T.carta.subject} value={f.subject} onChange={set('subject')} maxLength={300} aria-label={T.carta.subject} />
            <input className="handwritten mt-3 w-full border-0 bg-transparent text-center text-2xl outline-none placeholder:opacity-40" placeholder={T.carta.dedication} value={f.dedication} onChange={set('dedication')} maxLength={160} aria-label={T.carta.dedication} />
            <textarea className="typed mt-6 min-h-[44dvh] w-full resize-y border-0 bg-transparent text-[17px] leading-[1.85] outline-none placeholder:opacity-40" placeholder={T.carta.body} value={f.content} onChange={set('content')} aria-label={T.carta.body} />
          </div>
        </div>

        <div className="pareja-glass mt-6 grid gap-5 p-5">
          <fieldset>
            <legend className="pareja-kicker mb-2">{T.carta.paper}</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(STATIONERY).map(([k, v]) => <button key={k} type="button" className="pareja-chip" aria-pressed={f.stationery === k} onClick={() => pick('stationery', k)}>{v.label}</button>)}
            </div>
          </fieldset>
          <fieldset>
            <legend className="pareja-kicker mb-2">{T.carta.seal}</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(SEALS).map(([k, v]) => (
                <button key={k} type="button" className="pareja-chip inline-flex items-center gap-2" aria-pressed={f.seal === k} onClick={() => pick('seal', k)}>
                  <span className="inline-block h-3 w-3 rounded-full" style={{ background: v.color }} /> {v.label}
                </button>
              ))}
            </div>
          </fieldset>
          {chapters.length > 0 && (
            <label className="grid gap-1 text-sm text-ink-3">{T.carta.chapter}
              <select className="pareja-field max-w-xs" value={f.chapterId} onChange={set('chapterId')}>
                <option value="">{T.carta.noChapter}</option>
                {chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </label>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button className="btn btn-primary h-12 px-6" onClick={() => setConfirm(true)} disabled={sending || !f.content.trim()}>
            {sending ? <Spinner size={14} /> : <Send size={15} />} {T.carta.send}
          </button>
          <button className="btn" onClick={() => save().catch((e) => toast(e.message, { tone: 'error' }))} disabled={saving || !dirty}>{T.carta.save}</button>
          <span className="font-mono text-[11px] text-ink-3">{saving ? '…' : !dirty && savedAt ? T.carta.saved : ''}</span>
          <button className="btn btn-ghost ml-auto text-ink-3" onClick={discard}>{T.carta.discard}</button>
        </div>
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={send} title={T.carta.send} message="Una carta enviada ya no se puede modificar." confirmLabel={T.carta.send} />
    </div>
  )
}
