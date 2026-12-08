import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, FolderInput, GripVertical, Plus } from 'lucide-react'
import MenuButton from './MenuButton'
import { usePointerDrag, zoneOf } from './usePointerDrag'
import { dropPlace, find, flatten, moveTo, place } from '../../../lib/outline'
import { studioBook as copy } from '../../../lib/copy'
import { AtlasDots } from '../../atlas/WorkshopAtlas'

const OUT = '__out' // first-level writings, outside any part
const LOOSE = '__loose' // «Sin colocar»
const titleOf = (n) => n.title || (n.kind === 'section' ? copy.untitledPart : copy.untitled)
const STATUS = { draft: 'wk-st-draft', revised: 'wk-st-revised', final: 'wk-st-final' }

/** The columns: one per part, then what is outside parts, then «Sin colocar». */
export function columnsOf(tree, unplaced) {
  const cols = []
  for (const n of tree) {
    if (n.kind !== 'section') continue
    cols.push({
      id: n.key, title: titleOf(n), node: n,
      cards: flatten(n.children, new Set(), 2, n).filter((r) => r.node.kind === 'writing').map((r) => ({ key: r.node.key, node: r.node, within: r.parentKey !== n.key ? r.parentTitle : '' })),
    })
  }
  cols.push({ id: OUT, title: copy.outOfParts, cards: tree.filter((n) => n.kind === 'writing').map((n) => ({ key: n.key, node: n })) })
  if (unplaced.length) cols.push({ id: LOOSE, title: copy.unplacedTitle, cards: unplaced.map((w) => ({ key: `u${w.writingId}`, loose: w, node: { ...w, kind: 'writing' } })) })
  return cols
}

/**
 * The index as cards on a board (one column per part), with each chapter's summary. Same three ways to
 * move as the list: the card's buttons and «Mover a…», the keyboard on the handle, and dragging.
 */
