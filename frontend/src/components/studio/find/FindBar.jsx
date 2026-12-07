import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { findAll, nextIndex, replaceAll, replaceOne } from '../../../lib/findReplace'
import { find as copy } from '../../../lib/copy'
import BookResults from './BookResults'
import './find.css'

function Flag({ label, short, on, onChange }) {
  return (
    <button type="button" className={`fr-flag ${on ? 'is-on' : ''}`} aria-pressed={on} aria-label={label} title={label} onClick={() => onChange(!on)}>
      {short}
    </button>
  )
}

/**
 * Search and replace on the sheet. In a book it can also search every chapter (BookResults).
 *   text, textRef   the writing and its textarea
 *   measure(el,pos) pixels from the textarea's top to a character (the editor's caret meter)
 *   onEdit(text, caret)       one replacement (a normal edit)
 *   onReplaceAll(text, count) every replacement at once (the editor keeps a version first)
 */
export default function FindBar({ open, withReplace, onClose, text, textRef, measure, onEdit, onReplaceAll, bookId, writingId, flush, onMarks }) {
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [showReplace, setShowReplace] = useState(!!withReplace)
  const [opts, setOpts] = useState({ matchCase: false, accents: false, wholeWord: false })
  const [scope, setScope] = useState('chapter')
  const [current, setCurrent] = useState(0)
  const queryRef = useRef(null)

  useEffect(() => {
    if (!open) return
    if (withReplace) setShowReplace(true)
    const sel = textRef.current && textRef.current.selectionStart !== textRef.current.selectionEnd ? textRef.current.value.slice(textRef.current.selectionStart, textRef.current.selectionEnd) : ''
    if (sel && !sel.includes('\n') && sel.length < 120) setQuery(sel)
    requestAnimationFrame(() => {
      queryRef.current?.focus()
      queryRef.current?.select()
    })
  }, [open, withReplace, textRef])

  const matches = useMemo(() => (open && scope === 'chapter' ? findAll(text, query, opts) : []), [open, scope, text, query, opts])

  // a new search starts at the caret; an edit keeps the position in the list
  const lastQuery = useRef('')
  useEffect(() => {
    const key = JSON.stringify([query, opts])
    if (key === lastQuery.current) {
      setCurrent((c) => Math.min(c, Math.max(0, matches.length - 1)))
      return
    }
    lastQuery.current = key
    setCurrent(Math.max(0, nextIndex(matches, textRef.current?.selectionStart ?? 0)))
  }, [matches, query, opts, textRef])

  const here = matches[current]

  // bring the current match into view, at a third of the screen
  useLayoutEffect(() => {
    const el = textRef.current
    if (!open || !here || !el || !measure) return
    const top = measure(el, here.start)
    const y = el.getBoundingClientRect().top + top
    if (y < 220 || y > window.innerHeight - 120) window.scrollTo({ top: Math.max(0, window.scrollY + y - window.innerHeight / 3) })
  }, [open, here, measure, textRef])

  // the formatted sheet draws the matches itself
  useEffect(() => {
    if (!onMarks) return
    onMarks(open && scope === 'chapter' ? matches.map((m, i) => ({ start: m.start, end: m.end, className: i === current ? 'fr-hit is-current' : 'fr-hit' })) : [])
    return () => onMarks([])
  }, [onMarks, open, scope, matches, current])

  if (!open) return null

  const step = (d) => matches.length && setCurrent((c) => (c + d + matches.length) % matches.length)
  const replaceHere = () => {
    if (!here) return
    const out = replaceOne(text, here, replacement, opts)
    onEdit(out.text, out.caret)
  }
  const replaceEvery = () => {
    const out = replaceAll(text, query, replacement, opts)
    if (out.count) onReplaceAll(out.text, out.count)
  }
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'Enter' && scope === 'chapter') {
      e.preventDefault()
      if (e.currentTarget.name === 'replace' && !e.shiftKey) replaceHere()
      else step(e.shiftKey ? -1 : 1)
    }
  }

  // the bar lives on <body>: the sheet moves (and is transformed), the bar stays under the top bar
  return (
    <>
      {createPortal(
      <div className="studio-chrome fr-bar" role="search" aria-label={copy.open}>
        <div className="fr-row">
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setShowReplace(!showReplace)} aria-expanded={showReplace} aria-label={copy.replaceWith} title={copy.replaceWith}>
            <ChevronDown size={15} className={`transition-transform ${showReplace ? '' : '-rotate-90'}`} />
          </button>
          <input ref={queryRef} name="query" className="field fr-input" value={query} placeholder={copy.placeholderQuery} aria-label={copy.query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey} />
          <Flag label={copy.matchCase} short="Aa" on={opts.matchCase} onChange={(v) => setOpts({ ...opts, matchCase: v })} />
          <Flag label={copy.accents} short="á" on={opts.accents} onChange={(v) => setOpts({ ...opts, accents: v })} />
          <Flag label={copy.wholeWord} short="«ab»" on={opts.wholeWord} onChange={(v) => setOpts({ ...opts, wholeWord: v })} />
          {scope === 'chapter' && (
            <>
              <span className="fr-count" role="status" aria-live="polite">
                {query ? copy.count(matches.length ? current + 1 : 0, matches.length) : ''}
              </span>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => step(-1)} disabled={!matches.length} aria-label={copy.prev} title={`${copy.prev} (Mayús+Intro)`}>
                <ChevronUp size={15} />
              </button>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => step(1)} disabled={!matches.length} aria-label={copy.next} title={`${copy.next} (Intro)`}>
                <ChevronDown size={15} />
              </button>
            </>
          )}
          <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label={copy.close} title={`${copy.close} (Esc)`}>
            <X size={15} />
          </button>
        </div>
        {showReplace && (
          <div className="fr-row">
            <span className="w-8 shrink-0" />
            <input name="replace" className="field fr-input" value={replacement} placeholder={copy.placeholderReplace} aria-label={copy.replaceWith} onChange={(e) => setReplacement(e.target.value)} onKeyDown={onKey} />
            {scope === 'chapter' && (
              <>
                <button type="button" className="btn btn-sm" onClick={replaceHere} disabled={!here}>
                  {copy.replace}
                </button>
                <button type="button" className="btn btn-sm" onClick={replaceEvery} disabled={!matches.length}>
                  {copy.replaceAll}
                </button>
              </>
            )}
          </div>
        )}
        {bookId && (
          <div className="fr-row fr-scope" role="radiogroup" aria-label={copy.open}>
            <span className="w-8 shrink-0" />
            {[
              ['chapter', copy.scopeChapter],
              ['book', copy.scopeBook],
            ].map(([k, l]) => (
              <label key={k} className={`fr-chip ${scope === k ? 'is-on' : ''}`}>
                <input type="radio" name="fr-scope" className="sr-only" checked={scope === k} onChange={() => setScope(k)} />
                {l}
              </label>
            ))}
          </div>
        )}
        {bookId && scope === 'book' && (
          <BookResults bookId={bookId} writingId={writingId} text={text} query={query} replacement={showReplace ? replacement : null} opts={opts} flush={flush} onReplaceAll={onReplaceAll} />
        )}
      </div>,
      document.querySelector('.studio-root') || document.body,
      )}
      {!onMarks && scope === 'chapter' && matches.length > 0 && <FindMarks textRef={textRef} text={text} matches={matches} current={current} />}
    </>
  )
}

/** The matches painted under the sheet's text (the same mirror the review uses). */
export function FindMarks({ textRef, text, matches, current }) {
  const [box, setBox] = useState(null)
  useLayoutEffect(() => {
    const el = textRef.current
    if (!el) return
    const measure = () => {
      const cs = getComputedStyle(el)
      const style = {}
      for (const p of ['boxSizing', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textTransform', 'wordSpacing', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'textAlign', 'textIndent']) style[p] = cs[p]
      setBox({ ...style, left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [textRef, text])
  if (!box) return null
  const parts = []
  let at = 0
  matches.forEach((m, i) => {
    parts.push(text.slice(at, m.start))
    parts.push(
      <mark key={m.start} className={i === current ? 'fr-hit is-current' : 'fr-hit'}>
        {text.slice(m.start, m.end)}
      </mark>,
    )
    at = m.end
  })
  parts.push(text.slice(at))
  return (
    <div className="fr-layer" aria-hidden="true" style={box}>
      {parts}
      {'\n'}
    </div>
  )
}
