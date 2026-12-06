import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { ArrowLeft, Bookmark, Highlighter, List, Maximize2, Minimize2, Search, SlidersHorizontal } from 'lucide-react'
import { assertAdapter } from './adapters/contract'
import { editionVars, getEdition } from './editions'
import { useReadingSettings, pickSettings } from './settings/useReadingSettings'
import Room from './scene/Room'
import Book from './scene/Book'
import { COLORS, HighlightsPanel, NoteBox, SearchPanel, SettingsPanel, TocPanel } from './RoomPanels'
import { room as copy } from '../lib/copy'
import './room.css'

const TYPING = /^(INPUT|TEXTAREA|SELECT)$/

/**
 * The single reader. It owns the scene, the toolbar, the panels, progress, bookmarks,
 * highlights, search, focus mode, shortcuts, gestures and accessibility. It knows nothing
 * about file formats (that is the adapter) and nothing about permissions (the caller's
 * `loadSource` only ever returns what the signed-in reader may read).
 *
 * Props
 *   adapter          object fulfilling adapters/contract.js
 *   loadSource       (signal, onProgress) => Promise<source>  given to adapter.open()
 *   title, author    shown in the bar until the book's own metadata arrives
 *   edition          the author's edition (studio books); the reader may still switch
 *   theme            'night' | 'paper'
 *   initialLocator   where to reopen
 *   highlights       [{id, locator, quote, note, color, chapter, page, createdAt}]
 *   onHighlight*     create / update / delete (omit to disable highlighting)
 *   bookmarks, onBookmarks   [{id, locator, label, fraction}] kept by the caller
 *   onPosition(pos)  every relocation (the caller debounces and saves)
 *   offerFinished    show «Marcar como leído»; onFinish() accepts
 *   onClose          back to the sheet
 */
