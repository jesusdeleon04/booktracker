import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Mic, Square } from 'lucide-react'
import { Dialog } from '../../ui/Dialog'
import { Spinner } from '../../ui/Bits'
import { shrink } from '../PieceForm'
import { parejaApi } from '../../../lib/pareja/api'
import { PAPERS } from '../../../lib/pareja/album'
import { R, kindOf } from '../../../lib/pareja/reliquias'
import { useStore } from '../../../store/useStore'

const AUDIO_MAX = 4 * 1024 * 1024

function initial(kind, item, seed) {
  const values = {}
  for (const f of kindOf(kind).fields) {
    if (f.type === 'mode') values.spotify = item?.extra?.spotify ? `https://open.spotify.com/${item.extra.spotify}` : ''
    else if (f.type === 'choice') values[f.name] = item?.extra?.[f.name] || f.options[0][0]
    else if (f.type === 'check') values[f.name] = Boolean(item?.extra?.[f.name])
    else if (f.extra) values[f.name] = item?.extra?.[f.name] || ''
    else if (f.type === 'paper') values.paper = item?.paper || 'marfil'
    else if (f.type !== 'photo' && f.type !== 'audio') values[f.name] = item?.[f.name] || ''
  }
  return { ...values, ...seed }
}

/** A recording made here, or a file picked from the device. */
function AudioInput({ file, onFile }) {
  const toast = useStore((s) => s.toast)
  const recorder = useRef(null)
  const [recording, setRecording] = useState(false)
  useEffect(() => () => recorder.current?.stream.getTracks().forEach((t) => t.stop()), [])
  const toggle = async () => {
    if (recording) return recorder.current.stop()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const chunks = []
      const made = new MediaRecorder(stream, { audioBitsPerSecond: 48000 })
      made.ondataavailable = (e) => chunks.push(e.data)
      made.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        setRecording(false)
        onFile(new File(chunks, 'voz.webm', { type: (made.mimeType || 'audio/webm').split(';')[0] }))
      }
      recorder.current = made
      made.start()
      setRecording(true)
    } catch {
      toast('No se pudo usar el micrófono.', { tone: 'error' })
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {typeof window !== 'undefined' && window.MediaRecorder && (
        <button type="button" className="btn min-h-11" onClick={toggle}>{recording ? <Square size={14} /> : <Mic size={14} />} {recording ? R.stop : R.record}</button>
      )}
      <label className="btn min-h-11 cursor-pointer">{R.file}
        <input type="file" accept="audio/*" className="sr-only" onChange={(e) => onFile(e.target.files?.[0] || null)} />
      </label>
      {file && <span className="text-sm text-ink-2">{file.name}</span>}
    </div>
  )
}

/** One form for every reliquia: the fields come from its kind. */
export default function ReliquiaForm({ kind, item, seed, onClose, onSaved }) {
  const toast = useStore((s) => s.toast)
  const [values, setValues] = useState({})
  const [photo, setPhoto] = useState(null)
  const [audio, setAudio] = useState(null)
  const [mode, setMode] = useState('audio')
  const [busy, setBusy] = useState(false)
  const open = Boolean(kind)
  useEffect(() => {
    if (!kind) return
    setValues(initial(kind, item, seed))
    setMode(item?.extra?.spotify ? 'spotify' : 'audio')
    setPhoto(null)
    setAudio(null)
  }, [kind, item, seed])

  const set = (name, value) => setValues((v) => ({ ...v, [name]: value }))
  const save = async () => {
    setBusy(true)
    try {
      if (audio && audio.size > AUDIO_MAX) throw new Error('El audio pesa demasiado (máximo 4 MB).')
      const body = { kind, extra: {} }
      for (const f of kindOf(kind).fields) {
        if (f.type === 'mode') body.extra.spotify = mode === 'spotify' ? values.spotify : ''
        else if (f.type === 'photo' || f.type === 'audio') continue
        else if (f.extra) body.extra[f.name] = values[f.name]
        else body[f.name] = values[f.name]
      }
      for (const key of ['x', 'y']) if (seed?.[key] !== undefined) body.extra[key] = seed[key]
      if (photo) {
        const { blob, width, height } = await shrink(photo)
        body.mediaId = (await parejaApi.uploadPhoto(blob, { width, height })).id
      }
      let saved
      if (item) {
        const { kind: _kind, ...changes } = body
        saved = await parejaApi.editKeepsake(item.id, changes)
      } else saved = await parejaApi.createKeepsake(body)
      // a song with only a recording still needs words first: the label or the dedication
      if (audio) saved = await parejaApi.uploadKeepsakeAudio(saved.id, audio)
      onSaved(saved)
      onClose()
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const field = (f) => {
    const common = { className: 'pareja-field', value: values[f.name] ?? '', onChange: (e) => set(f.name, e.target.value), 'aria-label': f.label }
    if (f.type === 'area') return <textarea key={f.name} {...common} className="pareja-field min-h-24" placeholder={f.label} maxLength={f.name === 'body' ? 20000 : 600} />
    if (f.type === 'text') return <input key={f.name} {...common} placeholder={f.label} maxLength={200} />
    if (f.type === 'date') return <label key={f.name} className="grid gap-1 text-sm text-ink-3">{f.label}<input type="date" {...common} /></label>
    if (f.type === 'paper') return <label key={f.name} className="grid gap-1 text-sm text-ink-3">{f.label}<select {...common}>{PAPERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
    if (f.type === 'check') return <label key={f.name} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={Boolean(values[f.name])} onChange={(e) => set(f.name, e.target.checked)} /> {f.label}</label>
    if (f.type === 'choice') {
      return (
        <fieldset key={f.name} className="grid gap-2">
          <legend className="mb-1 text-sm text-ink-3">{f.label}</legend>
          <div className="flex flex-wrap gap-2">{f.options.map(([k, l]) => <button key={k} type="button" className="pareja-chip min-h-11" aria-pressed={values[f.name] === k} onClick={() => set(f.name, k)}>{l}</button>)}</div>
        </fieldset>
      )
    }
    if (f.type === 'photo') {
      return (
        <label key={f.name} className="grid cursor-pointer place-items-center gap-2 rounded-xl border border-dashed border-line-strong p-5 text-ink-2">
          <ImagePlus size={20} /><span>{photo ? photo.name : R.pickPhoto}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => setPhoto(e.target.files?.[0] || null)} />
        </label>
      )
    }
    if (f.type === 'audio') return <div key={f.name} className="grid gap-1 text-sm text-ink-3">{f.label}<AudioInput file={audio} onFile={setAudio} /></div>
    return (
      <div key="mode" className="grid gap-2">
        <div className="flex gap-2" role="group" aria-label={f.label}>
          {[['audio', R.own], ['spotify', R.spotify]].map(([k, l]) => <button key={k} type="button" className="pareja-chip min-h-11" aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}
        </div>
        {mode === 'audio' ? <AudioInput file={audio} onFile={setAudio} />
          : <input className="pareja-field" aria-label={R.spotify} placeholder={R.spotifyHint} inputMode="url" value={values.spotify || ''} onChange={(e) => set('spotify', e.target.value)} />}
      </div>
    )
  }

  return (
    <Dialog
      open={open} onClose={onClose} title={open ? kindOf(kind).add : ''}
      footer={<button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? <Spinner size={14} /> : null} {R.save}</button>}
    >
      {open && <div className="grid gap-3">{kindOf(kind).fields.map(field)}</div>}
    </Dialog>
  )
}
