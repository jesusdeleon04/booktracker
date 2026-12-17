import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Spinner } from '../ui/Bits'
import { T } from '../../lib/pareja/copy'
import './escritorio.css'

/**
 * A piece of furniture in the meadow with the real things lying on it.
 * `slots` are [left %, top %, tilt] on the picture; what does not fit goes to the next handful.
 */
export default function Mueble({ name, title, action, filters, picture, items, slots, render, empty, children }) {
  const [at, setAt] = useState(0)
  const marco = useRef(null)
  // on a narrow screen the furniture is wider than the window: start at its middle
  useEffect(() => {
    const el = marco.current
    if (el) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
  }, [])
  const pages = Math.max(1, Math.ceil((items?.length || 0) / slots.length))
  const page = Math.min(at, pages - 1)
  const view = (items || []).slice(page * slots.length, (page + 1) * slots.length)
  return (
    <div className={`eros-mueble mueble-${name}`}>
      <header className="escritorio-cabecera">
        <h1 className="pareja-title">{title}</h1>
        {action}
        {filters && <div className="escritorio-cajones" role="group">{filters}</div>}
      </header>
      {items?.length === 0 && <p className="escritorio-nota">{empty}</p>}
      <div className="escritorio-marco" ref={marco}>
        <div className="escritorio">
          <img src={picture.src} alt="" width={picture.width} height={picture.height} draggable="false" />
          {items === null && <div className="absolute inset-0 grid place-items-center"><Spinner /></div>}
          {children}
          <ul aria-label={title}>
            {view.map((it, i) => (
              <li key={it.id} style={{ left: `${slots[i][0]}%`, top: `${slots[i][1]}%`, '--giro': `${slots[i][2]}deg` }}>{render(it)}</li>
            ))}
          </ul>
        </div>
      </div>
      {pages > 1 && (
        <nav className="escritorio-fajos" aria-label={title}>
          <button type="button" className="escritorio-placa" disabled={page === 0} onClick={() => setAt(page - 1)} aria-label={T.libro.prev}><ChevronLeft size={16} /></button>
          <span>{page + 1} {T.libro.of} {pages}</span>
          <button type="button" className="escritorio-placa" disabled={page >= pages - 1} onClick={() => setAt(page + 1)} aria-label={T.libro.next}><ChevronRight size={16} /></button>
        </nav>
      )}
    </div>
  )
}