export default function ReadingRoom({
  adapter,
  loadSource,
  title,
  author,
  edition: authorEdition,
  theme = 'night',
  initialLocator,
  highlights = [],
  onHighlightCreate,
  onHighlightUpdate,
  onHighlightDelete,
  bookmarks = [],
  onBookmarks,
  onPosition,
  offerFinished,
  onFinish,
  onClose,
}) {
  const reduce = useReducedMotion()
  const store = useReadingSettings()
  const settings = useMemo(() => ({ ...pickSettings(store), noAnimation: !!reduce }), [store, reduce])
  const [override, setOverride] = useState(null)
  const editionId = override ?? authorEdition ?? store.edition
  const edition = getEdition(editionId)
  const mode = theme === 'paper' && !edition.paper.night ? 'paper' : 'night'

  const pagesRef = useRef(null)
  const roomRef = useRef(null)
  const [phase, setPhase] = useState('loading') // loading | ready | error
  const [loadPct, setLoadPct] = useState(0)
  const [meta, setMeta] = useState({ title, author })
  const [toc, setToc] = useState([])
  const [pos, setPos] = useState(null)
  const [panel, setPanel] = useState(null) // toc | search | settings | highlights
  const [focus, setFocus] = useState(false)
  const [awake, setAwake] = useState(false)
  const [spread, setSpread] = useState(false)
  const [selection, setSelection] = useState(null)
  const [editing, setEditing] = useState(null) // {id, rect}
  const [dismissedFinish, setDismissedFinish] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [announce, setAnnounce] = useState('')

  const latest = useRef({})
  latest.current = { settings, edition, mode, spread, highlights, onPosition, panel, focus, bookmarks, pos }
  const caps = useMemo(() => {
    try {
      return assertAdapter(adapter).capabilities
    } catch (err) {
      console.error(err)
      return {}
    }
  }, [adapter])
  const kind = caps.reflow ? 'text' : 'fixed'

  // ── open the book ─────────────────────────────────────────────────────────
  useEffect(() => {
    const ctl = new AbortController()
    let off = []
    setPhase('loading')
    setError('')
    ;(async () => {
      try {
        assertAdapter(adapter)
        const source = await loadSource(ctl.signal, setLoadPct)
        const opened = await adapter.open(source, { signal: ctl.signal })
        if (ctl.signal.aborted) return
        setMeta({ title: opened.meta?.title || title, author: opened.meta?.author || author })
        setToc(opened.toc || [])
        off = [
          adapter.on('relocate', (p) => {
            setPos(p)
            latest.current.onPosition?.(p)
          }),
          adapter.on('select', (s) => {
            setEditing(null)
            setSelection(s)
          }),
          adapter.on('highlight', ({ id, rect }) => rect && setEditing({ id, rect })),
          adapter.on('input', (i) => handleInput(i)),
          adapter.on('error', (e) => console.error(e)),
        ]
        setPhase('ready')
      } catch (err) {
        if (ctl.signal.aborted || err?.name === 'AbortError') return
        console.error(err)
        setError(err?.message || copy.failed)
        setPhase('error')
      }
    })()
    return () => {
      ctl.abort()
      off.forEach((f) => f())
      adapter.destroy()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adapter, attempt])

  // mount once the pages element exists and the book is open
  const mounted = useRef(false)
  useEffect(() => {
    if (phase !== 'ready' || mounted.current || !pagesRef.current) return
    mounted.current = true
    adapter
      .render(pagesRef.current, { settings: latest.current.settings, edition: latest.current.edition, theme: latest.current.mode, layout: { spread: latest.current.spread }, locator: initialLocator })
      .then(() => adapter.setHighlights(latest.current.highlights))
      .catch((err) => {
        console.error(err)
        setError(err?.message || copy.failed)
        setPhase('error')
      })
    return () => {
      mounted.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, adapter])

  useEffect(() => {
    if (phase === 'ready' && mounted.current) adapter.applySettings(settings, edition, mode, { spread })
  }, [adapter, phase, settings, edition, mode, spread])
  useEffect(() => {
    if (phase === 'ready') adapter.setHighlights(highlights)
  }, [adapter, phase, highlights])

  // two pages when the stage is wide
  useEffect(() => {
    const el = roomRef.current
    if (!el) return
    const measure = () => setSpread(caps.spread && settings.spread !== 'single' && settings.flow !== 'scrolled' && el.clientWidth >= 1000)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [caps.spread, settings.spread, settings.flow])

  // spoken progress (polite, debounced)
  useEffect(() => {
    if (!pos) return
    const t = setTimeout(() => setAnnounce(`${pos.label || ''}. ${Math.round(pos.fraction * 100)} por ciento.`), 900)
    return () => clearTimeout(t)
  }, [pos])

  // ── navigation, keys, gestures ────────────────────────────────────────────
  const go = useCallback((dir) => (dir > 0 ? adapter.next() : adapter.prev()), [adapter])
  const toggle = (name) => setPanel((p) => (p === name ? null : name))

  const toggleFocus = useCallback(() => {
    setFocus((f) => {
      const next = !f
      if (next) document.documentElement.requestFullscreen?.().catch(() => {})
      else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
      return next
    })
  }, [])
  useEffect(() => {
    const onFs = () => !document.fullscreenElement && setFocus(false)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const handleKey = useCallback(
    (key, shift, target) => {
      if (target && (TYPING.test(target.tagName) || target.isContentEditable)) return false
      const dirKey = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[key]
      if (dirKey) return go(dirKey), true
      if (key === ' ') return go(shift ? -1 : 1), true
      const k = key.toLowerCase()
      if (k === 't' && caps.toc) return toggle('toc'), true
      if ((k === '/' || k === 's') && caps.search) return toggle('search'), true
      if (k === 'h' && caps.highlights) return toggle('highlights'), true
      if (k === ',' || k === 'a') return toggle('settings'), true
      if (k === 'f') return toggleFocus(), true
      if (k === 'm') return mark(), true
      if (key === 'Escape') {
        if (latest.current.panel) setPanel(null)
        else if (latest.current.focus) toggleFocus()
        else setSelection(null)
        return true
      }
      return false
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [go, caps, toggleFocus],
  )
  function handleInput(i) {
    if (i.type === 'next') go(1)
    else if (i.type === 'prev') go(-1)
    else if (i.type === 'key') handleKey(i.key, i.shift, null)
    else if (i.type === 'tap') wake()
  }
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (handleKey(e.key, e.shiftKey, e.target)) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleKey])

  // swipe on the stage (the adapters forward their own iframe/page gestures)
  const touch = useRef(null)
  const onTouchStart = (e) => (touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null)
  const onTouchEnd = (e) => {
    const s = touch.current
    touch.current = null
    if (!s || settings.flow === 'scrolled') return
    const dx = e.changedTouches[0].clientX - s.x
    const dy = e.changedTouches[0].clientY - s.y
    if (Math.abs(dx) > 60 && Math.abs(dy) < 50 && Date.now() - s.t < 600) go(dx < 0 ? 1 : -1)
  }

  // in focus mode the bar returns for a moment on any movement
  const wakeTimer = useRef(null)
  function wake() {
    setAwake(true)
    clearTimeout(wakeTimer.current)
    wakeTimer.current = setTimeout(() => setAwake(false), 2200)
  }
  useEffect(() => () => clearTimeout(wakeTimer.current), [])

  // ── bookmarks and highlights ──────────────────────────────────────────────
  const here = pos && bookmarks.find((b) => JSON.stringify(b.locator) === JSON.stringify(pos.locator))
  function mark() {
    const p = latest.current.pos // the key handler is memoised: read the live position, not the closure's
    if (!p || !onBookmarks) return
    const existing = latest.current.bookmarks.find((b) => JSON.stringify(b.locator) === JSON.stringify(p.locator))
    onBookmarks(
      existing
        ? latest.current.bookmarks.filter((b) => b !== existing)
        : [...latest.current.bookmarks, { id: `${Date.now()}`, locator: p.locator, label: p.label, fraction: p.fraction }],
    )
  }

  const highlight = async (color, withNote) => {
    const s = selection
    setSelection(null)
    adapter.clearSelection?.()
    if (!s || !onHighlightCreate) return
    const created = await onHighlightCreate({ locator: s.locator, quote: s.quote, color, chapter: s.chapter || pos?.chapter || '', page: s.page ?? pos?.page ?? null })
    if (withNote && created?.id) setPanel('highlights')
  }
  const editedHighlight = editing && highlights.find((h) => h.id === editing.id)

  // ── render ────────────────────────────────────────────────────────────────
  const pct = pos ? Math.round(pos.fraction * 100) : 0
  const labels = { prev: 'Página anterior', next: 'Página siguiente' }
  const showFinish = offerFinished && !dismissedFinish && pos && pos.fraction >= 0.98
  const btn = (label, icon, onClick, extra = {}) => (
    <button className="rr-btn" aria-label={label} title={label} onClick={onClick} {...extra}>
      {icon}
    </button>
  )

  return (
    <div
      ref={roomRef}
      className={`rr-room ${focus ? 'rr-focus' : ''}`}
      data-mode={mode}
      data-awake={awake}
      style={editionVars(edition)}
      onMouseMove={focus ? wake : undefined}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      role="region"
      aria-label={`Sala de lectura: ${meta.title || ''}`}
    >
      <Room lamp={settings.lamp} dust={settings.dust && !reduce} />

      <header className="rr-bar" role="toolbar" aria-label="Herramientas de lectura">
        {btn(copy.back, <ArrowLeft size={19} />, onClose)}
        <div className="rr-title">
          <b>{meta.title}</b>
          <span>{meta.author}</span>
        </div>
        {caps.toc && btn(copy.contents, <List size={19} />, () => toggle('toc'), { 'aria-expanded': panel === 'toc' })}
        {caps.search && btn(copy.search, <Search size={19} />, () => toggle('search'), { 'aria-expanded': panel === 'search' })}
        {caps.highlights && onHighlightCreate && btn(copy.highlights, <Highlighter size={19} />, () => toggle('highlights'), { 'aria-expanded': panel === 'highlights' })}
        {onBookmarks && btn(copy.bookmark, <Bookmark size={19} fill={here ? 'currentColor' : 'none'} />, mark, { 'aria-pressed': !!here })}
        {btn(copy.settings, <SlidersHorizontal size={19} />, () => toggle('settings'), { 'aria-expanded': panel === 'settings' })}
        {btn(focus ? copy.exitFocus : copy.focus, focus ? <Minimize2 size={19} /> : <Maximize2 size={19} />, toggleFocus, { 'aria-pressed': focus })}
      </header>

      <main className="rr-stage">
        <Book pagesRef={pagesRef} spread={spread} kind={kind} scroll={settings.flow === 'scrolled'} read={pos?.fraction ?? 0} marked={!!here} onPrev={() => go(-1)} onNext={() => go(1)} labels={labels} />
        {phase === 'loading' && (
          <div className="rr-state" role="status">
            <p>{copy.loading}</p>
            {loadPct > 0 && loadPct < 1 && <p style={{ fontSize: '0.9rem', fontFamily: 'var(--font-mono)' }}>{Math.round(loadPct * 100)} %</p>}
          </div>
        )}
        {phase === 'error' && (
          <div className="rr-state" role="alert">
            <p>{error || copy.failed}</p>
            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center' }}>
              <button className="rr-chip" onClick={() => setAttempt((a) => a + 1)}>
                {copy.retry}
              </button>
              <button className="rr-chip" onClick={onClose}>
                {copy.back}
              </button>
            </div>
          </div>
        )}
      </main>

      <footer className="rr-foot">
        <div className="rr-meter">
          <span className="rr-where">{pos?.label || ' '}</span>
          <input
            type="range"
            className="slider"
            min={0}
            max={1000}
            value={Math.round((pos?.fraction ?? 0) * 1000)}
            aria-label="Avance en el libro"
            aria-valuetext={`${pct} por ciento`}
            disabled={phase !== 'ready'}
            onChange={(e) => adapter.goTo({ fraction: Number(e.target.value) / 1000 })}
          />
          <span>{copy.progress(pct)}</span>
        </div>
      </footer>

      {panel === 'toc' && (
        <TocPanel
          toc={toc}
          current={pos?.chapter}
          onClose={() => setPanel(null)}
          onGo={(t) => {
            adapter.goTo(t.target)
            if (window.innerWidth < 768) setPanel(null)
          }}
        />
      )}
      {panel === 'search' && (
        <SearchPanel
          adapter={adapter}
          onClose={() => {
            adapter.clearSearch?.()
            setPanel(null)
          }}
          onGo={(r) => {
            adapter.goTo(r.locator)
            if (window.innerWidth < 768) setPanel(null)
          }}
        />
      )}
      {panel === 'highlights' && (
        <HighlightsPanel
          highlights={highlights}
          onClose={() => setPanel(null)}
          onGo={(h) => adapter.goTo(h.locator)}
          onUpdate={(id, patch) => onHighlightUpdate?.(id, patch)}
          onDelete={(id) => onHighlightDelete?.(id)}
        />
      )}
      {panel === 'settings' && (
        <SettingsPanel
          settings={settings}
          set={store.set}
          reset={() => {
            store.reset()
            setOverride(null)
          }}
          caps={caps}
          editionId={editionId}
          onEdition={(id) => (authorEdition ? setOverride(id) : store.set({ edition: id }))}
          onClose={() => setPanel(null)}
        />
      )}

      {selection && onHighlightCreate && (
        <div className="rr-pop" style={{ left: Math.min(Math.max(selection.rect.left + selection.rect.width / 2, 110), window.innerWidth - 110), top: Math.max(selection.rect.top - 8, 60) }} role="toolbar" aria-label="Subrayar">
          {Object.entries(COLORS).map(([name, c]) => (
            <button key={name} className="rr-dot" style={{ '--c': c }} aria-label={`Subrayar en ${name}`} onClick={() => highlight(name)} />
          ))}
          <button className="rr-chip" onClick={() => highlight('amber', true)}>
            Con nota
          </button>
        </div>
      )}
      {editedHighlight && editing?.rect && !selection && (
        <div className="rr-pop rr-pop-card" style={{ left: Math.min(Math.max(editing.rect.left + editing.rect.width / 2, 150), window.innerWidth - 150), top: editing.rect.top + editing.rect.height }} role="dialog" aria-label="Subrayado">
          <NoteBox value={editedHighlight.note} onSave={(note) => onHighlightUpdate?.(editedHighlight.id, { note })} autoFocus />
          <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.5rem', alignItems: 'center' }}>
            {Object.entries(COLORS).map(([name, c]) => (
              <button key={name} className="rr-dot" style={{ '--c': c }} aria-label={`Cambiar a ${name}`} onClick={() => onHighlightUpdate?.(editedHighlight.id, { color: name })} />
            ))}
            <span style={{ flex: 1 }} />
            <button className="rr-chip" onClick={() => (onHighlightDelete?.(editedHighlight.id), setEditing(null))}>
              Borrar
            </button>
            <button className="rr-chip" onClick={() => setEditing(null)}>
              Listo
            </button>
          </div>
        </div>
      )}

      {showFinish && (
        <div className="rr-finish" role="status">
          <span>{copy.finishedAsk}</span>
          <button className="rr-chip" onClick={onFinish}>
            {copy.finishedCta}
          </button>
          <button className="rr-chip" onClick={() => setDismissedFinish(true)}>
            {copy.finishedLater}
          </button>
        </div>
      )}

      <p className="rr-sr" role="status" aria-live="polite">
        {announce}
      </p>
    </div>
  )
}