export default function OutlineBoard({ tree, change, unplaced, selectedKey, onSelect, announce, atlas }) {
  const [grab, setGrab] = useState(null) // { key, draft }
  const [over, setOver] = useState(null)
  const [narrow, setNarrow] = useState(true)
  const [shown, setShown] = useState(null) // the column a narrow screen shows
  const box = useRef(null)
  const refocus = useRef(null)
  const view = grab?.draft || tree
  const cols = columnsOf(view, unplaced)
  const active = cols.find((c) => c.id === shown) || cols[0]

  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setNarrow(el.clientWidth < 640))
    ro.observe(el)
    setNarrow(el.clientWidth < 640)
    return () => ro.disconnect()
  }, [])

  useLayoutEffect(() => {
    if (!refocus.current) return
    box.current?.querySelector(`[data-card-handle="${refocus.current}"]`)?.focus()
    refocus.current = null
  })

  const colOf = (t, key) => columnsOf(t, unplaced).find((c) => c.cards.some((x) => x.key === key))

  /** Into column `colId`, at the end. A card from «Sin colocar» gets its place in the book. */
  const intoColumn = (t, card, colId) => {
    if (colId === LOOSE) return t
    const parentKey = colId === OUT ? null : colId
    if (card.loose) return place(t, card.loose, parentKey)
    const end = parentKey == null ? t.length : find(t, parentKey).node.children.length
    return moveTo(t, card.key, parentKey, end)
  }

  /** Next to another card: same column, in its order. */
  const nextTo = (t, key, dir) => {
    const col = colOf(t, key)
    if (!col) return t
    const i = col.cards.findIndex((c) => c.key === key)
    const near = col.cards[i + dir]
    if (!near) return t
    const p = dropPlace(t, key, near.key, dir < 0 ? 'before' : 'after')
    return p.ok ? moveTo(t, key, p.parentKey, p.index) : t
  }

  const say = (t, key, verb) => {
    const col = colOf(t, key)
    if (!col) return
    const i = col.cards.findIndex((c) => c.key === key)
    announce(copy[verb](titleOf(col.cards[i].node), i + 1, col.cards.length, col.id === OUT ? null : col.title))
  }

  const commit = (next, key) => {
    if (next === tree) return announce(copy.cannot)
    change(() => next)
    refocus.current = key
    const placed = key.startsWith('u') ? [...flatten(next)].find((r) => r.node.kind === 'writing' && `u${r.node.writingId}` === key)?.key : key
    if (placed) {
      say(next, placed, 'dropped')
      refocus.current = placed
      if (narrow) setShown(colOf(next, placed)?.id)
    }
  }

  const onKey = (e, card) => {
    const key = card.key
    if (card.loose) return
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (!grab) {
        setGrab({ key, draft: tree })
        announce(copy.grabbed(titleOf(card.node)))
      } else {
        const d = grab.draft
        setGrab(null)
        if (d !== tree) change(() => d)
        refocus.current = key
        say(d, key, 'dropped')
      }
      return
    }
    if (e.key === 'Escape' && grab) {
      e.preventDefault()
      setGrab(null)
      refocus.current = key
      announce(copy.cancelled(titleOf(card.node)))
      return
    }
    if (!grab || grab.key !== key) return
    let next = grab.draft
    if (e.key === 'ArrowUp') next = nextTo(next, key, -1)
    else if (e.key === 'ArrowDown') next = nextTo(next, key, 1)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const list = columnsOf(next, unplaced).filter((c) => c.id !== LOOSE)
      const i = list.findIndex((c) => c.cards.some((x) => x.key === key))
      const to = list[i + (e.key === 'ArrowLeft' ? -1 : 1)]
      if (to) next = intoColumn(next, { key }, to.id)
    } else return
    e.preventDefault()
    if (next === grab.draft) return announce(copy.cannot)
    setGrab({ key, draft: next })
    refocus.current = key
    if (narrow) setShown(colOf(next, key)?.id)
    say(next, key, 'moving')
  }

  // ── pointer: onto a card (before/after it) or onto a column's free space (its end) ──
  const locate = (x, y) => {
    const hit = document.elementFromPoint(x, y)
    const card = hit?.closest?.('[data-card]')
    const col = hit?.closest?.('[data-column]')
    if (!col || !box.current?.contains(col)) return null
    if (card && !card.dataset.card.startsWith('u')) return { card: card.dataset.card, zone: zoneOf(card.getBoundingClientRect(), y, false), col: col.dataset.column }
    return { col: col.dataset.column }
  }
  const drop = (t, key) => {
    if (!t || t.col === LOOSE) return
    const all = columnsOf(tree, unplaced).flatMap((c) => c.cards)
    const card = all.find((c) => c.key === key)
    if (!card) return
    let base = tree
    let k = key
    if (card.loose) {
      base = place(tree, card.loose, null)
      k = base[base.length - 1].key
    }
    let next
    if (t.card && t.card !== k) {
      const p = dropPlace(base, k, t.card, t.zone)
      next = p.ok ? moveTo(base, k, p.parentKey, p.index) : tree
    } else next = intoColumn(base, { key: k }, t.col)
    commit(next === base && card.loose ? base : next, k)
  }
  const startDrag = usePointerDrag({
    scroller: box,
    locate,
    onOver: (t, key) => setOver(t ? { ...t, key } : null),
    onDrop: (t, key) => {
      setOver(null)
      drop(t, key)
    },
    onCancel: () => setOver(null),
  })

  // a plain function, not a component: a component made here would remount (and close its menus) on every render
  const column = (col) => (
    <section key={col.id} data-column={col.id} className={`wk-col ${over?.col === col.id && !over.card ? 'is-over' : ''}`} aria-label={col.title}>
      <header className="wk-col-head">
        <h3 className="truncate font-display text-lg">{col.title}</h3>
        <span className="font-mono text-[11px] text-ink-3">{col.cards.length}</span>
      </header>
      {col.cards.length === 0 && <p className="px-2 py-6 text-center text-xs text-ink-3">{copy.emptyColumn}</p>}
      <ol className="space-y-2">
        {col.cards.map((card, i) => {
          const n = card.node
          const title = titleOf(n)
          const summary = n.extra?.summary
          const dropHere = over?.card === card.key ? over : null
          const targets = cols.filter((c) => c.id !== col.id && c.id !== LOOSE)
          return (
            <li
              key={card.key}
              data-card={card.key}
              className={`wk-card ${selectedKey === card.key ? 'is-selected' : ''} ${grab?.key === card.key ? 'is-grabbed' : ''} ${dropHere ? `drop-${dropHere.zone}` : ''} ${n.included === false ? 'is-hidden' : ''}`}
            >
              <div className="flex items-start gap-1">
                <button
                  type="button"
                  data-card-handle={card.key}
                  className="wk-handle wk-touch"
                  aria-label={card.loose ? copy.addToBookOf(title) : copy.moveHandle(title)}
                  aria-pressed={grab?.key === card.key}
                  onKeyDown={(e) => onKey(e, card)}
                  onPointerDown={(e) => startDrag(e, card.key)}
                >
                  <GripVertical size={16} aria-hidden="true" />
                </button>
                <div className="min-w-0 flex-1 pt-1.5">
                  {(card.within || n.guest) && (
                    <span className="wk-level">
                      {card.within}
                      {n.guest && <span className="wk-guest-card">{card.within ? ' · ' : ''}{copy.guestFrom(n.home)}</span>}
                    </span>
                  )}
                  <button type="button" className="wk-title font-display text-lg leading-snug" onClick={() => !card.loose && onSelect(card.key)} aria-current={selectedKey === card.key ? 'true' : undefined}>
                    {title}
                  </button>
                </div>
              </div>
              <p className={`wk-summary ${summary ? '' : 'is-excerpt'}`}>{summary || n.excerpt || '—'}</p>
              <div className="mt-2 flex items-center gap-1">
                <span className={`wk-status ${STATUS[n.status] || STATUS.draft}`}>{copy.status[n.status] || copy.status.draft}</span>
                <span className="wk-meta ml-1 mr-auto">
                  {copy.words(n.words || 0)} {atlas && <AtlasDots atlas={atlas} writingId={n.writingId} />}
                </span>
                {card.loose ? (
                  <MenuButton label={copy.addToBookOf(title)} className="btn btn-sm wk-touch" items={targets.map((c) => ({ label: c.title, onSelect: () => commit(intoColumn(tree, card, c.id), card.key) }))}>
                    <Plus size={14} /> {copy.addToBook}
                  </MenuButton>
                ) : (
                  <>
                    <button type="button" className="wk-btn wk-touch" disabled={i === 0} aria-label={copy.upOf(title)} onClick={() => commit(nextTo(tree, card.key, -1), card.key)}>
                      <ArrowUp size={14} />
                    </button>
                    <button type="button" className="wk-btn wk-touch" disabled={i === col.cards.length - 1} aria-label={copy.downOf(title)} onClick={() => commit(nextTo(tree, card.key, 1), card.key)}>
                      <ArrowDown size={14} />
                    </button>
                    <MenuButton label={copy.moveToOf(title)} className="wk-btn wk-touch" items={targets.map((c) => ({ label: c.title, onSelect: () => commit(intoColumn(tree, card, c.id), card.key) }))}>
                      <FolderInput size={15} aria-hidden="true" />
                    </MenuButton>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )

  return (
    <div ref={box} className="wk-board wk-scroll min-h-0 flex-1 overflow-auto overscroll-contain pb-4">
      {narrow ? (
        <>
          <label className="mb-3 block">
            <span className="kicker mb-1 block">{copy.chooseColumn}</span>
            <select className="field" value={active?.id || ''} onChange={(e) => setShown(e.target.value)}>
              {cols.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.cards.length})
                </option>
              ))}
            </select>
          </label>
          {active && column(active)}
        </>
      ) : (
        <div className="wk-cols">
          {cols.map((c) => column(c))}
        </div>
      )}
    </div>
  )
}
