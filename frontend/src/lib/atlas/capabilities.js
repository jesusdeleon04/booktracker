// Which automatic features this server runs. The published service (Render) turns the heavy analysis and Gemini off;
// the local server (127.0.0.1:5000) and Cloud Run keep them on. The manual Atlas never depends on this.
import { useEffect, useState } from 'react'
import { atlasApi } from './api'

export const LOCAL_ONLY_MESSAGE = 'El análisis automático solo está disponible en la versión local.'

const ON = { heavyAnalysis: true, gemini: true, message: LOCAL_ONLY_MESSAGE }
let cached = null // the answer, once known (it only changes when the server restarts)
let pending = null

function load() {
  if (cached) return Promise.resolve(cached)
  if (!pending) {
    pending = Promise.resolve(atlasApi.capabilities?.())
      .then((c) => (cached = c && typeof c === 'object' ? { ...ON, ...c } : ON))
      .catch(() => ON) // unknown: leave the buttons as they were; the server still answers a controlled notice
      .finally(() => { pending = null })
  }
  return pending
}

export function resetCapabilities() {
  cached = null
  pending = null
}

/** {heavyAnalysis, gemini, message, ready}: optimistic (everything on) until the server answers (`ready` says it did). */
export function useAtlasCapabilities() {
  const [caps, setCaps] = useState(cached ? { ...cached, ready: true } : { ...ON, ready: false })
  useEffect(() => {
    let live = true
    load().then((c) => live && setCaps({ ...c, ready: true }))
    return () => { live = false }
  }, [])
  return caps
}

/** True when a failed request is the server's «analysis_disabled» notice (a 503 with that code). */
export const isAnalysisDisabled = (err) => err?.payload?.code === 'analysis_disabled'
