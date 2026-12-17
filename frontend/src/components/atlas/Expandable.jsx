import { useEffect, useState } from 'react'
import './expand.css'

/** Any map or board, on the whole screen. The same elements stay mounted, so nothing typed, selected or placed is lost. */
export default function Expandable({ label, children }) {
  const [full, setFull] = useState(false)
  useEffect(() => {
    if (!full) return undefined
    const esc = (e) => e.key === 'Escape' && !e.defaultPrevented && setFull(false)
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', esc)
    return () => {
      document.body.style.overflow = before
      window.removeEventListener('keydown', esc)
    }
  }, [full])
  return (
    <div className={`atlas-expand${full ? ' is-full' : ''}`} role={full ? 'dialog' : undefined} aria-label={full ? label : undefined}>
      <div className="atlas-expand-bar">
        <button type="button" aria-pressed={full} onClick={() => setFull(!full)}>{full ? '✕ Salir de vista completa' : '⤢ Vista completa'}</button>
      </div>
      {children}
    </div>
  )
}
