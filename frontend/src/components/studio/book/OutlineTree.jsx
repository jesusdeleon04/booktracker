import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowDown, ArrowUp, ChevronRight, CornerDownRight, CornerUpLeft, FolderPlus, GripVertical, MoreHorizontal, PenLine, Plus, Trash2, Type } from 'lucide-react'
import MenuButton from './MenuButton'
import { usePointerDrag, zoneOf } from './usePointerDrag'
import {
  addPiece, addSection, ancestors, dropPlace, find, flatten, indent, levelName, moveStep, moveTo, outdent, place, remove, update, where,
} from '../../../lib/outline'
import { studioBook as copy } from '../../../lib/copy'
import { studioApi } from '../../../lib/studio'
import { useStudio } from '../../../store/useStudio'
import { AtlasDots } from '../../atlas/WorkshopAtlas'

const titleOf = (n) => n.title || (n.kind === 'section' ? copy.untitledPart : n.kind === 'matter' ? copy.matter[n.matterKind] || copy.levels.matter : copy.untitled)
/** A steady colour for a tag, from its letters. */
const hue = (t) => [...t.toLowerCase()].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7)
const STATUS_DOT = { draft: 'bg-ink-3', revised: 'bg-dusk', final: 'bg-sage' }

/**
 * The book's index as a list: one row per part, chapter or scene, indented by level. Three ways to move,
 * all ending in the same functions of lib/outline.js: the row's buttons, the keyboard on the handle
 * (Space to pick up, arrows, Space to drop, Escape to cancel) and dragging the handle with mouse or finger.
 */
