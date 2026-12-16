import { useEffect, useState } from 'react'
import { Dialog } from '../ui/Dialog'
import { Spinner } from '../ui/Bits'
import { feedApi } from '../../lib/social'
import { useStore } from '../../store/useStore'

/** Report a publication. The author is never told who reported; three different readers hide it until it is reviewed. */
export default function ReportDialog({ open, onClose, publicationId }) {
  const toast = useStore((s) => s.toast)
  const [reasons, setReasons] = useState([])
  const [reason, setReason] = useState(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setReason(null)
    setNote('')
    feedApi.reasons().then(setReasons).catch(() => setReasons([]))
  }, [open])
  const send = async () => {
    setBusy(true)
    try {
      await feedApi.report({ publicationId, reason, note })
      toast('Gracias: lo revisaremos. La persona que lo escribió no sabrá quién lo denunció.', { tone: 'success' })
      onClose()
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      title="Denunciar esta publicación"
      footer={
        <>
          <button className="btn" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button className="btn btn-primary" onClick={send} disabled={busy || !reason}>
            {busy && <Spinner size={14} />} Enviar denuncia
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-ink-2">¿Qué ocurre con esta publicación? Es anónimo para su autor.</p>
      <div role="radiogroup" aria-label="Motivo" className="space-y-2">
        {reasons.map((r) => (
          <button
            key={r.key}
            type="button"
            role="radio"
            aria-checked={reason === r.key}
            onClick={() => setReason(r.key)}
            className={`block w-full rounded-xl border px-4 py-2.5 text-left text-sm transition ${reason === r.key ? 'border-accent/70 bg-accent-soft' : 'border-line hover:border-line-strong'}`}
          >
            {r.label}
          </button>
        ))}
      </div>
      <textarea className="field mt-4" rows={2} maxLength={500} placeholder="Si quieres, cuéntanos más (opcional)" value={note} onChange={(e) => setNote(e.target.value)} />
    </Dialog>
  )
}
