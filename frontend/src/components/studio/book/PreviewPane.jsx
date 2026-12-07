import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from 'lucide-react'
import { editionVars, getEdition } from '../../../reading/editions'
import { TRIMS } from '../../../lib/print/design'
import { studioBook as copy } from '../../../lib/copy'
import { Spinner } from '../../ui/Bits'

export const SPREAD_MIN = 760 // two pages side by side from this width of the panel

/** Which chapter a page belongs to, and how many pages into it: the place survives a new layout. */
export function anchorOf(at, page) {
  let best = null
  for (const [id, i] of Object.entries(at || {})) if (i <= page && (!best || i >= best.i)) best = { id, i }
  return best ? { id: best.id, off: page - best.i } : { id: null, off: page }
}

export function pageOf(at, anchor, count) {
  if (!anchor) return 0
  const start = anchor.id != null ? at?.[anchor.id] : 0
  return Math.max(0, Math.min(count - 1, (start ?? 0) + anchor.off))
}

/**
 * The live preview: the very pages the PDF will have (same layout, same fonts), so every design choice shows.
 * `target` is a chapter id (`w<writingId>`) to jump to when the index picks one. `panel`, when given, takes
 * the page's place: the texts of the book are edited right there; `tabs` switches between them.
 */
export default function PreviewPane({ book, editionId, design, target, wide, onWide, canWiden, tabs, panel }) {
  const frame = useRef(null)
  const canvases = [useRef(null), useRef(null)]
  const [view, setView] = useState(null) // { pdf, at, page }
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [failed, setFailed] = useState('')
  const [busy, setBusy] = useState(false)
  const current = useRef(null)
  current.current = view
  const wanted = useRef(target)
  wanted.current = target
  const ed = getEdition(editionId)
  const trim = design ? TRIMS[design.trim] : null
  const spread = !!trim && box.w >= SPREAD_MIN && box.w / box.h > (trim.w / trim.h) * 1.5

  useEffect(() => {
    const el = frame.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [])

  // a new book or design: lay the pages out again and stay where we were
  useEffect(() => {
    if (!book) return
    let live = true
    const timer = setTimeout(async () => {
      setBusy(true)
      try {
        const [{ buildBookPdf }, { openPdf }] = await Promise.all([import('../../../lib/bookPdf'), import('../../../reading/adapters/pdfjs')])
        let at = {}
        const bytes = await buildBookPdf(book, { mode: 'screen', onLayout: (l) => (at = l.at) })
        const pdf = await openPdf({ data: bytes })
        if (!live) return void pdf.destroy?.()
        const old = current.current
        const page = old ? pageOf(at, anchorOf(old.at, old.page), pdf.numPages) : wanted.current ? pageOf(at, { id: wanted.current, off: 0 }, pdf.numPages) : 0
        setView({ pdf, at, page })
        setFailed('')
        setTimeout(() => old?.pdf.destroy?.(), 1000)
      } catch (err) {
        if (live) setFailed(err?.message || copy.previewFailed)
      } finally {
        if (live) setBusy(false)
      }
    }, 250)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [book])

  // only choosing another chapter in the index moves the preview
  const shown = useRef(target)
  useEffect(() => {
    if (shown.current === target) return
    shown.current = target
    if (target) setView((v) => (v && v.at[target] != null ? { ...v, page: v.at[target] } : v))
  }, [target])

  useEffect(() => {
    if (!view || !trim || !box.w || panel) return
    let live = true
    const tasks = []
    const count = spread ? 2 : 1
    ;(async () => {
      for (let i = 0; i < count; i++) {
        const canvas = canvases[i].current
        const n = view.page + i + 1
        if (!canvas) continue
        canvas.style.visibility = n <= view.pdf.numPages ? 'visible' : 'hidden'
        if (n > view.pdf.numPages) continue
        const page = await view.pdf.getPage(n)
        if (!live) return
        const base = page.getViewport({ scale: 1 })
        const scale = Math.max(0.1, Math.min((box.w - 16) / count / base.width, (box.h - 16) / base.height))
        const ratio = Math.min(2, window.devicePixelRatio || 1)
        const viewport = page.getViewport({ scale: scale * ratio })
        // drawn aside and copied at the end: the page on screen never blinks
        const buffer = document.createElement('canvas')
        buffer.width = viewport.width
        buffer.height = viewport.height
        const task = page.render({ canvas: buffer, canvasContext: buffer.getContext('2d'), viewport })
        tasks.push(task)
        await task.promise.catch(() => {})
        if (!live) return
        canvas.width = buffer.width
        canvas.height = buffer.height
        canvas.style.width = `${viewport.width / ratio}px`
        canvas.style.height = `${viewport.height / ratio}px`
        canvas.getContext('2d').drawImage(buffer, 0, 0)
      }
    })()
    return () => {
      live = false
      tasks.forEach((t) => t.cancel?.())
    }
  }, [view, box.w, box.h, spread, panel]) // eslint-disable-line react-hooks/exhaustive-deps

  const turn = (d) => setView((v) => v && { ...v, page: Math.max(0, Math.min(v.pdf.numPages - 1, v.page + d * (spread ? 2 : 1))) })

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="mr-auto flex min-w-0 items-center gap-2">
          {tabs}
          {!panel && view && (
            <p className="kicker truncate" role="status">
              {copy.previewPage(view.page + 1, view.pdf.numPages)}
              {trim ? ` · ${trim.label}` : ''}
            </p>
          )}
          {busy && !panel && <Spinner size={14} className="text-accent" />}
        </div>
        {!panel && (
          <>
            <button type="button" className="btn btn-ghost btn-icon btn-sm wk-touch" onClick={() => turn(-1)} aria-label={copy.prevPage}>
              <ChevronLeft size={16} />
            </button>
            <button type="button" className="btn btn-ghost btn-icon btn-sm wk-touch" onClick={() => turn(1)} aria-label={copy.nextPage}>
              <ChevronRight size={16} />
            </button>
          </>
        )}
        {canWiden && (
          <button type="button" className="btn btn-sm wk-touch" onClick={onWide} aria-pressed={wide}>
            {wide ? <Minimize2 size={14} /> : <Maximize2 size={14} />} {wide ? copy.narrow : copy.widen}
          </button>
        )}
      </div>
      <div ref={frame} className="min-h-[22rem] w-full flex-1 overflow-hidden" aria-label={copy.previewLabel} data-spread={spread ? 'true' : 'false'} onKeyDown={(e) => !panel && (e.key === 'ArrowRight' ? turn(1) : e.key === 'ArrowLeft' ? turn(-1) : null)} tabIndex={panel ? -1 : 0}>
        {panel ? (
          <div className="wk-paper wk-scroll" style={{ ...editionVars(ed), '--paper-bg': ed.paper.bg, '--paper-text': ed.paper.ink, '--paper-soft': ed.paper.soft }}>
            {panel}
          </div>
        ) : !book ? (
          <p className="grid h-full place-items-center p-10 text-center text-ink-2">{copy.emptyBook}</p>
        ) : failed ? (
          <p className="grid h-full place-items-center p-10 text-center text-ink-2">{failed}</p>
        ) : (
          <div className="flex h-full items-center justify-center">
            <canvas ref={canvases[0]} className="rounded-[4px] shadow-xl" />
            {spread && <canvas ref={canvases[1]} className="rounded-[4px] shadow-xl" />}
          </div>
        )}
      </div>
    </div>
  )
}
