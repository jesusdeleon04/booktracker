import { useEffect, useRef, useState } from 'react'
import { prepareImage, studioApi } from '../../lib/studio'
import { AUDIO_ACCEPT, audioApi, audioBlobUrl, canRecord, checkAudioFile, extensionForMime, readDuration, recordingError, startRecording } from '../../lib/studioMedia'
import './quicknote.css'

const MAX_CHARS = 20000
const MAX_MEDIA = 8

/** The first words of a note, for messages (the note itself is saved whole). */
export const shortNote = (text) => {
  const line = (text || '').split('\n')[0]
  if (!line) return 'Tu nota'
  return line.length > 60 || text.includes('\n') ? `${line.slice(0, 60)}…` : line
}

/**
 * The quick inbox: a roomy text box that also takes photos and audios (picked, pasted or recorded).
 * Files are sent to the Studio library when saving; if anything fails, nothing typed or attached is lost.
 */
export default function QuickNote({ label, placeholder = 'Una idea, un nombre, una duda…', compact = false, disabled = false, onSave }) {
  const [text, setText] = useState('')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [recording, setRecording] = useState(null)
  const recorder = useRef(null)
  useEffect(() => () => recorder.current?.cancel(), [])

  const add = (list) => {
    setError('')
    const next = []
    for (const file of list) {
      const type = file.type.startsWith('image/') ? 'imagen' : 'audio'
      const problem = type === 'audio' ? checkAudioFile(file) : null
      if (problem) setError(problem)
      else next.push({ type, file, name: file.name || (type === 'imagen' ? 'foto' : 'audio') })
    }
    setFiles((now) => {
      if (now.length + next.length > MAX_MEDIA) setError(`Una nota admite hasta ${MAX_MEDIA} fotos o audios.`)
      return [...now, ...next].slice(0, MAX_MEDIA)
    })
  }

  const keep = ({ blob, seconds, mime }) => {
    recorder.current = null
    setRecording(null)
    setFiles((now) => [...now, { type: 'audio', file: blob, seconds, name: `grabacion.${extensionForMime(mime)}` }].slice(0, MAX_MEDIA))
  }
  const record = async () => {
    setError('')
    try {
      if (recorder.current) return keep(await recorder.current.stop())
      recorder.current = await startRecording({
        onTick: (s) => setRecording(Math.floor(s)),
        onLimit: async () => keep(await recorder.current.stop()),
      })
      setRecording(0)
    } catch (err) {
      setError(recordingError(err))
    }
  }

  const upload = async (item) => {
    if (item.token) return item
    if (item.type === 'imagen') {
      const ready = await prepareImage(item.file)
      item.token = (await studioApi.uploadImage(ready.blob, ready)).token
    } else {
      const duration = item.seconds || (await readDuration(item.file))
      item.token = (await audioApi.upload(item.file, { duration, name: item.name, title: 'Nota del Atlas' })).token
    }
    return item
  }

  const empty = !text.trim() && !files.length
  const send = async (e) => {
    e?.preventDefault()
    if (disabled || busy || empty || recording !== null) return
    setBusy(true)
    setError('')
    try {
      const media = []
      for (const item of files) media.push({ type: item.type, token: (await upload(item)).token })
      await onSave(text.trim(), media)
      setText('')
      setFiles([])
    } catch (err) {
      setError(err?.message || 'No se pudo guardar.')
    } finally {
      setBusy(false)
    }
  }

  const btn = compact ? 'btn btn-sm' : 'atlas-btn is-sm'
  const picker = (title, accept) => (
    <label className={`${btn} quicknote-pick`}>
      {title}
      <input type="file" className="sr-only" accept={accept} multiple disabled={disabled || busy} onChange={(e) => { add([...e.target.files]); e.target.value = '' }} />
    </label>
  )
  return (
    <form className={`quicknote ${compact ? 'is-compact' : 'atlas-inbox'}`} onSubmit={send}>
      {!compact && <span className="atlas-eyebrow">{label}</span>}
      <textarea
        className={compact ? 'field' : 'atlas-notes'}
        aria-label={label}
        placeholder={placeholder}
        rows={compact ? 3 : 6}
        maxLength={MAX_CHARS}
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && send(e)}
        onPaste={(e) => {
          const pasted = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'))
          if (pasted.length) { e.preventDefault(); add(pasted) }
        }}
      />
      {files.length > 0 && (
        <ul className="quicknote-files">
          {files.map((f, i) => (
            <li key={i}>
              {f.type === 'imagen' ? 'Foto' : 'Audio'}: {f.name}
              <button type="button" aria-label={`Quitar ${f.name}`} disabled={busy} onClick={() => setFiles((now) => now.filter((x) => x !== f))}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="quicknote-actions">
        {picker('Foto', 'image/*')}
        {picker('Audio', AUDIO_ACCEPT)}
        {canRecord() && (
          <button type="button" className={btn} onClick={record} disabled={disabled || busy}>
            {recording === null ? 'Grabar voz' : `Detener (${recording} s)`}
          </button>
        )}
        <button type="submit" className={`${compact ? 'btn btn-sm' : 'atlas-btn is-primary'} quicknote-save`} disabled={disabled || busy || empty || recording !== null}>
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
      {error && <p className="quicknote-error" role="alert">{error}</p>}
    </form>
  )
}

function NoteAudio({ token }) {
  const [src, setSrc] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    audioBlobUrl(`/api/studio/audio/${token}`).then(setSrc).catch((e) => setError(e.message))
  }, [token])
  return error ? <p className="atlas-hint">{error}</p> : <audio controls src={src || undefined} />
}

/** The photos and audios kept with a card. */
export function NoteMedia({ items }) {
  if (!items?.length) return null
  return (
    <div className="quicknote-media">
      {items.map((m) =>
        m.type === 'imagen' ? (
          <a key={m.token} href={`/api/studio/media/${m.token}`} target="_blank" rel="noreferrer">
            <img src={`/api/studio/media/${m.token}`} alt="Foto de la nota" loading="lazy" />
          </a>
        ) : (
          <NoteAudio key={m.token} token={m.token} />
        ),
      )}
    </div>
  )
}
