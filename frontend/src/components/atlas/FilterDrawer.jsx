import { createContext, useContext, useState } from 'react'
import { createPortal } from 'react-dom'
import { OriginLegend } from './Origin'

const Slot = createContext(undefined)

/** Controls that belong in the drawer. Each view keeps its own state and only renders its controls here; without a
 *  drawer around (a view on its own) they stay where they are written. */
export function InDrawer({ children }) {
  const slot = useContext(Slot)
  if (slot === undefined) return children
  return slot ? createPortal(children, slot) : null
}

const narrow = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 899px)').matches

/**
 * «Filtros y capas», the sheet hinged to the folders. It wraps the view (`children`) so that the view can send its
 * controls here; `show` says whether the open view has any. Folded on narrow screens until asked for.
 */
export default function FilterDrawer({ show, children }) {
  const [slot, setSlot] = useState(null)
  const [open, setOpen] = useState(() => !narrow())
  return (
    <Slot.Provider value={slot}>
      {show && (
        <aside className={`atlas-cajon${open ? ' is-open' : ''}`} aria-label="Filtros y capas">
          <button type="button" className="atlas-cajon-head" aria-expanded={open} aria-controls="atlas-cajon-body" onClick={() => setOpen(!open)}>
            <span>Filtros y capas</span>
            <i aria-hidden="true">{open ? '◂' : '▸'}</i>
          </button>
          <div id="atlas-cajon-body" className="atlas-cajon-body" hidden={!open}>
            <div ref={setSlot} className="atlas-cajon-slot" />
            <OriginLegend />
          </div>
        </aside>
      )}
      <div className="atlas-main">{children}</div>
    </Slot.Provider>
  )
}
