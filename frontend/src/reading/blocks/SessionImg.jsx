import { useEffect, useRef, useState } from 'react'
import { authHeaders } from '../../lib/api'

const cache = new Map()

/** True for images that only exist behind the session (a friend's frozen book): never a public URL. */
export const needsSession = (src) => typeof src === 'string' && /^\/api\/(book-(publications|gifts)|studio\/editions)\//.test(src)

/** An <img> that fetches with the session when the picture is private, from memory (blob), and falls
 *  back to nothing when it can't be loaded. Public/own images keep using the plain URL. */
export default function SessionImg({ src, onError, ...rest }) {
  const fail = useRef(onError)
  fail.current = onError
  const [url, setUrl] = useState(() => (needsSession(src) ? cache.get(src) || null : src))
  useEffect(() => {
    if (!needsSession(src)) {
      setUrl(src)
      return
    }
    if (cache.has(src)) {
      setUrl(cache.get(src))
      return
    }
    let alive = true
    fetch(src, { headers: authHeaders() })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(String(res.status)))))
      .then((blob) => {
        const u = URL.createObjectURL(blob)
        cache.set(src, u)
        if (alive) setUrl(u)
      })
      .catch(() => alive && fail.current?.())
    return () => {
      alive = false
    }
  }, [src])
  if (!url) return null
  return <img src={url} onError={onError} {...rest} />
}
