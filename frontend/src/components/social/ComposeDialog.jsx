import { useEffect, useRef, useState } from 'react'
import { Send } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { Spinner } from '../ui/Bits'
import { newKey, publicationsApi } from '../../lib/social'
import { studioApi } from '../../lib/studio'
import { useStore } from '../../store/useStore'

// What a person can share, in their own words. Nothing here writes for them.
const KINDS = [
  { key: 'poema', label: 'Poema', hint: 'Tus versos, con sus saltos de línea.', body: 'Tus versos…', intro: null },
  { key: 'momento', label: 'Cita o lectura', hint: 'Un pasaje que te acompañó.', body: 'El pasaje, tal como lo leíste…', intro: 'Libro y página (opcional)' },
  { key: 'resena', label: 'Recomendación', hint: 'Qué libro recomiendas y por qué.', body: 'Qué te dejó…', intro: 'Libro y autor (opcional)' },
  { key: 'escrito', label: 'Nota', hint: 'Una nota breve o un texto suelto.', body: 'Escribe…', intro: null },
]
const WHO = [
  { key: 'friends', label: 'Amigos', hint: 'Solo tus amigos.' },
  { key: 'public', label: 'Todos', hint: 'Cualquier lector con cuenta, en los feeds.' },
]

/** Write and share a publication in one go. It is also kept in your studio, as your own text. */
export default function ComposeDialog({ open, onClose, onPublished }) {
  const toast = useStore((s) => s.toast)
  const [kind, setKind] = useState('poema')
  const [title, setTitle] = useState('')
  const [intro, setIntro] = useState('')
  const [body, setBody] = useState('')
  const [who, setWho] = useState('friends')
  const [busy, setBusy] = useState(false)
  const key = useRef(newKey())
  useEffect(() => {
    if (!open) return
    key.current = newKey()
    setKind('poema')
    setTitle('')
    setIntro('')
    setBody('')
    setWho('friends')
  }, [open])
  const k = KINDS.find((x) => x.key === kind)
  const publish = async () => {
    setBusy(true)
    try {
      const writing = await studioApi.create({ title: title.trim(), content: body })
      const pub = await publicationsApi.publish({
        writingId: writing.id, audience: 'friends', public: who === 'public', kind, title: title.trim(), intro: k.intro ? intro : '', clientKey: key.current,
      })
      toast('Publicado.', { tone: 'success' })
      onPublished?.(pub)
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
      title="Nueva publicación"
      width="max-w-xl"
      footer={
        <>
          <button className="btn" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button className="btn btn-primary" onClick={publish} disabled={busy || !body.trim()}>
            {busy ? <Spinner size={15} /> : <Send size={15} />} Publicar
          </button>
        </>
      }
    >
      <div role="radiogroup" aria-label="Qué compartes" className="flex flex-wrap gap-1.5">
        {KINDS.map((x) => (
          <button key={x.key} type="button" role="radio" aria-checked={kind === x.key} className="chip" data-active={kind === x.key} onClick={() => setKind(x.key)}>
            {x.label}
          </button>
        ))}
      </div>
      <p className="mt-2 mb-4 text-xs text-ink-3">{k.hint}</p>
      <label className="block">
        <span className="kicker mb-1.5 block">Título (opcional)</span>
        <input className="field" maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      {k.intro && (
        <label className="mt-4 block">
          <span className="kicker mb-1.5 block">{k.intro}</span>
          <input className="field" maxLength={600} value={intro} onChange={(e) => setIntro(e.target.value)} />
        </label>
      )}
      <label className="mt-4 block">
        <span className="kicker mb-1.5 block">Texto</span>
        <textarea className="manuscript typewriter-sheet field !min-h-[10rem] !text-[#2a2118]" rows={8} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={k.body} />
      </label>
      <p className="kicker mt-4 mb-2">¿Quién puede leerlo?</p>
      <div role="radiogroup" aria-label="Audiencia" className="grid grid-cols-2 gap-2">
        {WHO.map((x) => (
          <button
            key={x.key}
            type="button"
            role="radio"
            aria-checked={who === x.key}
            onClick={() => setWho(x.key)}
            className={`rounded-2xl border px-4 py-3 text-left transition ${who === x.key ? 'border-accent/70 bg-accent-soft' : 'border-line hover:border-line-strong'}`}
          >
            <span className="block font-medium">{x.label}</span>
            <span className="block text-xs text-ink-3">{x.hint}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-ink-3">También se guarda en tu estudio, como texto tuyo. Puedes retirarlo cuando quieras.</p>
    </Dialog>
  )
}
