import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from 'lucide-react'
import StudioBookAdapter from '../../../reading/adapters/StudioBookAdapter'
import { editionVars, getEdition } from '../../../reading/editions'
import { LEADINGS, TRIMS } from '../../../lib/print/design'
import '../../../reading/room.css'
import { studioBook as copy } from '../../../lib/copy'

const STACKS = {
  eb: '"EB Garamond Variable", Georgia, serif',
  cormorant: '"Cormorant Garamond", "EB Garamond Variable", Georgia, serif',
  sans: '"Instrument Sans Variable", ui-sans-serif, system-ui, sans-serif',
  courier: '"Courier Prime", "Courier New", ui-monospace, monospace',
}

/** The edition as this book is designed: its fonts, justification, leading and capitals. */
export function designedEdition(editionId, design) {
  const ed = getEdition(editionId)
  if (!design) return ed
  return {
    ...ed,
    type: { ...ed.type, body: STACKS[design.bodyFont], display: STACKS[design.titleFont], justify: design.justify, hyphens: design.justify, leading: LEADINGS[design.leading].value + 0.15 },
    dropcap: design.dropcap ? (ed.dropcap === 'none' ? 'plain' : ed.dropcap) : 'none',
    numbering: design.numbering,
  }
}

export const SPREAD_MIN = 760 // two pages side by side from this width of the panel

const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * The live preview: the same adapter the reading room uses. One page, or two when the panel is wide
 * enough (≥ 760 px). `target` is a chapter id (`w<writingId>`) to jump to when the index picks one.
 */
export default function PreviewPane({ book, editionId, design, target, wide, onWide, canWiden }) {
  const host = useRef(null)
  const frame = useRef(null)
  const adapter = useRef(null)
  const [spread, setSpread] = useState(false)
  const designKey = design ? `${design.bodyFont}${design.titleFont}${design.justify}${design.leading}${design.dropcap}${design.numbering}` : ''
  const ed = useMemo(() => designedEdition(editionId, design), [editionId, designKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const trim = design ? TRIMS[design.trim] : null
  const latest = useRef({ spread, ed, target })
  latest.current = { spread, ed, target }

  /** To the chosen chapter, once the pages have settled (the adapter lays them out on the next frames). */
  const jump = useRef(null)
  jump.current = () => {
    const t = latest.current.target
    if (!t) return
    clearTimeout(jump.timer)
    jump.timer = setTimeout(() => adapter.current?.goTo({ chapterId: latest.current.target }), 140)
  }

  // the panel's width decides one page or two
  useEffect(() => {
    const el = frame.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      setSpread(el.clientWidth >= SPREAD_MIN)
      jump.current() // a new width repaginates: stay on the chosen chapter
    })
    ro.observe(el)
    setSpread(el.clientWidth >= SPREAD_MIN)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!book) return
    let live = true
    const a = new StudioBookAdapter()
    adapter.current = a
    ;(async () => {
      await a.open({ book })
      if (!live || !host.current) return
      const { spread: sp, ed: e, target: t } = latest.current
      await a.render(host.current, {
        edition: e,
        settings: { flow: 'paginated', noAnimation: reducedMotion() },
        layout: { spread: sp },
        locator: t ? { chapterId: t } : undefined,
      })
      jump.current()
    })()
    return () => {
      live = false
      a.destroy()
      adapter.current = null
    }
  }, [book])

  useEffect(() => {
    adapter.current?.applySettings({ flow: 'paginated', noAnimation: reducedMotion() }, ed, undefined, { spread })
    jump.current()
  }, [ed, spread])

  useEffect(() => {
    jump.current()
  }, [target])

  useEffect(() => () => clearTimeout(jump.timer), [])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-2 flex items-center gap-2">
        <p className="kicker mr-auto truncate">
          {copy.previewLabel}
          {trim ? ` · ${trim.label}` : ''}
        </p>
        <button type="button" className="btn btn-ghost btn-icon btn-sm wk-touch" onClick={() => adapter.current?.prev()} aria-label={copy.prevPage}>
          <ChevronLeft size={16} />
        </button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm wk-touch" onClick={() => adapter.current?.next()} aria-label={copy.nextPage}>
          <ChevronRight size={16} />
        </button>
        {canWiden && (
          <button type="button" className="btn btn-sm wk-touch" onClick={onWide} aria-pressed={wide}>
            {wide ? <Minimize2 size={14} /> : <Maximize2 size={14} />} {wide ? copy.narrow : copy.widen}
          </button>
        )}
      </div>
      <div
        ref={frame}
        className="mx-auto min-h-0 w-full flex-1 overflow-hidden rounded-[14px] border border-line"
        // the page keeps the proportion of the trim size (two of them when there is room for a spread)
        style={{ ...editionVars(ed), background: ed.paper.bg, color: ed.paper.ink, maxWidth: trim ? `calc(max(22rem, 100dvh - 15rem) * ${((trim.w / trim.h) * (spread ? 2 : 1)).toFixed(4)})` : undefined }}
        data-spread={spread ? 'true' : 'false'}
      >
        {book ? (
          <div ref={host} className="h-full min-h-[22rem]" aria-label={copy.previewLabel} />
        ) : (
          <p className="grid h-full min-h-[22rem] place-items-center p-10 text-center">{copy.emptyBook}</p>
        )}
      </div>
    </div>
  )
}
