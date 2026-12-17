import { useRef, useState } from 'react'
import { usePhoto } from '../Pieces'
import { dayLabel } from '../../../lib/pareja/kinds'
import { A, PLAN_STATUS } from '../../../lib/pareja/album'

const KEYS = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }
const clamp = (v) => Math.min(98, Math.max(2, v))

/** What is on the paper: the original as it is today, plus what somebody wrote on this piece. */
function Face({ item }) {
  const s = item.source
  const src = usePhoto(s?.photoUrl)
  return (
    <span className="scrap-face">
      {item.missing && <span className="scrap-gone">{A.gone}</span>}
      {s?.photoUrl && (src ? <img src={src} alt="" draggable="false" /> : <span className="scrap-blank" />)}
      {s?.type === 'music' && (s.style === 'vinilo'
        ? <span className="scrap-vinyl"><b>{s.title}</b></span>
        : <span className="scrap-cassette"><b>{s.title}</b><i /></span>)}
      {s?.artworkUrl && <img src={s.artworkUrl} alt="" referrerPolicy="no-referrer" draggable="false" />}
      {item.refKind === 'plan' && s && <span className={`scrap-stamp is-${s.status}`}>{PLAN_STATUS[s.status]}</span>}
      {s?.title && s.type !== 'music' && <span className="scrap-title">{s.title}</span>}
      {s?.body && <span className="scrap-body">{s.body}</span>}
      {(s?.date || s?.authorName) && <span className="scrap-meta">{[s.date && dayLabel(s.date), s.authorName].filter(Boolean).join(' · ')}</span>}
      {item.note && <span className="scrap-note">{item.note}</span>}
      {item.caption && <span className="scrap-caption">{item.caption}</span>}
    </span>
  )
}

/** One sheet: a free canvas. Drag with the finger or the mouse; arrows move the selected piece. */
export default function Sheet({ page, writable, selected, onSelect, onMove, onOpen, editing, children, number }) {
  const paper = useRef(null)
  const drag = useRef(null)
  const [live, setLive] = useState(null) // { id, x, y } while dragging
  const dragged = useRef(false)

  const down = (item) => (e) => {
    dragged.current = false
    onSelect(item.id)
    if (!writable || item.locked || e.button > 0) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const box = paper.current.getBoundingClientRect()
    drag.current = { id: item.id, px: e.clientX, py: e.clientY, x: item.x, y: item.y, w: box.width || 1, h: box.height || 1, last: null }
  }
  const move = (e) => {
    const d = drag.current
    if (!d || (!d.last && Math.abs(e.clientX - d.px) + Math.abs(e.clientY - d.py) <= 4)) return
    d.last = { id: d.id, x: clamp(d.x + ((e.clientX - d.px) / d.w) * 100), y: clamp(d.y + ((e.clientY - d.py) / d.h) * 100) }
    dragged.current = true
    setLive(d.last)
  }
  const up = async () => {
    const d = drag.current
    drag.current = null
    if (d?.last) {
      await onMove(d.id, { x: d.last.x, y: d.last.y, front: true })
      setLive(null)
    }
  }
  const key = (item) => (e) => {
    const step = KEYS[e.key]
    if (!step || !writable || item.locked) return
    e.preventDefault()
    e.stopPropagation() // the arrows move the piece, not the page
    onMove(item.id, { x: clamp(item.x + step[0]), y: clamp(item.y + step[1]) })
  }

  return (
    <div ref={paper} className={`sheet paper-${page.paper}`} aria-label={`${A.sheet} ${number}`} role="group" onPointerDown={(e) => e.target === paper.current && onSelect(null)}>
      {page.items.map((item) => {
        const at = live?.id === item.id ? live : item
        if (editing === item.id) return null
        return (
          <button
            key={item.id} type="button" data-item={item.id}
            className={`scrap fix-${item.fixStyle} kind-${item.source?.type || item.refKind} ${selected === item.id ? 'is-selected' : ''} ${item.locked ? 'is-locked' : ''} ${live?.id === item.id ? 'is-dragging' : ''}`}
            style={{ left: `${at.x}%`, top: `${at.y}%`, width: `${item.size}%`, zIndex: live?.id === item.id ? 999 : item.z, '--rot': `${item.rot}deg` }}
            onPointerDown={down(item)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={() => { onSelect(item.id); if (!dragged.current && writable && !item.locked) onOpen?.(item) }} onKeyDown={key(item)}
          >
            <span className="scrap-fix" aria-hidden="true" />
            <Face item={item} />
          </button>
        )
      })}
      {children}
      <span className="folio">{number}</span>
    </div>
  )
}
