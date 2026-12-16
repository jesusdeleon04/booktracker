import { useCallback, useEffect, useState } from 'react'

const KEY = 'bt-install-dismissed'

// Captured once at module load: Chrome fires it early, possibly before React mounts.
let deferred = null
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e
    window.dispatchEvent(new Event('bt-install-ready'))
  })
}

function detect() {
  if (typeof navigator === 'undefined') return { ios: false, safari: false, standalone: false }
  const ua = navigator.userAgent
  // iPadOS 13+ reports itself as a Mac with touch.
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  // Only Safari can add to the home screen on iOS < 16.4; other browsers (Chrome/Firefox/Edge/in-app) carry their own markers.
  const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA|FBAN|FBAV|Instagram/.test(ua)
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true
  return { ios, safari, standalone }
}

function wasDismissed() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/**
 * kind: 'ios' (show the Share → «Añadir a pantalla de inicio» guide), 'prompt' (Chrome/Android native prompt) or null (show nothing).
 */
export function useInstallShortcut() {
  const [env] = useState(detect)
  const [hasPrompt, setHasPrompt] = useState(!!deferred)
  const [dismissed, setDismissed] = useState(wasDismissed)

  useEffect(() => {
    const on = () => setHasPrompt(true)
    const done = () => {
      deferred = null
      setHasPrompt(false)
    }
    window.addEventListener('bt-install-ready', on)
    window.addEventListener('appinstalled', done)
    return () => {
      window.removeEventListener('bt-install-ready', on)
      window.removeEventListener('appinstalled', done)
    }
  }, [])

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      /* private mode: just hide for this visit */
    }
    setDismissed(true)
  }, [])

  const install = useCallback(async () => {
    if (!deferred) return
    const p = deferred
    deferred = null
    setHasPrompt(false)
    await p.prompt()
  }, [])

  let kind = null
  if (!env.standalone && !dismissed) {
    if (env.ios && env.safari) kind = 'ios'
    else if (hasPrompt) kind = 'prompt'
  }
  return { kind, install, dismiss }
}
