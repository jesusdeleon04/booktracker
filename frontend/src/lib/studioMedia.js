// Audio for the Writer's Studio: the library API, playback with the session, recording.
import { api, ApiError, authHeaders } from './api'

export const AUDIO_FORMATS = ['mp3', 'm4a', 'ogg', 'webm']
export const AUDIO_ACCEPT = '.mp3,.m4a,.ogg,.oga,.webm,audio/mpeg,audio/mp4,audio/ogg,audio/webm'
export const MAX_AUDIO_MB = 15
export const MAX_AUDIO_SECONDS = 10 * 60

export const audioApi = {
  list: () => api.get('/studio/audio'),
  limits: () => api.get('/studio/audio/limits'),
  remove: (id, force = false) => api.del(`/studio/audio/${id}${force ? '?force=1' : ''}`),
  mediaSize: () => api.get('/studio/media-size'),
  async upload(blob, { duration, title = '', name = 'audio' } = {}) {
    const form = new FormData()
    form.append('file', blob, name)
    if (duration) form.append('duration', String(duration))
    if (title) form.append('title', title)
    let res
    try {
      res = await fetch('/api/studio/audio', { method: 'POST', body: form, headers: authHeaders() })
    } catch {
      throw new ApiError('No se pudo conectar con el servidor para subir el audio.', 0)
    }
    const payload = await res.json().catch(() => null)
    if (!res.ok || payload?.ok === false) throw new ApiError(payload?.error || `Error ${res.status}`, res.status, payload)
    return payload.data
  },
}

// ─── playback: <audio> cannot send the login header, so the file is fetched and played as a blob ───

const blobCache = new Map()

export async function audioBlobUrl(url) {
  if (blobCache.has(url)) return blobCache.get(url)
  const res = await fetch(url, { headers: authHeaders() })
  if (!res.ok) throw new ApiError(res.status === 404 ? 'Este audio ya no está en tu biblioteca.' : 'No se pudo cargar el audio.', res.status)
  const blobUrl = URL.createObjectURL(await res.blob())
  blobCache.set(url, blobUrl)
  return blobUrl
}

export function forgetAudio(url) {
  const blobUrl = blobCache.get(url)
  if (blobUrl) URL.revokeObjectURL(blobUrl)
  blobCache.delete(url)
}

// ─── reading a file's length ────────────────────────────────────────────────

/** Seconds, as the browser decodes them; null when it cannot tell (some recordings report Infinity). */
export function readDuration(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob)
    const a = new Audio()
    let done = false
    const finish = (value) => {
      if (done) return
      done = true
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(value) && value > 0 ? Math.round(value * 10) / 10 : null)
    }
    a.preload = 'metadata'
    a.onloadedmetadata = () => finish(a.duration)
    a.onerror = () => finish(null)
    setTimeout(() => finish(null), 6000)
    a.src = url
  })
}

/** Why a file cannot be used, before sending it (null when it can). */
export function checkAudioFile(file, { maxBytes = MAX_AUDIO_MB * 1024 * 1024 } = {}) {
  if (!file) return 'No se recibió ningún audio.'
  if (file.size > maxBytes) return `El audio pesa ${(file.size / 1024 / 1024).toFixed(1)} MB y el máximo es ${Math.round(maxBytes / 1024 / 1024)} MB.`
  const ext = (file.name.split('.').pop() || '').toLowerCase()
  const okType = /^audio\/(mpeg|mp3|mp4|x-m4a|m4a|ogg|webm)/.test(file.type) || ['mp3', 'm4a', 'ogg', 'oga', 'webm'].includes(ext)
  return okType ? null : 'Formato no compatible. Usa MP3, M4A, OGG o WebM.'
}

// ─── recording ──────────────────────────────────────────────────────────────

const RECORDER_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg']

/** The first recording format this browser can make (Chrome/Firefox: webm or ogg; Safari: mp4), or '' when none. */
export function pickRecorderMime(MR = typeof MediaRecorder !== 'undefined' ? MediaRecorder : null) {
  if (!MR) return ''
  if (typeof MR.isTypeSupported !== 'function') return ''
  return RECORDER_TYPES.find((t) => MR.isTypeSupported(t)) || ''
}

export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

export function extensionForMime(mime = '') {
  if (mime.includes('mp4')) return 'm4a'
  if (mime.includes('ogg')) return 'ogg'
  if (mime.includes('mpeg')) return 'mp3'
  return 'webm'
}

/** A friendly reason for a failed getUserMedia / MediaRecorder call. */
export function recordingError(err) {
  const name = err?.name || ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'No diste permiso para usar el micrófono. Puedes activarlo en los ajustes del navegador para esta página.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No encontramos ningún micrófono en este dispositivo.'
  if (name === 'NotReadableError') return 'Otra aplicación está usando el micrófono. Ciérrala e inténtalo de nuevo.'
  return 'No se pudo empezar a grabar en este navegador. Puedes subir un archivo de audio en su lugar.'
}

/**
 * Starts recording after the explicit click that called it. Returns {stop(): Promise<{blob, seconds, mime}>, cancel()}.
 * Stops by itself at `maxSeconds` (`onLimit` is called) so a recording can never exceed the library's limit.
 */
export async function startRecording({ maxSeconds = MAX_AUDIO_SECONDS, onTick, onLimit } = {}) {
  if (!canRecord()) throw Object.assign(new Error('unsupported'), { name: 'NotSupportedError' })
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const mime = pickRecorderMime()
  let recorder
  try {
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop())
    throw err
  }
  const chunks = []
  recorder.ondataavailable = (e) => e.data?.size && chunks.push(e.data)
  const started = Date.now()
  const release = () => stream.getTracks().forEach((t) => t.stop())
  let timer = null
  let stopping = null
  const finish = () =>
    (stopping ||= new Promise((resolve) => {
      clearInterval(timer)
      recorder.onstop = () => {
        release()
        const type = recorder.mimeType || mime || 'audio/webm'
        resolve({ blob: new Blob(chunks, { type }), seconds: Math.min(maxSeconds, Math.round(((Date.now() - started) / 1000) * 10) / 10), mime: type })
      }
      if (recorder.state !== 'inactive') recorder.stop()
      else recorder.onstop()
    }))
  timer = setInterval(() => {
    const s = (Date.now() - started) / 1000
    onTick?.(s)
    if (s >= maxSeconds) {
      onLimit?.()
      finish()
    }
  }, 250)
  recorder.start(1000)
  return {
    stop: finish,
    cancel() {
      clearInterval(timer)
      recorder.onstop = null
      if (recorder.state !== 'inactive') recorder.stop()
      release()
    },
  }
}

export const fmtDuration = (s) => (Number.isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00')
