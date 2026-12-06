import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { BookOpen, Send } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { Spinner } from '../ui/Bits'
import FriendPicker from './FriendPicker'
import { AUDIENCES, bookGiftsApi, bookPublicationsApi, newKey, when } from '../../lib/social'
import { useStore } from '../../store/useStore'
import { tertuliaBooks as copy } from '../../lib/copy'

/** The author's decision about downloads: a plain checkbox, off until they turn it on. */
export function DownloadToggle({ checked, onChange, disabled }) {
  return (
    <label className="mt-5 flex items-start gap-3 rounded-2xl border border-line bg-surface-2/60 p-3">
      <input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-medium">{copy.downloadLabel}</span>
        <span className="block text-xs text-ink-3">{copy.downloadHint}</span>
      </span>
    </label>
  )
}

/**
 * "Publicar en la Tertulia" from the book sheet. First time: the author picks an audience (nothing is
 * chosen for them) and whether friends may download it. Afterwards: change them, update the copy
 * (explicit) or withdraw it.
 */
export function PublishBookDialog({ open, onClose, categoryId, title, flush, onChanged }) {
  const toast = useStore((s) => s.toast)
  const [state, setState] = useState({ status: 'loading' })
  const [audience, setAudience] = useState(null)
  const [download, setDownload] = useState(false)
  const [busy, setBusy] = useState(null)
  const key = useRef(newKey())

  const load = async () => {
    setState({ status: 'loading' })
    try {
      await flush?.()
      const { publication } = await bookPublicationsApi.byCategory(categoryId)
      setAudience(publication ? publication.audience : null)
      setDownload(publication ? publication.downloadAllowed : false)
      setState({ status: 'ready', publication })
    } catch (err) {
      setState({ status: 'error', error: err.message })
    }
  }
  useEffect(() => {
    if (!open) return
    key.current = newKey()
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, categoryId])

  const run = async (name, fn, done) => {
    setBusy(name)
    try {
      const res = await fn()
      setState({ status: 'ready', publication: res })
      setAudience(res.audience)
      setDownload(res.downloadAllowed)
      toast(done, { tone: 'success' })
      onChanged?.(res)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const pub = state.publication
  const dirty = pub && (audience !== pub.audience || download !== pub.downloadAllowed)

  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      title={pub ? copy.manageTitle : copy.publishTitle}
      width="max-w-lg"
      footer={
        state.status !== 'ready' ? (
          <button className="btn" onClick={onClose}>
            {copy.close}
          </button>
        ) : pub ? (
          <>
            <button className="btn" disabled={!!busy || pub.withdrawn} onClick={() => run('withdraw', () => bookPublicationsApi.withdraw(pub.id), copy.withdrawn)}>
              {busy === 'withdraw' && <Spinner size={14} />} {copy.withdraw}
            </button>
            <button className="btn" disabled={!!busy} onClick={() => run('refresh', () => bookPublicationsApi.refresh(pub.id), copy.refreshed)}>
              {busy === 'refresh' && <Spinner size={14} />} {copy.refresh}
            </button>
            <button className="btn btn-primary" disabled={!!busy || !dirty} onClick={() => run('save', () => bookPublicationsApi.update(pub.id, { audience, downloadAllowed: download }), copy.saved)}>
              {busy === 'save' && <Spinner size={14} />} {copy.save}
            </button>
          </>
        ) : (
          <>
            <button className="btn" onClick={onClose} disabled={!!busy}>
              {copy.cancel}
            </button>
            <button
              className="btn btn-primary"
              disabled={!audience || !!busy}
              onClick={() =>
                run('publish', () => bookPublicationsApi.publish({ categoryId, audience, downloadAllowed: download, clientKey: key.current }), copy.published)
              }
            >
              {busy === 'publish' ? <Spinner size={14} /> : <Send size={15} />} {copy.publish}
            </button>
          </>
        )
      }
    >
      {state.status === 'loading' && (
        <div className="flex items-center gap-2 py-6 text-ink-2">
          <Spinner /> {copy.loading}
        </div>
      )}
      {state.status === 'error' && <p className="text-ember">{state.error}</p>}
      {state.status === 'ready' && (
        <div>
          <p className="font-display text-xl">{title}</p>
          <p className="mt-1 text-sm text-ink-2">{pub ? copy.manageIntro : copy.publishIntro}</p>
          {pub?.updatedAt && <p className="mt-1 text-xs text-ink-3">{copy.updatedAt(when(pub.updatedAt))}</p>}
          <p className="kicker mt-5 mb-2">{copy.audienceLabel}</p>
          <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={copy.audienceLabel}>
            {Object.entries(AUDIENCES).map(([k, a]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={audience === k}
                onClick={() => setAudience(k)}
                className={`rounded-2xl border p-3 text-left transition ${audience === k ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong'}`}
              >
                <span className="block font-medium">{a.label}</span>
                <span className="block text-xs text-ink-2">{a.hint}</span>
              </button>
            ))}
          </div>
          {!pub && !audience && <p className="mt-2 text-xs text-ink-3">{copy.chooseAudience}</p>}
          <DownloadToggle checked={download} onChange={setDownload} disabled={!!busy} />
          {pub && (
            <Link to={`/tertulia/libros/publicado/${pub.id}`} className="btn btn-sm mt-5" onClick={onClose}>
              <BookOpen size={14} /> {copy.seeIt}
            </Link>
          )}
        </div>
      )}
    </Dialog>
  )
}

/** "Enviar a amigos": the book as a gift (one envelope per friend), with an optional dedication. */
export function SendBookDialog({ open, onClose, categoryId, title, flush }) {
  const toast = useStore((s) => s.toast)
  const [to, setTo] = useState([])
  const [note, setNote] = useState('')
  const [download, setDownload] = useState(false)
  const [step, setStep] = useState('compose') // compose | sending | sent
  const key = useRef(newKey())

  useEffect(() => {
    if (open) {
      setStep('compose')
      setNote('')
      setDownload(false)
      key.current = newKey()
    }
  }, [open])

  const send = async () => {
    setStep('sending')
    try {
      await flush?.()
      await bookGiftsApi.send({ categoryId, recipients: to, note, downloadAllowed: download, clientKey: key.current })
      setStep('sent')
    } catch (err) {
      setStep('compose')
      toast(err.message, { tone: 'error' })
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => step !== 'sending' && onClose()}
      title={step === 'sent' ? copy.sentTitle : copy.sendTitle}
      width="max-w-lg"
      footer={
        step === 'sent' ? (
          <>
            <button className="btn" onClick={onClose}>
              {copy.close}
            </button>
            <Link to="/tertulia/libros?caja=enviados" className="btn btn-primary" onClick={onClose}>
              {copy.seeSent}
            </Link>
          </>
        ) : (
          <>
            <button className="btn" onClick={onClose} disabled={step === 'sending'}>
              {copy.cancel}
            </button>
            <button className="btn btn-primary" onClick={send} disabled={!to.length || step === 'sending'}>
              {step === 'sending' ? <Spinner size={14} /> : <Send size={15} />} {copy.send}
            </button>
          </>
        )
      }
    >
      {step === 'sent' ? (
        <p className="py-4 text-center text-ink-2">{copy.sentBody}</p>
      ) : (
        <div>
          <p className="font-display text-xl">{title}</p>
          <p className="mt-1 text-sm text-ink-2">{copy.sendIntro}</p>
          <p className="kicker mt-5 mb-2">{copy.to}</p>
          <FriendPicker value={to} onChange={setTo} max={10} />
          <label className="mt-5 block">
            <span className="kicker mb-2 block">{copy.noteLabel}</span>
            <textarea className="field min-h-20" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={copy.notePlaceholder} />
          </label>
          <DownloadToggle checked={download} onChange={setDownload} disabled={step === 'sending'} />
        </div>
      )}
    </Dialog>
  )
}
