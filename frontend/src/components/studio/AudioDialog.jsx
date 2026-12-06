import { useEffect, useRef, useState } from 'react'
import { Disc3, Mic, Music2, Square, Upload } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { Segmented, Spinner } from '../ui/Bits'
import { cleanLabel } from '../../lib/studioBlocks'
import {
  AUDIO_ACCEPT,
  MAX_AUDIO_MB,
  MAX_AUDIO_SECONDS,
  audioApi,
  canRecord,
  checkAudioFile,
  extensionForMime,
  fmtDuration,
  readDuration,
  recordingError,
  startRecording,
} from '../../lib/studioMedia'
import { useStore } from '../../store/useStore'
import { studioMedia as copy } from '../../lib/copy'

/**
 * Add an audio to the page: upload a file, record with the microphone (only after an explicit
 * click, and the browser asks for permission) or reuse one from the library.
 * `onInsert(audio, title)` receives the library entry ({token, duration, …}).
 */
export default function AudioDialog({ open, onClose, onInsert }) {
  const toast = useStore((s) => s.toast)
  const [tab, setTab] = useState('upload')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [library, setLibrary] = useState(null)
  const [rec, setRec] = useState({ state: 'idle', seconds: 0, take: null }) // idle | recording | done
  const recorder = useRef(null)
  const previewUrl = useRef(null)

  const reset = () => {
    recorder.current?.cancel()
    recorder.current = null
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = null
    setRec({ state: 'idle', seconds: 0, take: null })
  }

  useEffect(() => {
    if (!open) return
    setTitle('')
    setBusy(false)
    reset()
    audioApi
      .list()
      .then((rows) => {
        setLibrary(rows)
        setTab((t) => (t === 'upload' && rows.length ? 'library' : t))
      })
      .catch(() => setLibrary([]))
    return reset
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const place = (audio) => {
    onInsert(audio, cleanLabel(title || audio.title || ''))
    onClose()
  }

  const send = async (blob, { duration, name }) => {
    setBusy(true)
    try {
      const audio = await audioApi.upload(blob, { duration, title: cleanLabel(title), name })
      place(audio)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const onFile = async (file) => {
    const problem = checkAudioFile(file)
    if (problem) return toast(problem, { tone: 'error' })
    const duration = await readDuration(file)
    if (duration && duration > MAX_AUDIO_SECONDS) return toast(`El audio dura más de ${MAX_AUDIO_SECONDS / 60} minutos, que es el máximo.`, { tone: 'error' })
    await send(file, { duration, name: file.name })
  }

  const begin = async () => {
    try {
      recorder.current = await startRecording({
        onTick: (seconds) => setRec((r) => (r.state === 'recording' ? { ...r, seconds } : r)),
        onLimit: () => {
          toast(copy.limitReached(MAX_AUDIO_SECONDS / 60), { tone: 'info' })
          finishRecording()
        },
      })
      setRec({ state: 'recording', seconds: 0, take: null })
    } catch (err) {
      toast(recordingError(err), { tone: 'error' })
    }
  }

  const finishRecording = async () => {
    const r = recorder.current
    if (!r) return
    const take = await r.stop()
    recorder.current = null
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = URL.createObjectURL(take.blob)
    setRec({ state: 'done', seconds: take.seconds, take })
  }

  const useTake = () => send(rec.take.blob, { duration: rec.take.seconds, name: `grabacion.${extensionForMime(rec.take.mime)}` })

  return (
    <Dialog open={open} onClose={onClose} title={copy.audioTitle} width="max-w-xl">
      <label className="block">
        <span className="kicker mb-1.5 block">{copy.audioTitleLabel}</span>
        <input className="field" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder={copy.audioTitlePlaceholder} enterKeyHint="done" />
      </label>

      <div className="mt-5">
        <Segmented
          layoutId="audio-tabs"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'upload', label: copy.audioUpload, icon: <Upload size={14} /> },
            { value: 'record', label: copy.audioRecord, icon: <Mic size={14} /> },
            { value: 'library', label: copy.audioLibrary, icon: <Music2 size={14} /> },
          ]}
        />
      </div>

      {tab === 'upload' && (
        <label className="mt-5 flex min-h-44 cursor-pointer flex-col items-center justify-center gap-3 rounded-[22px] border-2 border-dashed border-line-strong p-6 text-center transition hover:border-ink-3">
          {busy ? <Spinner size={26} className="text-accent" /> : <Disc3 size={30} className="text-ink-3" />}
          <span className="font-display text-xl">{busy ? copy.uploadingAudio : copy.chooseAudio}</span>
          <span className="max-w-sm text-sm text-ink-3">{copy.audioHint(MAX_AUDIO_MB, MAX_AUDIO_SECONDS / 60)}</span>
          <input type="file" accept={AUDIO_ACCEPT} hidden disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
      )}

      {tab === 'record' && (
        <div className="mt-5 flex min-h-44 flex-col items-center justify-center gap-4 rounded-[22px] border border-line p-6 text-center">
          {!canRecord() ? (
            <p className="max-w-sm text-sm text-ink-2">{copy.recordUnsupported}</p>
          ) : rec.state === 'idle' ? (
            <>
              <p className="max-w-sm text-sm text-ink-2">{copy.recordIntro}</p>
              <button className="btn btn-primary" onClick={begin}>
                <Mic size={15} /> {copy.allowMic}
              </button>
            </>
          ) : rec.state === 'recording' ? (
            <>
              <p className="flex items-center gap-2 font-mono text-lg" role="timer" aria-live="off">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[var(--ember)]" aria-hidden="true" /> {copy.recording} {fmtDuration(rec.seconds)}
                <span className="text-xs text-ink-3">/ {fmtDuration(MAX_AUDIO_SECONDS)}</span>
              </p>
              <button className="btn btn-ink" onClick={finishRecording}>
                <Square size={14} /> {copy.stopRecording}
              </button>
            </>
          ) : (
            <>
              <audio controls src={previewUrl.current} className="w-full max-w-sm" />
              <p className="font-mono text-xs text-ink-3">{fmtDuration(rec.seconds)}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <button className="btn" onClick={reset} disabled={busy}>
                  {copy.recordAgain}
                </button>
                <button className="btn btn-primary" onClick={useTake} disabled={busy}>
                  {busy ? <Spinner size={14} /> : null} {copy.useRecording}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'library' && (
        <div className="mt-5">
          {library === null ? (
            <div className="shimmer h-16 rounded-2xl" />
          ) : library.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line-strong p-8 text-center text-sm text-ink-2">{copy.noAudios}</p>
          ) : (
            <ul className="max-h-[40vh] space-y-2 overflow-y-auto">
              {library.map((a) => (
                <li key={a.id}>
                  <button className="flex w-full items-center gap-3 rounded-2xl border border-line px-4 py-3 text-left transition hover:bg-surface-2" onClick={() => place(a)}>
                    <Music2 size={16} className="shrink-0 text-ink-3" />
                    <span className="min-w-0 flex-1 truncate">{a.title || copy.untitledAudio}</span>
                    <span className="font-mono text-xs text-ink-3">{fmtDuration(a.duration)}</span>
                    {a.usedBy > 0 && <span className="font-mono text-[10px] text-ink-3">en {a.usedBy}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Dialog>
  )
}
