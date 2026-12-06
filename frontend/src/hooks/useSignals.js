import { useEffect, useRef } from 'react'
import { signalSettings, trackSeen } from '../lib/signals'

/** Seconds the page was visible while this item stayed open. */
export function useDwell(key, send) {
  const sendRef = useRef(send)
  sendRef.current = send
  useEffect(() => {
    if (!key) return
    let total = 0
    let since = document.visibilityState === 'visible' ? Date.now() : null
    const stop = () => {
      if (since) total += (Date.now() - since) / 1000
      since = null
    }
    const onVisibility = () => (document.visibilityState === 'visible' ? (since = since || Date.now()) : stop())
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      stop()
      const { dwellMinSeconds, dwellCapSeconds } = signalSettings()
      if (total >= dwellMinSeconds) sendRef.current(Math.round(Math.min(total, dwellCapSeconds)))
    }
  }, [key])
}

/** A card at least 60 % on screen for a second counts as seen. */
export function useImpression(key, send) {
  const ref = useRef(null)
  const sendRef = useRef(send)
  sendRef.current = send
  useEffect(() => {
    const el = ref.current
    if (!el || !key || !('IntersectionObserver' in window)) return
    let timer = null
    const observer = new IntersectionObserver(
      ([entry]) => {
        clearTimeout(timer)
        if (entry.isIntersecting) timer = setTimeout(() => trackSeen(key, () => sendRef.current()), 1000)
      },
      { threshold: 0.6 },
    )
    observer.observe(el)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [key])
  return ref
}

/** Calls `onRead` once: the end has been on screen and there was time to read it. */
export function useReadToEnd(key, words, onRead) {
  const ref = useRef(null)
  const onReadRef = useRef(onRead)
  onReadRef.current = onRead
  useEffect(() => {
    const el = ref.current
    if (!el || !key || !('IntersectionObserver' in window)) return
    const { readMinSeconds, wordsPerSecond } = signalSettings()
    const earliest = Date.now() + Math.max(readMinSeconds, (words || 0) / wordsPerSecond) * 1000
    let timer = null
    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timer)
      if (!entry.isIntersecting) return
      timer = setTimeout(
        () => {
          observer.disconnect()
          onReadRef.current()
        },
        Math.max(800, earliest - Date.now()),
      )
    })
    observer.observe(el)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [key, words])
  return ref
}
