import { useEffect, useRef, useState } from 'react'
import { dayLabel } from '../../../lib/pareja/kinds'
import { A } from '../../../lib/pareja/album'

const OPENING = 1000

/** The album closed, with its cloth cover: opening swings it on the spine and shows the paper under it. */
export default function Portada({ partner, since, onOpen }) {
  const [opening, setOpening] = useState(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  const open = () => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return onOpen()
    setOpening(true)
    timer.current = setTimeout(onOpen, OPENING)
  }
  return (
    <div className="portada">
      <button type="button" className={`portada-libro ${opening ? 'is-opening' : ''}`} onClick={open} disabled={opening} aria-label={A.openAlbum}>
        <span className="portada-debajo" aria-hidden="true" />
        <span className="portada-tapa">
          <img src="/eros/portada.webp" alt="" width="843" height="871" draggable="false" />
          <span className="portada-placa" aria-hidden="true">Eros</span>
        </span>
      </button>
      <p className="portada-pie">{[partner, since && dayLabel(since)].filter(Boolean).join(' · ')}</p>
      <button type="button" className="btn btn-primary min-h-11 px-8" onClick={open} disabled={opening}>{A.open}</button>
    </div>
  )
}