export default function OutlineTree({ tree, change, collapsed, setCollapsed, selectedKey, onSelect, unplaced, announce, atlas }) {
  const [grab, setGrab] = useState(null) // keyboard: { key, draft, from }
  const [over, setOver] = useState(null) // pointer: { rowKey, zone, ok, key }
  const [renaming, setRenaming] = useState(null)
  const navigate = useNavigate()
  const upsertWriting = useStudio((s) => s.upsertWriting)
  const { categoryId: bookId } = useParams()
  const chapterUrl = (wid) => (bookId ? `/estudio/libro/${bookId}/escrito/${wid}` : `/estudio/escrito/${wid}`)
  const scroller = useRef(null)
  const refocus = useRef(null)
  const view = grab?.draft || tree
  const [tag, setTag] = useState('')
  const rows = flatten(view, collapsed)
  const tags = [...new Set(flatten(view).flatMap((r) => r.node.tags || []))].sort((a, b) => a.localeCompare(b, 'es'))
  const active = tags.includes(tag) ? tag : ''

  // after a move React moves the row: keep the focus on the same handle
  useLayoutEffect(() => {
    if (!refocus.current) return
    const el = scroller.current?.querySelector(`[data-handle="${refocus.current}"]`)
    ;(el?.matches('button') ? el : el?.querySelector('button'))?.focus()
    refocus.current = null
  })

  const open = (keys) => {
    if (!keys.some((k) => collapsed.has(k))) return
    setCollapsed((s) => {
      const n = new Set(s)
      keys.forEach((k) => n.delete(k))
      return n
    })
  }

  const say = (t, key, verb = 'moving') => {
    const w = where(t, key)
    const n = find(t, key)?.node
    if (w && n) announce(copy[verb](titleOf(n), w.position, w.count, w.parentTitle))
  }

  /** A button's move: applied at once, said aloud, focus kept. */
  const act = (fn, key, focusKey = `handle-${key}`) => {
    const before = tree
    const next = fn(tree)
    if (next === before) {
      announce(copy.cannot)
      return
    }
    change(() => next)
    open(ancestors(next, key))
    refocus.current = focusKey
    say(next, key, 'dropped')
  }

  // ── keyboard on the handle ──
  const onHandleKey = (e, key) => {
    const node = find(view, key)?.node
    if (!node) return
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (!grab) {
        setGrab({ key, draft: tree })
        announce(copy.grabbed(titleOf(node)))
      } else {
        const draft = grab.draft
        setGrab(null)
        if (draft !== tree) change(() => draft)
        refocus.current = `handle-${key}`
        say(draft, key, 'dropped')
      }
      return
    }
    if (e.key === 'Escape' && grab) {
      e.preventDefault()
      setGrab(null)
      refocus.current = `handle-${key}`
      announce(copy.cancelled(titleOf(node)))
      return
    }
    if (!grab || grab.key !== key) return
    const step = { ArrowUp: (t) => moveStep(t, key, -1), ArrowDown: (t) => moveStep(t, key, 1), ArrowRight: (t) => indent(t, key), ArrowLeft: (t) => outdent(t, key) }[e.key]
    if (!step) return
    e.preventDefault()
    const next = step(grab.draft)
    if (next === grab.draft) {
      announce(copy.cannot)
      return
    }
    setGrab({ ...grab, draft: next })
    open(ancestors(next, key))
    refocus.current = `handle-${key}`
    say(next, key)
  }

  // ── pointer ──
  const locate = (x, y, key) => {
    const el = document.elementFromPoint(x, y)?.closest?.('[data-row]')
    if (!el || !scroller.current?.contains(el)) return null
    const rowKey = el.dataset.row
    const holds = el.dataset.kind === 'section'
    const zone = zoneOf(el.getBoundingClientRect(), y, holds)
    const p = dropPlace(tree, key, rowKey, zone, collapsed)
    return { rowKey, zone, ...p }
  }
  const startDrag = usePointerDrag({
    scroller,
    locate,
    onOver: (t, key) => setOver(t ? { ...t, key } : null),
    onDrop: (t, key) => {
      setOver(null)
      if (!t?.ok) {
        if (t) announce(copy.cannot)
        return
      }
      act((tr) => moveTo(tr, key, t.parentKey, t.index), key)
    },
    onCancel: (key) => {
      setOver(null)
      const n = find(tree, key)?.node
      if (n) announce(copy.cancelled(titleOf(n)))
    },
  })

  // A part is a container: it also gets its first, empty writing, so it exists as a writing in every view and opens in the editor.
  const addPart = async () => {
    const parts = tree.filter((n) => n.kind === 'section').length
    const [next, key] = addSection(tree, copy.newPart(parts + 1))
    change(() => next)
    setRenaming(key)
    onSelect(key)
    if (!bookId) return
    try {
      const w = await studioApi.create({ title: copy.newChapter, content: '', bookId: Number(bookId), clientKey: `part-${bookId}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}` })
      upsertWriting(w)
      change((t) => place(t, { writingId: w.id, title: w.title, words: 0, status: w.status || 'draft', excerpt: '' }, find(t, key) ? key : null))
      announce(copy.partWithChapter(copy.newChapter))
    } catch (err) {
      announce(err?.message || copy.cannot)
    }
  }

  const fold = (key) =>
    setCollapsed((s) => {
      const n = new Set(s)
      n.has(key) ? n.delete(key) : n.add(key)
      return n
    })

  return (
    <div className="flex min-h-0 flex-col">
      {tags.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label={copy.filterBy}>
          {['', ...tags].map((t) => (
            <button key={t || '*'} type="button" className="wk-chip wk-touch" aria-pressed={active === t} onClick={() => setTag(t)}>
              {t || copy.filterAll}
            </button>
          ))}
        </div>
      )}
      <div ref={scroller} className="wk-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        {rows.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-sm text-ink-2">{copy.emptyOutline}</p>
        ) : (
          <ul className="wk-tree space-y-1" aria-label={copy.outline}>
            {rows.map((r) => {
              const n = r.node
              const name = copy.levels[levelName(n, r.depth)]
              const title = titleOf(n)
              const hidden = r.hidden
              const dropHere = over?.rowKey === n.key ? over : null
              const isGrab = grab?.key === n.key
              const kids = n.kind === 'section' ? n.children.length : 0
              const items = [
                { label: copy.up, icon: ArrowUp, onSelect: () => act((t) => moveStep(t, n.key, -1), n.key, `more-${n.key}`) },
                { label: copy.down, icon: ArrowDown, onSelect: () => act((t) => moveStep(t, n.key, 1), n.key, `more-${n.key}`) },
                { label: copy.indent, icon: CornerDownRight, onSelect: () => act((t) => indent(t, n.key), n.key, `more-${n.key}`) },
                { label: copy.outdent, icon: CornerUpLeft, disabled: r.depth === 1, onSelect: () => act((t) => outdent(t, n.key), n.key, `more-${n.key}`) },
                n.kind === 'section' && { label: copy.rename, icon: Type, onSelect: () => setRenaming(n.key) },
                n.kind === 'section' && r.depth === 1 && {
                  label: copy.addChapterIn, icon: FolderPlus, onSelect: () => {
                    const [next, key] = addSection(tree, copy.newChapter, n.key)
                    if (!key) return announce(copy.cannot)
                    change(() => next)
                    open([n.key])
                    setRenaming(key)
                  },
                },
                n.kind === 'writing' && { label: copy.openWriting, icon: PenLine, onSelect: () => navigate(chapterUrl(n.writingId)) },
                n.kind === 'writing' && n.id != null && bookId && { label: copy.newChapterHere, icon: Plus, onSelect: () => navigate(`/estudio/libro/${bookId}/escrito/nuevo?despues=${n.id}`) },
                {
                  label: n.guest ? copy.removeGuest : copy.remove, icon: Trash2, hint: n.kind === 'writing' && !n.guest ? copy.removeHint : undefined,
                  onSelect: () => {
                    change((t) => remove(t, n.key))
                    announce(`«${title}»: ${n.guest ? copy.removeGuest : copy.remove}.`)
                  },
                },
              ]
              return (
                <li
                  key={n.key}
                  data-row={n.key}
                  data-kind={n.kind}
                  className={`wk-row group ${selectedKey === n.key ? 'is-selected' : ''} ${hidden ? 'is-hidden' : ''} ${isGrab ? 'is-grabbed' : ''} ${dropHere ? `drop-${dropHere.zone} ${dropHere.ok ? '' : 'drop-bad'}` : ''} ${over?.key === n.key ? 'is-dragged' : ''} ${active && !(n.tags || []).includes(active) ? 'is-filtered' : ''}`}
                  style={{ '--depth': r.depth - 1 }}
                >
                  <div className="wk-line">
                  <button
                    type="button"
                    data-handle={`handle-${n.key}`}
                    className="wk-handle wk-touch"
                    aria-label={copy.moveHandle(title)}
                    aria-pressed={isGrab}
                    onKeyDown={(e) => onHandleKey(e, n.key)}
                    onPointerDown={(e) => startDrag(e, n.key)}
                  >
                    <GripVertical size={16} aria-hidden="true" />
                  </button>
                  {n.kind === 'section' ? (
                    <button type="button" className="wk-fold wk-touch" aria-expanded={!collapsed.has(n.key)} aria-label={collapsed.has(n.key) ? copy.unfold(title) : copy.fold(title)} onClick={() => fold(n.key)}>
                      <ChevronRight size={15} aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${collapsed.has(n.key) ? '' : 'rotate-90'}`} />
                    </button>
                  ) : (
                    <span className={`wk-dot ${STATUS_DOT[n.status] || STATUS_DOT.draft}`} title={copy.status[n.status] || copy.status.draft} aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="wk-level">
                      {name}
                      {n.guest ? <span className="wk-guest" title={copy.guestFrom(n.home)}> · {copy.guest}</span> : ''}
                      {kids ? ` · ${kids}` : ''}
                      {n.kind === 'writing' && <span className="wk-words"> · {copy.words(n.words || 0)}</span>}
                    </span>
                    {n.kind === 'writing' && atlas && <AtlasDots atlas={atlas} writingId={n.writingId} />}
                    {renaming === n.key ? (
                      <input
                        className="field wk-rename"
                        autoFocus
                        defaultValue={n.title}
                        maxLength={300}
                        aria-label={copy.renameLabel(title)}
                        onFocus={(e) => e.target.select()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur()
                          if (e.key === 'Escape') {
                            e.currentTarget.value = n.title
                            setRenaming(null)
                          }
                        }}
                        onBlur={(e) => {
                          const v = e.target.value.trim()
                          if (renaming === n.key && v !== n.title) change((t) => update(t, n.key, { title: v }))
                          setRenaming(null)
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className={`wk-title ${n.kind === 'section' ? 'font-display text-lg' : ''}`}
                        aria-current={selectedKey === n.key ? 'true' : undefined}
                        onClick={() => onSelect(n.key)}
                        onDoubleClick={() => n.kind === 'section' && setRenaming(n.key)}
                      >
                        {title}
                      </button>
                    )}
                    {(n.tags || []).length > 0 && (
                      <span className="wk-tags">
                        {n.tags.slice(0, 3).map((t) => (
                          <span key={t} className="wk-tag" style={{ '--h': hue(t) }}>
                            {t}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                  <label className="wk-touch wk-check" title={copy.include}>
                    <input type="checkbox" checked={n.included !== false} onChange={(e) => change((t) => update(t, n.key, { included: e.target.checked }))} aria-label={copy.includeOf(title)} />
                  </label>
                  <span data-handle={`more-${n.key}`} className="contents">
                    <MenuButton label={copy.moreFor(title)} items={items} className="wk-btn wk-touch">
                      <MoreHorizontal size={16} aria-hidden="true" />
                    </MenuButton>
                  </span>
                  </div>
                  {selectedKey === n.key && !grab && (
                    <div className="wk-tools" role="group" aria-label={copy.moreFor(title)}>
                      <button type="button" className="wk-tool wk-touch" onClick={() => act((t) => moveStep(t, n.key, -1), n.key, `up-${n.key}`)} data-handle={`up-${n.key}`} aria-label={copy.upOf(title)}>
                        <ArrowUp size={14} aria-hidden="true" /> {copy.up}
                      </button>
                      <button type="button" className="wk-tool wk-touch" onClick={() => act((t) => moveStep(t, n.key, 1), n.key, `down-${n.key}`)} data-handle={`down-${n.key}`} aria-label={copy.downOf(title)}>
                        <ArrowDown size={14} aria-hidden="true" /> {copy.down}
                      </button>
                      <button type="button" className="wk-tool wk-touch" onClick={() => act((t) => outdent(t, n.key), n.key, `out-${n.key}`)} data-handle={`out-${n.key}`} aria-label={copy.outdentOf(title)} disabled={r.depth === 1}>
                        <CornerUpLeft size={14} aria-hidden="true" /> {copy.outdentShort}
                      </button>
                      <button type="button" className="wk-tool wk-touch" onClick={() => act((t) => indent(t, n.key), n.key, `in-${n.key}`)} data-handle={`in-${n.key}`} aria-label={copy.indentOf(title)}>
                        <CornerDownRight size={14} aria-hidden="true" /> {copy.indentShort}
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn btn-sm wk-touch" onClick={addPart}>
            <Plus size={14} /> {copy.addPart}
          </button>
          <MenuButton
            label={copy.addPiece}
            align="left"
            className="btn btn-sm wk-touch"
            items={Object.entries(copy.matter).map(([kind, label]) => ({
              label,
              onSelect: () => {
                const [next, key] = addPiece(tree, kind)
                change(() => next)
                onSelect(key)
                announce(`«${label}»: ${copy.addPiece}.`)
              },
            }))}
          >
            <Plus size={14} aria-hidden="true" /> {copy.addPiece}
          </MenuButton>
        </div>

        {unplaced.length > 0 && (
          <section className="wk-tray mt-5" aria-labelledby="wk-unplaced">
            <h3 id="wk-unplaced" className="kicker">{copy.unplacedTitle} · {unplaced.length}</h3>
            <p className="mb-2 mt-1 text-xs text-ink-3">{copy.unplacedHint}</p>
            <ul className="space-y-1">
              {unplaced.map((w) => (
                <li key={w.writingId} className="flex items-center gap-2 rounded-xl border border-dashed border-line-strong px-3 py-1.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{w.title || copy.untitled}</span>
                    <span className="wk-meta">{copy.words(w.words || 0)}</span>
                  </span>
                  <Link to={chapterUrl(w.writingId)} className="wk-btn wk-touch" aria-label={`${copy.openWriting}: ${w.title || copy.untitled}`}>
                    <PenLine size={14} />
                  </Link>
                  <button type="button" className="btn btn-sm wk-touch" onClick={() => (change((t) => place(t, w)), announce(`«${w.title || copy.untitled}» ${copy.addToBook.toLowerCase()}.`))} aria-label={copy.addToBookOf(w.title || copy.untitled)}>
                    <Plus size={14} /> <span className="max-xs:hidden">{copy.addToBook}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}
