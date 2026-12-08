import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BookPlus, EyeOff, X } from 'lucide-react'
import { Spinner } from '../../ui/Bits'
import { applyFix, review, shiftFindings } from '../../../lib/proofread'
import { spellSuggest } from '../../../lib/proofread/spell'
import PoetryHelp from './PoetryHelp'
import VersePanel from './VersePanel'
import { addPersonalWord, ignoredIn, personalWords } from '../../../lib/proofread/personal'
import { proof as copy } from '../../../lib/copy'
import './proof.css'

const AGAIN_AFTER = 700 // ms after the last keystroke, the review runs again (rules ~45 ms for 8.500 words)

/**
 * The review of a writing, all in this device. Two groups: errors (spelling, punctuation, signs) and
 * style suggestions. Every finding says how it was found. Nothing changes until the person picks an
 * option; `onApply(text, caret)` is an ordinary edit of the editor (autosave, version, local copy).
 */
export default function ProofPanel({ open, onClose, text, writingId, onApply, onFocusRange, onFindings, poetry, caret, selectionEnd, onFocusLine }) {
  const [phase, setPhase] = useState('idle') // idle | rules | dictionary | ready | failed
  const [found, setFound] = useState({ errors: [], style: [] })
  const [tab, setTab] = useState('errors')
  const [note, setNote] = useState('')
  const reviewed = useRef(null)
  const run = useRef(0)
  const textNow = useRef(text)
  textNow.current = text

  const publish = useCallback((next, at) => {
    reviewed.current = at
    setFound(next)
    onFindings?.(next, at)
  }, [onFindings])

  const doReview = useCallback(async () => {
    const id = ++run.current
    const t = textNow.current
    const options = { personal: personalWords(), ignored: ignoredIn.read(writingId) }
    // rules first (instant), the dictionary when it is ready
    publish(await review(t, { ...options, withDictionary: false }), t)
    setPhase((p) => (p === 'ready' ? p : 'dictionary'))
    try {
      const full = await review(t, options)
      if (id !== run.current) return
      publish(full, t)
      setPhase('ready')
    } catch {
      if (id === run.current) setPhase('failed')
    }
  }, [publish, writingId])

  useEffect(() => {
    if (!open) {
      onFindings?.(null)
      setPhase('idle')
      return
    }
    setPhase('rules')
    doReview()
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  // the person keeps writing: review again a moment after they stop
  useEffect(() => {
    if (!open || text === reviewed.current) return
    const t = setTimeout(doReview, AGAIN_AFTER)
    return () => clearTimeout(t)
  }, [open, text, doReview])

  // a poem opens on its own help: measure, rhyme and form first
  useEffect(() => {
    if (open && poetry) setTab('verse')
    if (!poetry) setTab((t) => (t === 'verse' ? 'errors' : t))
  }, [open, poetry])

  const list = tab === 'errors' ? found.errors : found.style
  const current = text === reviewed.current

  const accept = (f, suggestion) => {
    const next = applyFix(text, f, suggestion)
    if (next == null) {
      setNote(copy.changedHere)
      return
    }
    const inserted = suggestion ?? f.insert ?? ''
    const delta = next.length - text.length
    const at = f.insert != null && suggestion == null ? f.insertAt ?? f.start : f.start
    const removedEnd = f.insert != null && suggestion == null ? at : f.end
    const shift = (l) => shiftFindings(l.filter((x) => x.id !== f.id), at, delta, removedEnd)
    const rest = { errors: shift(found.errors), style: shift(found.style) }
    setNote(copy.applied(f.text, inserted))
    onApply(next, at + inserted.length)
    publish(rest, next)
  }

  const ignore = (f) => {
    ignoredIn.add(writingId, f)
    const drop = (l) => l.filter((x) => !(x.category === f.category && x.text === f.text))
    publish({ errors: drop(found.errors), style: drop(found.style) }, reviewed.current)
    setNote(copy.ignored(f.text))
  }

  const remember = async (f) => {
    await addPersonalWord(f.text)
    const drop = (l) => l.filter((x) => !(x.method === 'diccionario' && x.text.toLowerCase() === f.text.toLowerCase()))
    publish({ errors: drop(found.errors), style: found.style }, reviewed.current)
    setNote(copy.remembered(f.text))
  }

  const more = async (f) => {
    const suggestions = await spellSuggest(f.text).catch(() => [])
    const fill = (l) => l.map((x) => (x.id === f.id ? { ...x, suggestions, more: false } : x))
    publish({ errors: fill(found.errors), style: found.style }, reviewed.current)
  }

  // Escape closes, and the focus goes back to the page
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  const busy = phase === 'rules' || phase === 'dictionary'

  return (
    <aside className="studio-chrome proof-panel" aria-label={copy.title}>
      <div className="flex items-center gap-2">
        <h2 className="mr-auto font-display text-2xl">{copy.title}</h2>
        <button type="button" className="btn btn-ghost btn-icon btn-sm proof-touch" onClick={onClose} aria-label={copy.close}>
          <X size={16} />
        </button>
      </div>
      <p className="mt-1 text-xs text-ink-2">{copy.local}</p>

      <div role="tablist" aria-label={copy.title} className={`proof-tabs mt-3 ${poetry ? 'has-three' : ''}`}>
        {(poetry ? ['verse', 'errors', 'style'] : ['errors', 'style']).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className="proof-touch" onClick={() => setTab(k)}>
            {k === 'verse' ? copy.tabs.verse : `${copy.tabs[k]} · ${(k === 'errors' ? found.errors : found.style).length}`}
          </button>
        ))}
      </div>

      <p className="mt-2 min-h-5 text-xs text-ink-2" role="status" aria-live="polite">
        {phase === 'dictionary' ? (
          <span className="inline-flex items-center gap-1.5">
            <Spinner size={12} /> {copy.loadingDictionary}
          </span>
        ) : phase === 'failed' ? (
          copy.dictionaryFailed
        ) : !current ? (
          copy.updating
        ) : (
          note
        )}
      </p>

      <div className="proof-list" role="tabpanel">
        {poetry && tab === 'verse' && <VersePanel text={text} onFocusLine={onFocusLine} />}
        {poetry && tab === 'verse' && <PoetryHelp text={text} caret={caret} end={selectionEnd} onReplace={onApply} />}
        {tab !== 'verse' && list.length === 0 && !busy && <p className="py-6 text-center text-sm text-ink-2">{tab === 'errors' ? copy.noErrors : copy.noStyle}</p>}
        {tab !== 'verse' && list.map((f) => (
          <article key={f.id} className={`proof-item ${f.kind === 'style' ? 'is-style' : ''}`}>
            <div className="flex items-start justify-between gap-2">
              <button type="button" className="proof-what" onClick={() => onFocusRange?.(f.start, f.end)} aria-label={copy.show(f.text)}>
                «{f.text.length > 60 ? `${f.text.slice(0, 57)}…` : f.text}»
              </button>
              <span className="proof-method">{copy.method(f.method, f.category)}</span>
            </div>
            <p className="mt-1 text-sm text-ink-2">{f.message}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {f.suggestions.map((s) => (
                <button key={s} type="button" className="btn btn-sm proof-touch" onClick={() => accept(f, s)} aria-label={copy.replaceWith(f.text, s)}>
                  {s.trim() === '' ? copy.space : s}
                </button>
              ))}
              {f.insert != null && (
                <button type="button" className="btn btn-sm proof-touch" onClick={() => accept(f)}>
                  {copy.insert(f.insert)}
                </button>
              )}
              {f.more && (
                <button type="button" className="btn btn-ghost btn-sm proof-touch" onClick={() => more(f)}>
                  {copy.suggest}
                </button>
              )}
              <button type="button" className="btn btn-ghost btn-sm proof-touch" onClick={() => ignore(f)}>
                <EyeOff size={13} aria-hidden="true" /> {f.kind === 'style' ? copy.dontSuggest : copy.ignore}
              </button>
              {f.method === 'diccionario' && (
                <button type="button" className="btn btn-ghost btn-sm proof-touch" onClick={() => remember(f)}>
                  <BookPlus size={13} aria-hidden="true" /> {copy.addWord}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      <p className="mt-3 text-xs text-ink-2">{copy.footer}</p>
    </aside>
  )
}

/**
 * Underlines on the sheet without touching the text: a layer with the same letters, transparent, over
 * the textarea (the way the editor already measures its caret). Errors wavy, style dotted.
 */
export function ProofMarks({ textRef, text, findings }) {
  const [box, setBox] = useState(null)
  const layer = useRef(null)
  useLayoutEffect(() => {
    const el = textRef.current
    if (!el || !findings) return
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
  }, [textRef, findings, text])
  if (!findings || !box) return null
  const marks = [...findings.errors, ...findings.style].sort((a, b) => a.start - b.start)
  const parts = []
  let at = 0
  for (const f of marks) {
    if (f.start < at || f.end > text.length) continue
    parts.push(text.slice(at, f.start))
    parts.push(
      <mark key={f.id} className={f.kind === 'style' ? 'proof-mark-style' : 'proof-mark-error'}>
        {text.slice(f.start, f.end)}
      </mark>,
    )
    at = f.end
  }
  parts.push(text.slice(at))
  return (
    <div ref={layer} className="proof-layer" aria-hidden="true" style={box}>
      {parts}
      {'\n'}
    </div>
  )
}
