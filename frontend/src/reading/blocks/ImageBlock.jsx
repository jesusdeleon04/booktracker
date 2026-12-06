import { useState } from 'react'
import SessionImg from './SessionImg'

/** A figure with its caption. Broken images degrade to the caption alone. */
export default function ImageBlock({ src, alt = '', caption }) {
  const [broken, setBroken] = useState(false)
  return (
    <figure className="rr-figure">
      {!broken && <SessionImg src={src} alt={alt || caption || ''} loading="lazy" decoding="async" onError={() => setBroken(true)} draggable={false} />}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  )
}
