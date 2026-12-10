import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Check, CloudOff, Download, Image as ImageIcon, Info, SpellCheck, Type, History, Columns2, Music2, Paperclip, LoaderCircle, Mail, Megaphone, Maximize2, MoonStar, Minimize2, PanelRight, Search, SeparatorHorizontal, SlidersHorizontal, Trash2, TriangleAlert, Volume2, VolumeX, X, Compass, Ellipsis } from 'lucide-react'
import { useStudio } from '../../store/useStudio'
import { useStore } from '../../store/useStore'
import { CategoryList, CategoryStamp, Popover, WritingCover, useWritingBooks } from '../../components/studio/StudioBits'
import CoverPicker from '../../components/studio/CoverPicker'
import InsertImageDialog from '../../components/studio/InsertImageDialog'
import AudioDialog from '../../components/studio/AudioDialog'
import MediaBlocks from '../../components/studio/MediaBlocks'
import { ConfirmDialog, Dialog } from '../../components/ui/Dialog'
import { clock, drafts, lastCategory, longDate, newClientKey, relativeTime, rememberCategory, studioApi, studioPrefs, textStats } from '../../lib/studio'
import { api, authHeaders } from '../../lib/api'
import { typewriter } from '../../lib/typewriterSound'
import { lettersApi, when } from '../../lib/social'
import { brand, publish as publishCopy, studio as studioCopy, studioMedia as mediaCopy } from '../../lib/copy'
import { backspaceWouldBreak, buildMarker, caretEscape, insertBreakAtCaret, cleanLabel, insertMarkerAtCaret, relabelBlock, removeBlock, textForFile } from '../../lib/studioBlocks'
import { audioApi } from '../../lib/studioMedia'
import { createHistory } from '../../lib/history'
import { fromPlain } from '../../lib/richDoc'
import BookStrip from '../../components/studio/book/BookStrip'
import ProofPanel, { ProofMarks } from '../../components/studio/proof/ProofPanel'
import VerseMargin from '../../components/studio/proof/VerseMargin'
import AtlasDrawer, { MentionMarks } from '../../components/atlas/AtlasDrawer'
import { mentionSheetMarks } from '../../lib/atlas/mentionMarks'
import { SIDE_TABS, loadSides, room, saveSides, setSide, sheetStyle, useWide, visibleSides } from '../../lib/atlas/sides'
import { arrival, readReturn, saveReturn } from '../../lib/atlas/jump'
import VersionsDialog from '../../components/studio/VersionsDialog'
import ReferencePanel from '../../components/studio/ReferencePanel'
import FindBar from '../../components/studio/find/FindBar'
import '../../components/studio/book/book-strip.css'
import { elsewhere as awayCopy, find as findCopy, rich as richCopy, proof as proofCopy, reference as referenceCopy, studioBook as bookCopy, versions as versionsCopy } from '../../lib/copy'

const RichSheet = lazy(() => import('../../components/studio/rich/RichSheet'))
const AnthologyPanel = lazy(() => import('../../components/poetry/AnthologyPanel'))
const SendLetterDialog = lazy(() => import('../../components/social/SendLetterDialog'))
const PublishDialog = lazy(() => import('../../components/social/PublishDialog'))

const FIELDS = ['title', 'content', 'contentRich', 'description', 'categoryId', 'coverImageId']
const SIZES = { xxs: 13, xs: 15, s: 17, m: 19, l: 21 }
const LINE = 1.85
// The sheet's letter and spacing (only how it looks while writing: the book has its own design)
const SHEET_FONTS = { mono: { label: 'Máquina', css: 'var(--font-mono)' }, serif: { label: 'Libro', css: 'var(--font-serif)' }, sans: { label: 'Moderna', css: 'var(--font-sans)' } }
const SHEET_LINES = { tight: { label: 'Junto', value: 1.5 }, normal: { label: 'Normal', value: LINE }, airy: { label: 'Amplio', value: 2.2 } }

const pick = (w) => ({
  title: w.title || '',
  content: w.content || '',
  contentRich: w.contentRich || null, // the formatted sheet's document; null = the typewriter
  description: w.description || '',
  categoryId: w.categoryId ?? null,
  coverImageId: w.coverImageId ?? w.cover?.id ?? null,
})
const sameDoc = (a, b) => FIELDS.every((f) => (a?.[f] ?? null) === (b?.[f] ?? null))

/** Measures where the caret sits inside a textarea (pixels from its top). */
function useCaretMeter() {
  const mirror = useRef(null)
  useEffect(() => () => mirror.current?.remove(), [])
  return useCallback((el, pos) => {
    if (!el) return 0
    if (el.isRich) return el.topOf(pos)
    let m = mirror.current
    if (!m) {
      m = document.createElement('div')
      m.setAttribute('aria-hidden', 'true')
      document.body.appendChild(m)
      mirror.current = m
    }
    const cs = getComputedStyle(el)
    m.style.cssText = 'position:absolute;visibility:hidden;left:-9999px;top:0;white-space:pre-wrap;overflow-wrap:break-word;word-break:normal;'
    for (const p of ['boxSizing', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textTransform', 'wordSpacing', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']) {
      m.style[p] = cs[p]
    }
    m.style.width = `${el.clientWidth}px`
    m.textContent = el.value.slice(0, pos)
    const span = document.createElement('span')
    span.textContent = el.value.slice(pos, pos + 1) || '.'
    m.appendChild(span)
    return span.offsetTop
  }, [])
}

function SaveBadge({ state, isNew }) {
  const map = {
    saved: { icon: Check, text: state.at ? `Guardado · ${clock(state.at)}` : 'Guardado', tone: 'text-sage' },
    dirty: { icon: null, text: 'Sin guardar…', tone: 'text-ink-2', dot: true },
    saving: { icon: LoaderCircle, text: 'Guardando…', tone: 'text-ink-2', spin: true },
    offline: { icon: CloudOff, text: 'Sin conexión · a salvo en este dispositivo', tone: 'text-accent' },
    error: { icon: CloudOff, text: 'No se pudo guardar · reintentando (copia local a salvo)', tone: 'text-accent' },
    conflict: { icon: TriangleAlert, text: 'Hay otra versión de este escrito', tone: 'text-[var(--ember)]' },
    idle: { icon: null, text: isNew ? 'Empieza a escribir: se guarda solo' : 'Guardado', tone: 'text-ink-3' },
  }
  const s = map[state.status] || map.idle
  const Icon = s.icon
  return (
    <span className={`flex items-center gap-1.5 text-xs ${s.tone}`} role="status" aria-live="polite">
      {s.dot && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />}
      {Icon && <Icon size={13} className={s.spin ? 'animate-spin' : ''} />}
      {s.text}
    </span>
  )
}

function Toggle({ label, hint, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2 hover:bg-surface-2">
      <span className="mt-0.5">
        <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      </span>
      <span>
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-ink-3">{hint}</span>}
      </span>
    </label>
  )
}

function PdfDialog({ open, onClose, getDoc, author }) {
  const toast = useStore((s) => s.toast)
  const [styles, setStyles] = useState(null)
  const [style, setStyle] = useState('clasico')
  const [header, setHeader] = useState('')
  const [footer, setFooter] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open && !styles) import('../../lib/poemPdf').then((m) => setStyles(m.PDF_STYLES))
  }, [open, styles])
  const go = async () => {
    setBusy(true)
    try {
      const d = getDoc()
      const { downloadWritingPdf } = await import('../../lib/poemPdf')
      const size = await downloadWritingPdf({ title: d.title || '', content: d.content || '', header, footer, author }, style)
      toast(`PDF listo (${Math.max(1, Math.round(size / 1024))} KB).`)
      onClose()
    } catch (err) {
      toast(`No se pudo crear el PDF: ${err.message}`, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Descargar como PDF"
      width="max-w-md"
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-ink" onClick={go} disabled={busy}>
            <Download size={14} /> Descargar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className="text-sm font-medium">Encabezado <span className="text-ink-3 font-normal">(opcional)</span></span>
          <input className="field mt-1 w-full" value={header} maxLength={120} onChange={(e) => setHeader(e.target.value)} placeholder="Aparece arriba en cada página" />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Pie de página / firma <span className="text-ink-3 font-normal">(opcional)</span></span>
          <textarea className="field mt-1 w-full" rows={3} value={footer} maxLength={300} onChange={(e) => setFooter(e.target.value)} placeholder="Tu nombre, lugar, fecha…" />
        </label>
        {styles && (
          <div>
            <span className="text-sm font-medium">Estilo</span>
            <div className="mt-1 space-y-1">
              {Object.entries(styles).map(([k, s]) => (
                <label key={k} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${style === k ? 'border-ink' : 'border-line'}`}>
                  <input type="radio" name="pdf-style" checked={style === k} onChange={() => setStyle(k)} className="mt-1" />
                  <span>
                    <span className="block font-medium">{s.label}</span>
                    <span className="block text-xs text-ink-3">{s.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    </Dialog>
  )
}

export default function StudioEditor() {
  const { id: routeId, bookId: bookParam } = useParams()
  // Writing inside a book (E6): the same typewriter, with the book's strip above the sheet.
  const inBook = Number(bookParam) || null
  const navigate = useNavigate()
  const categories = useStudio((s) => s.categories)
  const studioStatus = useStudio((s) => s.status)
  const loadStudio = useStudio((s) => s.load)
  const upsertWriting = useStudio((s) => s.upsertWriting)
  const createCategory = useStudio((s) => s.createCategory)
  const removeWriting = useStudio((s) => s.removeWriting)
  const toast = useStore((s) => s.toast)
  // Tertulia: any writing can be sent as a letter (multi-user mode only).
  const social = useStore((s) => s.authRequired)
  const senderName = useStore((s) => s.profile?.displayName || '')
  const [params] = useSearchParams()
  const letterMode = social && params.get('carta') === '1'
  const letterTo = Number(params.get('para')) || null
  const replyTo = Number(params.get('respuesta')) || null
  const [letterOpen, setLetterOpen] = useState(false)
  const [pdfOpen, setPdfOpen] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [sentLetters, setSentLetters] = useState(null)

  const [doc, setDoc] = useState(null)
  const [cover, setCover] = useState(null)
  const [meta, setMeta] = useState({})
  const [phase, setPhase] = useState('loading')
  const [notice, setNotice] = useState(null)
  const [save, setSave] = useState({ status: 'idle', at: null })
  const [prefs, setPrefsState] = useState(studioPrefs.read)
  const [focusMode, setFocusMode] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [proofOpen, setProofOpen] = useState(false) // E7: the review, all in this device
  const [verseMargin, setVerseMargin] = useState(false) // P3: syllable counts at the margin, off until asked for
  const [atlasOpen, setAtlasOpen] = useState(false) // Fase 9: the Atlas drawer, never opened by itself
  // In focus mode the Atlas stays out of sight unless the writer opens it there; leaving focus restores the layout as it was
  const [focusAtlas, setFocusAtlas] = useState(false)
  const [atlasSides, setAtlasSides] = useState(loadSides) // which band (left / right) shows which tab, remembered
  const wideScreen = useWide()
  const atlasShown = focusMode ? focusAtlas : atlasOpen
  const toggleAtlas = useCallback(() => {
    if (document.documentElement.classList.contains('studio-focusing')) setFocusAtlas((on) => !on)
    else setAtlasOpen((on) => !on)
  }, [])
  useEffect(() => saveSides(atlasSides), [atlasSides])
  const [atlasSel, setAtlasSel] = useState(null) // Bloque A: the passage selected in the sheet, for coding it in the drawer
  const [mentionMarks, setMentionMarks] = useState(null) // optional highlight of the Atlas's mentions (off)
  const [cursor, setCursor] = useState(0) // where the caret is, for the rhymes of that verse
  const [cursorEnd, setCursorEnd] = useState(0) // end of the selection, for its synonyms
  const [bookKind, setBookKind] = useState('')
  const [away, setAway] = useState(null) // { trashed, version }: it changed somewhere else
  const ignoredAway = useRef(0)
  const [proofFound, setProofFound] = useState(null) // { data, at }: underlines only while the text is the one reviewed
  const [moreOpen, setMoreOpen] = useState(false)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [refOpen, setRefOpen] = useState(false)
  const [findOpen, setFindOpen] = useState(null) // null | { replace }
  const [findMarks, setFindMarks] = useState([])
  const [confirmPlain, setConfirmPlain] = useState(false)
  const [sheetKey, setSheetKey] = useState(0) // a new writing loaded = a new sheet, with its own undo
  const [sheetReady, setSheetReady] = useState(null)
  const keptBeforeReview = useRef(false) // one automatic version before the first accepted correction
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [catOpen, setCatOpen] = useState(false)
  const [coverOpen, setCoverOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [guideTop, setGuideTop] = useState(null)
  const [typing, setTyping] = useState(false)
  const [anthologyOpen, setAnthologyOpen] = useState(false)
  const [insertMenu, setInsertMenu] = useState(false)
  const [imageOpen, setImageOpen] = useState(false)
  const [audioOpen, setAudioOpen] = useState(false)
  const [audios, setAudios] = useState({})
  const [audiosLoaded, setAudiosLoaded] = useState(false)
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)

  const textRef = useRef(null)
  const titleRef = useRef(null)
  const idRef = useRef(null)
  const booksOfThis = useWritingBooks(idRef.current, confirmDelete)
  const booksNow = useWritingBooks(idRef.current, phase === 'ready' && !!idRef.current) // for the guest notice
  const versionRef = useRef(null)
  const clientKeyRef = useRef(null) // identity of a not-yet-created writing
  const createdAtRef = useRef(null) // identity of a created one (ids can be reused)
  const docRef = useRef(null)
  const sentRef = useRef(null) // last version of the fields the server has
  const caretRef = useRef({ caret: 0, scroll: 0 })
  const sentCaretRef = useRef(null)
  const timers = useRef({ debounce: null, max: null, local: null, typing: null })
  const inflight = useRef(false)
  const pending = useRef(false)
  const retryDelay = useRef(2000)
  const saveRef = useRef(null)
  const mountedRef = useRef(true)
  const deletedRef = useRef(false)
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const measureCaret = useCaretMeter()
  const history = useRef(null)
  if (!history.current) history.current = createHistory()

  const fontSize = SIZES[prefs.size] || SIZES.m
  const lineValue = (SHEET_LINES[prefs.line] || SHEET_LINES.normal).value
  const sheetFont = (SHEET_FONTS[prefs.font] || SHEET_FONTS.mono).css
  const lineHeightPx = fontSize * lineValue
  const category = useMemo(() => categories.find((c) => c.id === doc?.categoryId) || null, [categories, doc?.categoryId])
  // poetry has its own help in the review: the book is called so, or is a «poemario»
  useEffect(() => {
    if (!proofOpen || !doc?.categoryId) return setBookKind('')
    let live = true
    api.get(`/studio/books/${doc.categoryId}`).then((s) => live && setBookKind(s?.kind || '')).catch(() => {})
    return () => {
      live = false
    }
  }, [proofOpen, doc?.categoryId])
  const poetry = /poes|poem/i.test(`${category?.name || ''} ${bookKind}`) || /poem|poes/i.test(doc?.kind || '') || verseMargin

  const stats = useMemo(() => textStats(doc?.content || ''), [doc?.content])

  // the format tools are on the typewriter from the start; the writer can put either away
  const toolsPinned = prefs.tools !== false
  const setToolsPinned = (on) => setPrefs({ tools: on })
  // a writing opens with the formatted sheet unless the writer chose the bare one. Nothing is saved until they type
  const shaped = (d) => (d.contentRich || prefsRef.current.format === false ? d : { ...d, contentRich: JSON.stringify(fromPlain(d.content)) })

  const setPrefs = (patch) => {
    const next = { ...prefsRef.current, ...patch }
    setPrefsState(next)
    studioPrefs.write(next)
  }

  // ── local safety copy ───────────────────────────────────────────────────
  const writeLocalNow = useCallback(() => {
    if (!docRef.current || deletedRef.current) return true
    clearTimeout(timers.current.local)
    return drafts.write(idRef.current ?? 'new', {
      ...docRef.current,
      ...caretRef.current,
      synced: !!idRef.current && sameDoc(docRef.current, sentRef.current), // the server confirmed exactly this
      baseVersion: versionRef.current,
      clientKey: clientKeyRef.current,
      writingCreatedAt: createdAtRef.current,
    })
  }, [])
  const writeLocalSoon = useCallback(() => {
    clearTimeout(timers.current.local)
    timers.current.local = setTimeout(writeLocalNow, 250)
  }, [writeLocalNow])

  // ── server save ─────────────────────────────────────────────────────────
  const schedule = useCallback((delay = 1200) => {
    const t = timers.current
    clearTimeout(t.debounce)
    t.debounce = setTimeout(() => saveRef.current(), delay)
    if (!t.max) t.max = setTimeout(() => {
      t.max = null
      saveRef.current()
    }, 8000)
  }, [])

  const performSave = useCallback(
    async ({ keepalive = false, force = false } = {}) => {
      const t = timers.current
      clearTimeout(t.debounce)
      clearTimeout(t.max)
      t.max = null
      const d = docRef.current
      if (!d || !sentRef.current || deletedRef.current) return
      const changed = {}
      FIELDS.forEach((f) => {
        if ((d[f] ?? null) !== (sentRef.current[f] ?? null)) changed[f] = d[f] ?? null
      })
      const hasChanges = Object.keys(changed).length > 0
      const caretChanged = caretRef.current.caret !== sentCaretRef.current
      if (!hasChanges && !caretChanged) {
        setSave((s) => (s.status === 'conflict' ? s : { status: 'saved', at: s.at }))
        return
      }
      if (!idRef.current && !d.title.trim() && !d.content.trim()) return // nothing worth creating yet
      if (keepalive) {
        // The page is going away: fire and forget; the local copy covers failures.
        if (!idRef.current) return
        const payload = { ...changed, ...caretRef.current, ...(hasChanges ? { baseVersion: versionRef.current } : {}) }
        const body = JSON.stringify(payload)
        if (body.length < 60000) {
          try {
            fetch(`/api/studio/writings/${idRef.current}`, { method: 'PATCH', keepalive: true, headers: { 'Content-Type': 'application/json', ...authHeaders() }, body })
          } catch {
            /* the local draft will restore it */
          }
        }
        return
      }
      if (inflight.current) {
        pending.current = true
        return
      }
      inflight.current = true
      if (hasChanges) setSave((s) => ({ ...s, status: 'saving' }))
      const snapshot = { ...d }
      const caretSent = caretRef.current.caret
      try {
        let res
        if (!idRef.current) {
          const after = inBook ? params.get('despues') : null // «Nuevo capítulo aquí»: right after the one you were on
          res = await studioApi.create({ ...pick(d), caret: caretSent, clientKey: clientKeyRef.current, ...(after ? { after: Number(after) } : {}) })
          idRef.current = res.id
          createdAtRef.current = res.createdAt
          if (res.categoryId != null && docRef.current.categoryId == null) {
            docRef.current = { ...docRef.current, categoryId: res.categoryId }
            setDoc(docRef.current)
          }
          snapshot.categoryId = snapshot.categoryId ?? res.categoryId
          drafts.move('new', res.id, { writingCreatedAt: res.createdAt })
          navigate(inBook ? `/estudio/libro/${inBook}/escrito/${res.id}` : `/estudio/escrito/${res.id}`, { replace: true })
        } else {
          const body = { ...changed, ...caretRef.current }
          if (hasChanges) body.baseVersion = versionRef.current
          if (force) body.force = true
          res = await studioApi.patch(idRef.current, body)
        }
        versionRef.current = res.version
        sentRef.current = pick(snapshot)
        sentCaretRef.current = caretSent
        retryDelay.current = 2000
        upsertWriting(res)
        setMeta({ createdAt: res.createdAt, updatedAt: res.updatedAt, lastWrittenAt: res.lastWrittenAt })
        if (sameDoc(docRef.current, snapshot)) {
          drafts.clear(idRef.current)
          if (hasChanges) setSave({ status: 'saved', at: new Date() })
        } else {
          setSave((s) => ({ ...s, status: 'dirty' }))
          schedule(600)
        }
      } catch (err) {
        if (err.status === 409) {
          setNotice({ kind: 'conflict', server: err.payload?.writing })
          setSave((s) => ({ ...s, status: 'conflict' }))
        } else {
          setSave((s) => ({ ...s, status: navigator.onLine ? 'error' : 'offline' }))
          if (mountedRef.current && (!err.status || err.status >= 500)) {
            clearTimeout(t.debounce)
            t.debounce = setTimeout(() => saveRef.current(), retryDelay.current)
            retryDelay.current = Math.min(retryDelay.current * 2, 30000)
          }
        }
      } finally {
        inflight.current = false
        if (pending.current) {
          pending.current = false
          schedule(300)
        }
      }
    },
    [navigate, schedule, upsertWriting],
  )
  saveRef.current = performSave

  const update = useCallback(
    (patch, { typing = false } = {}) => {
      const before = docRef.current
      if (before && !before.contentRich && patch.content !== undefined && patch.content !== before.content) history.current.record(before.content, caretRef.current.caret, { typing })
      const next = { ...docRef.current, ...patch }
      if (before && Object.keys(patch).every((k) => (k === 'content' || k === 'contentRich') && patch[k] === before[k])) return
      docRef.current = next
      setDoc(next)
      setSave((s) => (s.status === 'conflict' ? s : { ...s, status: 'dirty' }))
      writeLocalSoon()
      schedule()
    },
    [schedule, writeLocalSoon],
  )

  // ── caret: guide line, eye-level scrolling, persistence ───────────────
  const rafRef = useRef(0)
  const refreshCaret = useCallback(
    ({ follow = false } = {}) => {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = requestAnimationFrame(() => {
        const el = textRef.current
        if (!el) return
        const pos = el.selectionStart
        caretRef.current.caret = pos
        setCursor(pos)
        setCursorEnd(el.selectionEnd)
        const top = measureCaret(el, pos)
        setGuideTop(top)
        if (follow && prefsRef.current.eyeLevel) {
          const y = el.getBoundingClientRect().top + top
          const vh = window.innerHeight
          if (y > vh * 0.62 || y < vh * 0.18) window.scrollBy({ top: y - vh * 0.42, behavior: 'smooth' })
        }
      })
    },
    [measureCaret],
  )

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  // The audio library is only fetched when the page has an audio on it.
  const hasAudio = !!doc?.content && doc.content.includes('[[audio:')
  useEffect(() => {
    if (!hasAudio || !online) return
    let alive = true
    audioApi
      .list()
      .then((rows) => {
        if (!alive) return
        setAudios(Object.fromEntries(rows.map((a) => [a.token, a])))
        setAudiosLoaded(true)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [hasAudio, online, audioOpen])

  const insertMedia = useCallback(
    (kind, token, label) => {
      const el = textRef.current
      const d = docRef.current
      if (!d) return
      if (el?.isRich) return el.insertBlock({ type: 'media', attrs: { kind, token, label: cleanLabel(label), pad: 0 } })
      const caret = el ? el.selectionStart : d.content.length
      const out = insertMarkerAtCaret(d.content, caret, buildMarker(kind, token, label), kind)
      update({ content: out.content })
      requestAnimationFrame(() => {
        const t = textRef.current
        if (!t) return
        t.focus()
        t.setSelectionRange(out.caret, out.caret)
        refreshCaret({ follow: true })
      })
    },
    [update, refreshCaret],
  )

  const insertBreak = useCallback(() => {
    const el = textRef.current
    const d = docRef.current
    if (!d) return
    if (el?.isRich) return el.insertBlock({ type: 'pageBreak' })
    const out = insertBreakAtCaret(d.content, el ? el.selectionStart : d.content.length)
    update({ content: out.content })
    requestAnimationFrame(() => {
      const t = textRef.current
      if (!t) return
      t.focus()
      t.setSelectionRange(out.caret, out.caret)
      refreshCaret({ follow: true })
    })
  }, [update, refreshCaret])

  const relabel = useCallback((block, label) => update({ content: relabelBlock(docRef.current.content, block, label) }), [update])
  const removeMedia = useCallback((block) => update({ content: removeBlock(docRef.current.content, block) }), [update])

  // A new writing starts in the last book used; if that book no longer exists it starts loose (in no book).
  useEffect(() => {
    const d = docRef.current
    if (!d || idRef.current || !categories.length) return
    if (d.categoryId == null || categories.some((c) => c.id === d.categoryId)) return
    docRef.current = { ...d, categoryId: null }
    setDoc(docRef.current)
  }, [categories, doc])

  // Browsers without `field-sizing: content` grow the textarea by hand.
  useLayoutEffect(() => {
    const el = textRef.current
    if (!el || (typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content'))) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [doc?.content, fontSize, lineValue, sheetFont, phase])

  // a new letter or spacing moves every line: put the guide back on the caret's line
  useEffect(() => {
    if (phase === 'ready') refreshCaret()
  }, [fontSize, lineValue, sheetFont, phase, refreshCaret])

  // ── load ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (studioStatus === 'idle') loadStudio()
  }, [studioStatus, loadStudio])

  const restoredCaret = useRef(null)
  useEffect(() => {
    if (routeId !== 'nuevo' && Number(routeId) === idRef.current) return // created right here
    let alive = true
    setPhase('loading')
    setNotice(null)
    ;(async () => {
      if (routeId === 'nuevo') {
        const local = drafts.read('new')
        idRef.current = null
        versionRef.current = null
        createdAtRef.current = null
        clientKeyRef.current = local?.clientKey || newClientKey()
        sentRef.current = { title: '', content: '', contentRich: null, description: '', categoryId: null, coverImageId: null }
        const initial = shaped(
          local ? pick(local) : { title: '', content: '', contentRich: null, description: '', categoryId: inBook || lastCategory(), coverImageId: null },
        )
        sentRef.current = { ...sentRef.current, contentRich: initial.contentRich }
        docRef.current = initial
        history.current.reset()
        setSheetKey((k) => k + 1)
        setDoc(initial)
        setCover(null)
        setMeta({})
        setSave({ status: 'idle', at: null })
        restoredCaret.current = { caret: local?.caret ?? initial.content.length, scroll: null }
        setPhase('ready')
        if (local && (local.content?.trim() || local.title?.trim())) {
          setNotice({ kind: 'restored', at: local.savedLocalAt })
          schedule(400)
        }
        return
      }
      try {
        const server = await studioApi.get(routeId)
        if (!alive) return
        const serverDoc = pick(server)
        const stored = drafts.read(server.id)
        // a copy of what the server had already confirmed holds nothing to recover: whatever changed since is newer
        const local = stored && stored.writingCreatedAt === server.createdAt && !stored.synced ? stored : null
        if (stored && !local) drafts.clear(server.id) // left over from another writing with the same id
        idRef.current = server.id
        createdAtRef.current = server.createdAt
        clientKeyRef.current = null
        versionRef.current = server.version
        sentRef.current = serverDoc
        sentCaretRef.current = server.caret
        let initial = serverDoc
        let caret = server.caret
        if (local && !sameDoc(pick(local), serverDoc)) {
          // a draft kept before the formatted sheet existed says nothing about the format: keep the server's
          initial = { ...pick(local), contentRich: 'contentRich' in local ? local.contentRich : serverDoc.contentRich, categoryId: local.categoryId ?? serverDoc.categoryId }
          caret = local.caret ?? caret
          if (local.baseVersion) versionRef.current = local.baseVersion
          setNotice({ kind: 'restored', at: local.savedLocalAt, server: serverDoc })
          schedule(600)
        } else if (local) {
          drafts.clear(server.id)
        }
        if (!initial.contentRich) {
          initial = shaped(initial)
          if (!serverDoc.contentRich) sentRef.current = { ...serverDoc, contentRich: initial.contentRich }
        }
        docRef.current = initial
        history.current.reset()
        setSheetKey((k) => k + 1)
        setDoc(initial)
        setCover(server.cover)
        setMeta({ createdAt: server.createdAt, updatedAt: server.updatedAt, lastWrittenAt: server.lastWrittenAt, inspiration: server.inspiration })
        setSave({ status: 'saved', at: null })
        restoredCaret.current = { caret: Math.min(caret ?? 0, initial.content.length), scroll: server.scroll }
        setPhase('ready')
      } catch (err) {
        if (alive) setPhase(err.status === 404 ? 'missing' : 'error')
      }
    })()
    return () => {
      alive = false
    }
  }, [routeId, schedule])

  // the formatted sheet arrives a moment later (its code loads on demand): keep hold of it
  const attachSheet = useCallback((handle) => {
    textRef.current = handle
    setSheetReady(handle)
  }, [])

  // Put the writer back exactly where they left off.
  useLayoutEffect(() => {
    if (phase !== 'ready' || !restoredCaret.current || !textRef.current) return
    const el = textRef.current
    // Fase 9: arriving at a quote of the Atlas (?cita=) or coming back to where the writer was (?volver=1)
    const land = arrival(window.location.search, idRef.current, restoredCaret.current.caret)
    const caret = Math.min(land.caret ?? 0, el.value.length)
    restoredCaret.current = null
    el.focus({ preventScroll: true })
    el.setSelectionRange(caret, Math.min(land.end ?? caret, el.value.length))
    caretRef.current.caret = caret
    requestAnimationFrame(() => {
      const top = measureCaret(el, caret)
      setGuideTop(top)
      const y = el.getBoundingClientRect().top + window.scrollY + top
      window.scrollTo({ top: land.scroll != null ? land.scroll : Math.max(0, y - window.innerHeight * 0.42) })
    })
  }, [phase, measureCaret, sheetReady])

  // ── leaving the page: never lose text ─────────────────────────────────
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        writeLocalNow()
        saveRef.current()
      }
    }
    const onBeforeUnload = (e) => {
      const stored = writeLocalNow()
      saveRef.current({ keepalive: true })
      const unsynced = docRef.current && sentRef.current && !sameDoc(docRef.current, sentRef.current)
      if (!stored && unsynced) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      caretRef.current.scroll = max > 0 ? Math.min(1, window.scrollY / max) : 0
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('scroll', onScroll, { passive: true })
    const t = timers.current
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('scroll', onScroll)
      writeLocalNow()
      saveRef.current()
      clearTimeout(t.typing)
    }
  }, [writeLocalNow])

  // ── the same writing on another device ─────────────────────────────────
  // Asked now and then while the sheet is in view, and when the writer comes back to it.
  useEffect(() => {
    setAway(null)
    if (phase !== 'ready') return
    let live = true
    const look = async () => {
      const id = idRef.current
      if (!id || inflight.current || deletedRef.current || document.visibilityState !== 'visible' || !navigator.onLine) return
      try {
        const s = await studioApi.state(id)
        if (!live || idRef.current !== id || inflight.current) return
        if (s.trashed) setAway({ trashed: true })
        else if (s.version > versionRef.current && s.version !== ignoredAway.current) setAway({ version: s.version })
        else setAway(null)
      } catch {
        /* asking again later */
      }
    }
    const timer = setInterval(look, 20000)
    window.addEventListener('focus', look)
    document.addEventListener('visibilitychange', look)
    return () => {
      live = false
      clearInterval(timer)
      window.removeEventListener('focus', look)
      document.removeEventListener('visibilitychange', look)
    }
  }, [phase, routeId])

  // bring the other text in; whatever was here and not saved is kept as a version of the server's first
  const bringChanges = async () => {
    const id = idRef.current
    try {
      const w = await studioApi.get(id)
      const mine = docRef.current
      if (mine && sentRef.current && !sameDoc(mine, sentRef.current)) {
        setNotice({ kind: 'conflict', server: w }) // unsaved words here: the writer chooses
        setSave((s) => ({ ...s, status: 'conflict' }))
      } else {
        clearTimeout(timers.current.debounce)
        versionRef.current = w.version
        sentRef.current = pick(w)
        docRef.current = shaped(pick(w))
        sentRef.current = { ...sentRef.current, contentRich: docRef.current.contentRich }
        setDoc(docRef.current)
        history.current.reset()
        setSheetKey((k) => k + 1)
        drafts.clear(id)
        setSave({ status: 'saved', at: null })
      }
      setAway(null)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }
  const bringBack = async () => {
    try {
      await studioApi.restore(idRef.current)
      setAway(null)
      schedule(300)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }

  // Bloque A: while the Atlas drawer is open (and only then), it hears what is selected in the sheet
  useEffect(() => {
    if (!atlasShown) {
      setAtlasSel(null)
      return undefined
    }
    const look = () => {
      const el = textRef.current // the plain textarea, or the formatted sheet's handle (same offsets of the plain text)
      if (!el) return
      const focused = el.isRich ? el.editor?.view?.hasFocus?.() : document.activeElement === el
      if (!focused) return
      const { selectionStart: start, selectionEnd: end } = el
      setAtlasSel(end > start ? { start, end, text: el.value.slice(start, end) } : null)
    }
    document.addEventListener('selectionchange', look)
    return () => document.removeEventListener('selectionchange', look)
  }, [atlasShown, doc?.contentRich])

  // When the sheet narrows or widens for the Atlas bands, the caret and the line guide follow it once it has settled
  useEffect(() => {
    const t = setTimeout(() => refreshCaret(), 320)
    return () => clearTimeout(t)
  }, [atlasShown, atlasSides.left, atlasSides.right, wideScreen, refreshCaret])

  // ── focus mode ──────────────────────────────────────────────────────────
  const toggleFocus = useCallback(async (on) => {
    const next = on ?? !document.documentElement.classList.contains('studio-focusing')
    setFocusMode(next)
    setFocusAtlas(false)
    document.documentElement.classList.toggle('studio-focusing', next)
    try {
      if (next && !document.fullscreenElement) await document.documentElement.requestFullscreen?.()
      if (!next && document.fullscreenElement) await document.exitFullscreen?.()
    } catch {
      /* fullscreen is optional */
    }
    textRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement && document.documentElement.classList.contains('studio-focusing')) {
        document.documentElement.classList.remove('studio-focusing')
        setFocusMode(false)
        setFocusAtlas(false)
      }
    }
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        writeLocalNow()
        saveRef.current()
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        toggleAtlas() // Fase 9: the Atlas, only when the writer asks (in focus mode too)
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        setVerseMargin((on) => !on) // P3: the count at the margin, only when the writer asks
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        toggleFocus()
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'h')) {
        e.preventDefault()
        setFindOpen({ replace: e.key.toLowerCase() === 'h', at: Date.now() })
      } else if (e.key === 'Escape' && document.documentElement.classList.contains('studio-focusing') && !document.fullscreenElement) {
        toggleFocus(false)
      }
    }
    document.addEventListener('fullscreenchange', onFs)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('fullscreenchange', onFs)
      window.removeEventListener('keydown', onKey)
      document.documentElement.classList.remove('studio-focusing')
    }
  }, [toggleFocus, writeLocalNow, toggleAtlas])

  // ── letters sent from this draft (Tertulia) ────────────────────────────
  const loadSentLetters = useCallback(() => {
    if (!social || !idRef.current) return
    lettersApi
      .byWriting(idRef.current)
      .then(setSentLetters)
      .catch(() => setSentLetters([]))
  }, [social])
  useEffect(() => {
    if (panelOpen) loadSentLetters()
  }, [panelOpen, loadSentLetters])
  const flushForLetter = useCallback(async () => {
    writeLocalNow()
    await saveRef.current()
  }, [writeLocalNow])

  // «Reemplazar todo»: the text as it was is kept as a version first (saved now, so the version is exact).
  const replaceEverywhere = useCallback(
    async (content, count, { quiet = false } = {}) => {
      if (idRef.current) {
        writeLocalNow()
        try {
          await saveRef.current()
          await api.post(`/studio/writings/${idRef.current}/snapshots`, { auto: true })
        } catch {
          /* the replacement still goes in: undo and the local copy cover it */
        }
      }
      update({ content })
      if (!quiet) toast(findCopy.replacedAll(count))
    },
    [update, writeLocalNow, toast],
  )

  // ── typing ──────────────────────────────────────────────────────────────
  const stepHistory = (back) => {
    const el = textRef.current
    const d = docRef.current
    if (!el || !d) return
    const to = back ? history.current.undo(d.content, el.selectionStart) : history.current.redo(d.content, el.selectionStart)
    if (!to) return
    const next = { ...d, content: to.content }
    docRef.current = next
    setDoc(next)
    setSave((s) => (s.status === 'conflict' ? s : { ...s, status: 'dirty' }))
    writeLocalSoon()
    schedule()
    requestAnimationFrame(() => {
      const t = textRef.current
      if (!t) return
      const at = Math.min(to.caret ?? 0, to.content.length)
      t.setSelectionRange(at, at)
      refreshCaret({ follow: true })
    })
  }

  const playKey = (e) => {
    setTyping(true)
    clearTimeout(timers.current.typing)
    timers.current.typing = setTimeout(() => setTyping(false), 1800)
    if (!prefsRef.current.sound || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    if (e.key === 'Enter') typewriter.carriageReturn()
    else if (e.key === 'Backspace' || e.key === 'Delete') typewriter.backspace()
    else if (e.key === ' ') typewriter.space()
    else if (e.key.length === 1) typewriter.key()
  }

  // The same writing, typewriter or formatted. Going back keeps the text and a version with the format.
  const setFormatted = async (on) => {
    const { hasFormat } = await import('../../lib/richDoc')
    const d = docRef.current
    if (!d) return
    setPrefs({ format: on })
    if (on) {
      update({ contentRich: JSON.stringify(fromPlain(d.content)) })
      setSheetKey((k) => k + 1)
    } else if (hasFormat(d.contentRich)) setConfirmPlain(true)
    else update({ contentRich: null })
  }
  const dropFormat = async () => {
    setConfirmPlain(false)
    if (idRef.current) {
      writeLocalNow()
      try {
        await saveRef.current()
        await api.post(`/studio/writings/${idRef.current}/snapshots`, { auto: true })
      } catch {
        toast(versionsCopy.failed, { tone: 'error' })
        return // without the version to go back to, the format stays
      }
    }
    update({ contentRich: null })
  }

  const sheetMarks = useMemo(() => {
    const found = proofOpen && proofFound && proofFound.at === doc?.content ? [...proofFound.data.errors, ...proofFound.data.style] : []
    const mentions = atlasShown ? mentionSheetMarks(mentionMarks, doc?.content?.length || 0) : []
    return [...found.map((f) => ({ start: f.start, end: f.end, className: f.kind === 'style' ? 'proof-mark-style' : 'proof-mark-error' })), ...findMarks, ...mentions]
  }, [doc?.content, proofOpen, proofFound, findMarks, atlasShown, mentionMarks])

  const onKeyDown = (e) => {
    const mod = e.ctrlKey || e.metaKey
    const k = e.key.toLowerCase()
    if (mod && !e.altKey && (k === 'z' || k === 'y')) {
      e.preventDefault() // ours, not the browser's: it also undoes what the app changed (pictures, corrections, replacements)
      stepHistory(k === 'z' && !e.shiftKey)
      return
    }
    if (e.key === 'Backspace' && !e.ctrlKey && !e.metaKey && !e.altKey && e.currentTarget.selectionStart === e.currentTarget.selectionEnd) {
      const c = docRef.current?.content || ''
      if (c.includes('[[') && backspaceWouldBreak(c, e.currentTarget.selectionStart)) {
        e.preventDefault()
        return
      }
    }
    setTyping(true)
    clearTimeout(timers.current.typing)
    timers.current.typing = setTimeout(() => setTyping(false), 1800)
    if (!prefsRef.current.sound || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    if (e.key === 'Enter') typewriter.carriageReturn()
    else if (e.key === 'Backspace' || e.key === 'Delete') typewriter.backspace()
    else if (e.key === ' ') typewriter.space()
    else if (e.key.length === 1) {
      typewriter.key()
      const el = e.currentTarget
      const col = el.selectionStart - (el.value.lastIndexOf('\n', el.selectionStart - 1) + 1)
      if (col === 58) typewriter.bell()
    }
  }

  const download = () => {
    const d = docRef.current
    const name = (d.title || 'escrito').replace(/[\\/:*?"<>|]+/g, '').slice(0, 80) || 'escrito'
    const blob = new Blob([`${d.title ? `${d.title}\n\n` : ''}${textForFile(d.content)}\n`], { type: 'text/plain;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${name}.txt`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  // ── states ──────────────────────────────────────────────────────────────
  if (phase === 'missing' || phase === 'error') {
    return (
      <div className="grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <p className="kicker mb-3">Writer's Studio</p>
          <h1 className="font-display text-4xl">{phase === 'missing' ? 'Este escrito ya no está aquí' : 'No pudimos abrir el escrito'}</h1>
          <p className="mt-3 text-ink-2">{phase === 'missing' ? 'Puede que lo hayas eliminado.' : `Comprueba que el servidor de ${brand.name} está en marcha.`}</p>
          <Link to="/estudio" className="btn btn-primary mt-6">
            Volver al estudio
          </Link>
        </div>
      </div>
    )
  }

  const isNew = !idRef.current
  const hideChrome = focusMode
  // The Atlas in two bands: on a wide screen the sheet narrows to make room (never covered); on a narrow one, one panel
  const atlasVisible = atlasShown && doc && idRef.current ? visibleSides(atlasSides, wideScreen) : { left: null, right: null }
  const atlasRoom = room(atlasVisible, wideScreen)
  const sheetRoom = sheetStyle(atlasVisible, wideScreen)
  const closeAtlasSide = (side) => {
    const next = setSide(atlasSides, side, null)
    if (!wideScreen || (!next.left && !next.right)) {
      if (focusMode) setFocusAtlas(false)
      else setAtlasOpen(false)
      setMentionMarks(null)
      textRef.current?.focus()
      return
    }
    setAtlasSides(next)
  }
  const lastWritten = meta.lastWrittenAt

  return (
    <div className={`studio-root min-h-dvh ${focusMode ? 'studio-focus' : ''}`}>
      {/* deeper shadow around the sheet while focusing */}
      <div
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-700"
        style={{ opacity: focusMode ? 1 : 0, background: 'radial-gradient(70% 80% at 50% 40%, transparent 35%, rgba(5,3,2,0.7))' }}
        aria-hidden="true"
      />

      {/* Top bar */}
      <header className={`studio-chrome studio-top fixed inset-x-0 top-0 z-30 ${hideChrome ? '' : 'max-md:border-b max-md:border-line max-md:bg-bg/90 max-md:backdrop-blur-md md:bg-gradient-to-b md:from-bg md:via-bg/85 md:to-transparent'}`}>
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-3 sm:px-6">
          <Link to={inBook ? `/estudio/libro/${inBook}` : '/estudio'} className="btn btn-ghost btn-sm" aria-label={inBook ? bookCopy.backToIndex : 'Volver al estudio'}>
            <ArrowLeft size={16} /> <span className="hidden sm:inline">{inBook ? bookCopy.backToBook : 'Estudio'}</span>
          </Link>
          <div className="mx-auto hidden min-w-0 px-2 sm:block">
            <SaveBadge state={save} isNew={isNew} />
          </div>
          <div className="mx-auto sm:hidden" />
          <button className={`btn btn-ghost btn-icon btn-sm ${findOpen ? 'bg-surface-2' : ''}`} onClick={() => setFindOpen(findOpen ? null : { replace: false, at: Date.now() })} disabled={!doc} aria-expanded={!!findOpen} aria-label={findCopy.open} title={`${findCopy.open} (Ctrl+F)`}>
            <Search size={16} />
          </button>
          <button className={`btn btn-ghost btn-icon btn-sm ${atlasShown ? 'bg-surface-2' : ''}`} onClick={toggleAtlas} disabled={!doc} aria-expanded={atlasShown} aria-label="Atlas de este libro" title="Atlas (Ctrl+Mayús+A)">
            <Compass size={16} />
          </button>
          <button
            className={`btn btn-sm ${proofOpen ? 'bg-surface-2' : ''}`}
            onClick={() => {
              setProofOpen(!proofOpen)
              setPanelOpen(false)
            }}
            aria-expanded={proofOpen}
            aria-label={proofCopy.openLabel}
            disabled={!doc}
          >
            <SpellCheck size={15} /> <span className="hidden sm:inline">{proofCopy.open}</span>
          </button>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={() => toggleFocus()} aria-label={focusMode ? 'Salir del modo enfoque' : 'Modo enfoque sin distracciones'} title="Modo enfoque (Ctrl+Mayús+F)">
            {focusMode ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button className={`btn btn-sm ${panelOpen ? 'bg-surface-2' : ''}`} onClick={() => (setPanelOpen(!panelOpen), setProofOpen(false))} aria-expanded={panelOpen}>
            <PanelRight size={15} /> <span className="hidden sm:inline">Detalles</span>
          </button>
          <div className="relative">
            <button className={`btn btn-ghost btn-sm ${moreOpen ? 'bg-surface-2' : ''}`} style={{ minHeight: 44 }} onClick={() => setMoreOpen(!moreOpen)} aria-expanded={moreOpen} aria-haspopup="menu" aria-label="Más opciones del escrito" title="Más">
              <Ellipsis size={16} /> <span className="hidden sm:inline">Más</span>
            </button>
            <Popover open={moreOpen} onClose={() => setMoreOpen(false)} align="right" className="w-64 p-2">
              <div role="menu" aria-label="Más opciones del escrito">
                <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2 disabled:opacity-40" onClick={() => (setMoreOpen(false), setSettingsOpen(true))}>
                  <SlidersHorizontal size={16} /> Ajustes de escritura
                </button>
                <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2 disabled:opacity-40" aria-pressed={prefs.sound} onClick={() => setPrefs({ sound: !prefs.sound })}>
                  {prefs.sound ? <Volume2 size={16} className="text-accent" /> : <VolumeX size={16} />} Sonido de máquina: {prefs.sound ? 'activado' : 'desactivado'}
                </button>
                {!hideChrome && doc && (
                  <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2 disabled:opacity-40" disabled={!online} title={online ? mediaCopy.insertAria : mediaCopy.offline} onClick={() => (setMoreOpen(false), setInsertMenu(true))}>
                    <Paperclip size={16} /> {mediaCopy.insert}
                  </button>
                )}
                {doc?.contentRich && !hideChrome && (
                  <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2 disabled:opacity-40" aria-pressed={toolsPinned} onClick={() => setToolsPinned(!toolsPinned)}>
                    <Type size={16} className={toolsPinned ? 'text-accent' : ''} /> {richCopy.tools}
                  </button>
                )}
                <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2 disabled:opacity-40" aria-expanded={anthologyOpen} onClick={() => (setMoreOpen(false), setAnthologyOpen(!anthologyOpen))}>
                  <MoonStar size={16} /> Antología de poesía
                </button>
                <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2 disabled:opacity-40" disabled={!doc} onClick={() => (setMoreOpen(false), setVersionsOpen(true))}>
                  <History size={16} /> {versionsCopy.open}
                </button>
                <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2 disabled:opacity-40" aria-expanded={refOpen} onClick={() => (setMoreOpen(false), setRefOpen(!refOpen))}>
                  <Columns2 size={16} /> {referenceCopy.open}
                </button>
                {social && !letterMode && (
                  <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2 disabled:opacity-40" disabled={isNew || phase !== 'ready'} title={isNew ? 'Escribe algo primero: se publica un escrito guardado' : 'Publicar este escrito en la Tertulia'} onClick={() => (setMoreOpen(false), setPublishOpen(true))}>
                    <Megaphone size={16} /> {publishCopy.action}
                  </button>
                )}
                {social && (
                  <button role="menuitem" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2 disabled:opacity-40" disabled={isNew || phase !== 'ready'} title={isNew ? 'Escribe algo primero: la carta sale de un borrador guardado' : 'Enviar este escrito como carta a tus amigos'} onClick={() => (setMoreOpen(false), setLetterOpen(true))}>
                    <Mail size={16} /> Enviar carta
                  </button>
                )}
              </div>
            </Popover>
            <Popover open={settingsOpen} onClose={() => setSettingsOpen(false)} align="right" className="w-72 p-2">
              <p className="kicker px-3 pt-1 pb-2">Tamaño de la letra</p>
              <div className="mb-2 grid grid-cols-5 gap-1 px-2">
                {Object.entries(SIZES).map(([k, px]) => (
                  <button key={k} onClick={() => setPrefs({ size: k })} className={`rounded-lg py-1.5 font-mono transition ${prefs.size === k ? 'bg-ink text-bg' : 'hover:bg-surface-2'}`} style={{ fontSize: px - 4 }}>
                    Aa
                  </button>
                ))}
              </div>
              <p className="kicker px-3 pt-1 pb-2">Letra de la hoja</p>
              <div className="mb-2 grid grid-cols-3 gap-1 px-2" role="radiogroup" aria-label="Letra de la hoja">
                {Object.entries(SHEET_FONTS).map(([k, f]) => (
                  <button key={k} role="radio" aria-checked={(prefs.font || 'mono') === k} onClick={() => setPrefs({ font: k })} className={`rounded-lg py-1.5 text-[13px] transition ${(prefs.font || 'mono') === k ? 'bg-ink text-bg' : 'hover:bg-surface-2'}`} style={{ fontFamily: f.css }}>
                    {f.label}
                  </button>
                ))}
              </div>
              <p className="kicker px-3 pt-1 pb-2">Interlineado</p>
              <div className="mb-2 grid grid-cols-3 gap-1 px-2" role="radiogroup" aria-label="Interlineado">
                {Object.entries(SHEET_LINES).map(([k, l]) => (
                  <button key={k} role="radio" aria-checked={(prefs.line || 'normal') === k} onClick={() => setPrefs({ line: k })} className={`rounded-lg py-1.5 text-[13px] transition ${(prefs.line || 'normal') === k ? 'bg-ink text-bg' : 'hover:bg-surface-2'}`}>
                    {l.label}
                  </button>
                ))}
              </div>
              <Toggle label={richCopy.toggle} hint={richCopy.toggleHint} checked={!!doc?.contentRich} onChange={(v) => (setSettingsOpen(false), setFormatted(v))} />
              {doc?.contentRich && <p className="px-3 pb-1 text-xs text-ink-3">{richCopy.exportNote}</p>}
              <Toggle label="Sonido de máquina de escribir" hint="Teclas, retorno de carro y campanilla." checked={prefs.sound} onChange={(v) => setPrefs({ sound: v })} />
              <Toggle label="Línea guía" hint="Resalta suavemente la línea en la que escribes." checked={prefs.guide} onChange={(v) => setPrefs({ guide: v })} />
              <Toggle label="Escribir a la altura de los ojos" hint="La página sube sola para que no escribas al borde de la pantalla." checked={prefs.eyeLevel} onChange={(v) => setPrefs({ eyeLevel: v })} />
              <Toggle label="Mostrar contadores" hint="Palabras, caracteres y tiempo de lectura." checked={prefs.counters} onChange={(v) => setPrefs({ counters: v })} />
            </Popover>
            <Popover open={insertMenu} onClose={() => setInsertMenu(false)} align="right" className="w-60 p-2">
                {!online && <p className="px-3 py-2 text-xs text-ink-2">{mediaCopy.offline}</p>}
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2 disabled:opacity-40"
                  disabled={!online}
                  onClick={() => {
                    setInsertMenu(false)
                    setImageOpen(true)
                  }}
                >
                  <ImageIcon size={16} /> {mediaCopy.insertImage}
                </button>
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2 disabled:opacity-40"
                  disabled={!online}
                  onClick={() => {
                    setInsertMenu(false)
                    setAudioOpen(true)
                  }}
                >
                  <Music2 size={16} /> {mediaCopy.insertAudio}
                </button>
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition hover:bg-surface-2"
                  onClick={() => {
                    setInsertMenu(false)
                    insertBreak()
                  }}
                  title={mediaCopy.insertBreakHint}
                >
                  <SeparatorHorizontal size={16} /> {mediaCopy.insertBreak}
                </button>
              </Popover>
          </div>
        </div>
      </header>

      <main
        className={`atlas-room relative z-10 max-w-[880px] px-2 pt-20 pb-40 sm:px-6 ${sheetRoom ? '' : 'mx-auto'} ${sheetRoom ? '' : (panelOpen || proofOpen) && !refOpen ? 'xl:-translate-x-[170px]' : refOpen && !(panelOpen || proofOpen) ? 'xl:translate-x-[170px]' : ''}`}
        style={sheetRoom}
        data-atlas-room={sheetRoom ? `${atlasRoom.left}-${atlasRoom.right}` : undefined}
      >
        <AnimatePresence>
          {notice && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className={`studio-chrome mb-4 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 text-sm ${notice.kind === 'conflict' ? 'border-[var(--ember)]/50 bg-[var(--ember)]/10' : 'border-accent/40 bg-accent-soft'}`}
            >
              <TriangleAlert size={16} className={notice.kind === 'conflict' ? 'text-[var(--ember)]' : 'text-accent'} />
              {notice.kind === 'restored' ? (
                <>
                  <span className="flex-1">Recuperamos lo que escribiste{notice.at ? ` ${relativeTime(new Date(notice.at).toISOString())}` : ''} y no llegó a guardarse. Ya está a salvo.</span>
                  {notice.server && (
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        docRef.current = { ...notice.server }
                        setDoc(docRef.current)
                        drafts.clear(idRef.current)
                        clearTimeout(timers.current.debounce)
                        setSave({ status: 'saved', at: null })
                        setNotice(null)
                      }}
                    >
                      Descartar y usar la versión guardada
                    </button>
                  )}
                  <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
                    <X size={14} />
                  </button>
                </>
              ) : (
                <>
                  <span className="flex-1">Este escrito se modificó en otra ventana mientras escribías. Tu texto sigue aquí; elige qué versión conservar.</span>
                  <button className="btn btn-sm" onClick={download}>
                    <Download size={13} /> Descargar la mía
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      const w = notice.server
                      if (!w) return
                      versionRef.current = w.version
                      sentRef.current = pick(w)
                      docRef.current = pick(w)
                      setDoc(docRef.current)
                      drafts.clear(idRef.current)
                      setSave({ status: 'saved', at: null })
                      setNotice(null)
                    }}
                  >
                    Usar la otra
                  </button>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setNotice(null)
                      setSave((s) => ({ ...s, status: 'dirty' }))
                      performSave({ force: true })
                    }}
                  >
                    Conservar la mía
                  </button>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {away && !notice && (
          <div className="studio-chrome mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-accent/40 bg-accent-soft px-4 py-3 text-sm" role="status">
            <Info size={16} className="text-accent" />
            <span className="flex-1">{away.trashed ? awayCopy.trashed : awayCopy.changed}</span>
            {away.trashed ? (
              <button className="btn btn-primary btn-sm" onClick={bringBack}>
                {awayCopy.back}
              </button>
            ) : (
              <>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    ignoredAway.current = away.version
                    setAway(null)
                  }}
                >
                  {awayCopy.later}
                </button>
                <button className="btn btn-primary btn-sm" onClick={bringChanges}>
                  {awayCopy.load}
                </button>
              </>
            )}
          </div>
        )}

        {inBook && <BookStrip bookId={inBook} writingId={idRef.current} />}

        {phase === 'ready' && booksNow && (() => {
          // The same text lives in more than one book: say where, before anyone edits it.
          const own = booksNow.find((x) => x.own)
          const guestHere = inBook && booksNow.some((x) => x.id === inBook && x.guest)
          if (!guestHere && booksNow.length < 2) return null
          return (
            <div className="studio-chrome bk-guest" role="note">
              <Info size={16} className="mt-0.5 shrink-0 text-dusk" aria-hidden="true" />
              <span>
                {guestHere ? bookCopy.guestBandHere(own?.name) : bookCopy.guestBandMany(booksNow.map((x) => x.name))} {bookCopy.guestBandNote}
              </span>
            </div>
          )
        })()}

        {letterMode && phase === 'ready' && (
          <div className="studio-chrome mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface/80 px-4 py-3 text-sm">
            <Mail size={16} className="text-accent" />
            <span className="min-w-0 flex-1">
              {replyTo ? 'Estás respondiendo a una carta.' : 'Estás escribiendo una carta.'} Se guarda sola como borrador en tu estudio y solo sale cuando la selles.
            </span>
            <button className="btn btn-primary btn-sm" onClick={() => setLetterOpen(true)} disabled={isNew}>
              Enviar carta
            </button>
          </div>
        )}

        {phase === 'loading' || !doc ? (
          <div className="mt-10">
            <div className="platen mx-6 sm:mx-12" />
            <div className="manuscript typewriter-sheet -mt-3 h-[70vh] rounded-b-[4px] opacity-80" />
          </div>
        ) : (
          <>
            {/* The platen the sheet comes out of */}
            <div className="platen relative z-20 mx-5 sm:mx-12" aria-hidden="true" />
            <motion.div
              initial={{ y: -40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.7, ease: [0.2, 0.75, 0.2, 1] }}
              className="manuscript typewriter-sheet relative z-10 -mt-3 rounded-b-[4px] px-5 pt-14 pb-[40vh] sm:px-14 md:px-20"
              onClick={(e) => {
                if (e.target === e.currentTarget) textRef.current?.focus()
              }}
            >
              <input
                ref={titleRef}
                value={doc.title}
                onChange={(e) => update({ title: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    textRef.current?.focus()
                  }
                }}
                placeholder="SIN TÍTULO"
                maxLength={300}
                className="typewriter-input text-center text-[clamp(19px,2.6vw,26px)] font-bold tracking-[0.12em] uppercase"
                aria-label="Título del escrito"
              />
              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                <div className="relative">
                  <button onClick={() => setCatOpen(!catOpen)} className="transition hover:scale-105" aria-label="Elegir libro" aria-expanded={catOpen}>
                    {category ? <CategoryStamp category={category} className="!text-[11.5px]" /> : <span className="stamp text-[var(--typed)]/60">Suelto · elegir libro</span>}
                  </button>
                  <Popover open={catOpen} onClose={() => setCatOpen(false)} align="center" className="w-64">
                    <CategoryList
                      categories={categories}
                      value={doc.categoryId ?? null}
                      allowNone
                      onCreate={(name) => createCategory(name)}
                      onChange={(id) => {
                        update({ categoryId: id })
                        rememberCategory(id)
                        setCatOpen(false)
                      }}
                    />
                  </Popover>
                </div>
                <span className="typed text-[12px] opacity-60">{longDate(meta.createdAt || new Date().toISOString())}</span>
              </div>
              {meta.inspiration && (
                <p className="typed mt-3 text-center text-[12px] opacity-70">
                  {meta.inspiration.kind === 'reflection' ? 'Reflexión sobre ' : 'Inspirado en '}
                  <Link to={`/poesia/poema/${encodeURIComponent(meta.inspiration.poemId)}`} className="underline decoration-dotted underline-offset-4 hover:opacity-100">
                    «{meta.inspiration.title}»{meta.inspiration.author ? `, de ${meta.inspiration.author}` : ''}
                  </Link>
                </p>
              )}
              <div className="typed mx-auto mt-6 mb-10 h-px w-24 bg-current opacity-25" />

              <div className="relative" data-sheet-anchor>
                {prefs.guide && guideTop !== null && (
                  <div className="line-guide" style={{ top: guideTop, height: lineHeightPx, opacity: typing || !focusMode ? 1 : 0.6 }} aria-hidden="true" />
                )}
                {doc.contentRich ? (
                  <Suspense fallback={<div className="min-h-[45vh]" />}>
                    <RichSheet
                      key={sheetKey}
                      handle={attachSheet}
                      content={doc.content}
                      rich={doc.contentRich}
                      onChange={(patch) => {
                        update(patch)
                        refreshCaret({ follow: true })
                      }}
                      onSelect={() => {
                        refreshCaret()
                        writeLocalSoon()
                      }}
                      onKeyDown={playKey}
                      marks={sheetMarks}
                      spellCheck={!proofOpen}
                      pinned={toolsPinned}
                      hideTools={hideChrome}
                      style={{ fontSize, lineHeight: lineValue, fontFamily: sheetFont }}
                      audios={audios}
                      audiosLoaded={audiosLoaded && online}
                      placeholder="Empieza a escribir. Todo se guarda solo, palabra a palabra."
                    />
                  </Suspense>
                ) : (
                <textarea
                  ref={textRef}
                  value={doc.content}
                  onChange={(e) => {
                    update({ content: e.target.value }, { typing: true })
                    refreshCaret({ follow: true })
                  }}
                  onKeyDown={onKeyDown}
                  onSelect={(e) => {
                    const el = e.currentTarget
                    const c = docRef.current?.content || ''
                    if (c.includes('[[') && el.selectionStart === el.selectionEnd) {
                      const to = caretEscape(c, el.selectionStart, caretRef.current.caret)
                      if (to != null) el.setSelectionRange(to, to)
                    }
                    refreshCaret()
                    writeLocalSoon()
                  }}
                  onFocus={() => refreshCaret()}
                  placeholder="Empieza a escribir. Todo se guarda solo, palabra a palabra."
                  spellCheck={!proofOpen}
                  className="typewriter-input autosize relative min-h-[45vh]"
                  style={{ fontSize, lineHeight: lineValue, fontFamily: sheetFont }}
                  aria-label="Texto del escrito"
                  rows={8}
                />
                )}
                <FindBar
                  open={!!findOpen}
                  withReplace={findOpen?.replace}
                  key={findOpen?.at || 0}
                  onClose={() => {
                    setFindOpen(null)
                    textRef.current?.focus({ preventScroll: true })
                  }}
                  text={doc.content}
                  textRef={textRef}
                  measure={measureCaret}
                  bookId={inBook}
                  writingId={idRef.current}
                  flush={flushForLetter}
                  onEdit={(content) => update({ content })}
                  onReplaceAll={replaceEverywhere}
                  onMarks={doc.contentRich ? setFindMarks : undefined}
                />
                {!doc.contentRich && proofOpen && proofFound && proofFound.at === doc.content && <ProofMarks textRef={textRef} text={doc.content} findings={proofFound.data} />}
                {!doc.contentRich && verseMargin && <VerseMargin textRef={textRef} text={doc.content} />}
                {!doc.contentRich && atlasShown && mentionMarks && <MentionMarks textRef={textRef} text={doc.content} mentions={mentionMarks} />}
                {!doc.contentRich && doc.content.includes('[[') && (
                  <MediaBlocks content={doc.content} textRef={textRef} measure={measureCaret} lineHeightPx={lineHeightPx} audios={audios} audiosLoaded={audiosLoaded && online} onRelabel={relabel} onRemove={removeMedia} />
                )}
              </div>
            </motion.div>
          </>
        )}
      </main>

      <InsertImageDialog open={imageOpen} onClose={() => setImageOpen(false)} onInsert={(img, caption) => insertMedia('imagen', img.token, caption)} />
      <AudioDialog
        open={audioOpen}
        onClose={() => setAudioOpen(false)}
        onInsert={(audio, title) => {
          setAudios((m) => ({ ...m, [audio.token]: audio }))
          insertMedia('audio', audio.token, title)
        }}
      />

      {anthologyOpen && (
        <Suspense fallback={null}>
          <AnthologyPanel open={!hideChrome} onClose={() => setAnthologyOpen(false)} />
        </Suspense>
      )}

      {/* Status line, typed at the bottom like a page footer */}
      {doc && (
        <footer className={`studio-chrome pointer-events-none fixed inset-x-0 bottom-3 z-30 flex justify-center px-3 transition-transform duration-500 ${(panelOpen || proofOpen) && !refOpen ? 'xl:-translate-x-[170px]' : refOpen && !(panelOpen || proofOpen) ? 'xl:translate-x-[170px]' : ''}`}>
          <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full border border-line bg-bg/85 px-4 py-2 font-mono text-[11.5px] text-ink-2 shadow-[var(--shadow-pop)] backdrop-blur">
            {prefs.counters && (
              <>
                <span>{stats.words.toLocaleString('es-ES')} palabras</span>
                <span className="text-ink-3">·</span>
                <span>{stats.chars.toLocaleString('es-ES')} caracteres</span>
                <span className="text-ink-3">·</span>
                <span>{stats.minutes ? `${stats.minutes} min de lectura` : 'sin leer aún'}</span>
                {lastWritten && (
                  <>
                    <span className="hidden text-ink-3 sm:inline">·</span>
                    <span className="hidden sm:inline">última escritura {relativeTime(lastWritten)}</span>
                  </>
                )}
                <span className="text-ink-3">·</span>
              </>
            )}
            <SaveBadge state={save} isNew={isNew} />
          </div>
        </footer>
      )}

      <ProofPanel
        open={proofOpen && !!doc}
        onClose={() => {
          setProofOpen(false)
          textRef.current?.focus()
        }}
        text={doc?.content || ''}
        writingId={idRef.current}
        poetry={poetry}
        caret={cursor}
        selectionEnd={cursorEnd}
        onFindings={(data, at) => setProofFound(data ? { data, at } : null)}
        onApply={(next) => {
          if (!keptBeforeReview.current && idRef.current) {
            keptBeforeReview.current = true
            api.post(`/studio/writings/${idRef.current}/snapshots`, { auto: true }).catch(() => {}) // the server still has the text from before
          }
          update({ content: next })
        }}
        onFocusLine={(line) => {
          const el = textRef.current
          if (!el) return
          const lines = (doc?.content || '').split('\n')
          const start = lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0)
          el.focus()
          el.setSelectionRange(start, start + (lines[line] || '').length)
          refreshCaret()
        }}
        onFocusRange={(start, end) => {
          const el = textRef.current
          if (!el) return
          el.focus()
          el.setSelectionRange(start, end)
          const top = measureCaret(el, start)
          window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY + top - window.innerHeight / 3), behavior: 'auto' })
          refreshCaret()
        }}
      />

      {versionsOpen && (
        <VersionsDialog
          open
          onClose={() => setVersionsOpen(false)}
          writingId={idRef.current}
          text={doc?.content || ''}
          flush={async () => {
            await performSave()
          }}
          onRestore={(content, contentRich) => update({ content, ...(contentRich ? { contentRich } : {}) })}
        />
      )}
      {refOpen && <ReferencePanel bookId={inBook} writingId={idRef.current} onClose={() => setRefOpen(false)} />}
      {['left', 'right'].filter((side) => atlasVisible[side]).map((side) => (
            <AtlasDrawer
              key={side}
              side={side}
              tab={atlasVisible[side]}
              onTab={(t) => setAtlasSides((x) => setSide(x, side, t))}
              primary={side === (atlasVisible.right ? 'right' : 'left')}
              docked={wideScreen}
              onOpenOther={wideScreen && !atlasSides[side === 'left' ? 'right' : 'left']
                ? () => setAtlasSides((x) => setSide(x, side === 'left' ? 'right' : 'left', SIDE_TABS.find((t) => t !== atlasVisible[side])))
                : null}
              bookId={inBook || doc.categoryId}
              writingId={idRef.current}
              highlight={!!mentionMarks}
              onHighlight={(on, list) => setMentionMarks(on ? list : null)}
              selection={atlasSel}
              beforeCode={async () => {
                writeLocalNow()
                await saveRef.current?.() // what is coded must be in the saved text (anchors point at it)
              }}
              onClose={() => closeAtlasSide(side)}
              onSelectRange={(start, end) => {
                const el = textRef.current
                if (!el) return
                el.focus()
                el.setSelectionRange(start, end)
                const top = measureCaret(el, start)
                window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY + top - window.innerHeight / 3), behavior: 'auto' })
                refreshCaret()
              }}
              onJump={(writingId, start, end) => {
                saveReturn({ writingId: idRef.current, caret: caretRef.current.caret, scroll: window.scrollY, path: window.location.pathname })
                writeLocalNow()
                saveRef.current()
                navigate(`${inBook ? `/estudio/libro/${inBook}/escrito` : '/estudio/escrito'}/${writingId}?cita=${start}-${end}`)
              }}
            />
      ))}
      {doc && readReturn() && Number(readReturn().writingId) !== Number(idRef.current) && !focusMode && (
        <button type="button" className="btn btn-sm studio-chrome atlas-return" onClick={() => navigate(`${readReturn().path}?volver=1`)}>
          Volver a donde escribías
        </button>
      )}

      {/* Details panel */}
      <AnimatePresence>
        {panelOpen && doc && (
          <motion.aside
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            className="studio-chrome fixed inset-x-0 bottom-0 z-40 max-h-[82dvh] overflow-y-auto rounded-t-[26px] border border-line bg-surface p-5 shadow-[var(--shadow-pop)] md:inset-x-auto md:top-20 md:right-4 md:bottom-4 md:max-h-none md:w-[340px] md:rounded-[26px]"
            aria-label="Detalles del escrito"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-2xl">Detalles</h2>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setPanelOpen(false)} aria-label="Cerrar detalles">
                <X size={16} />
              </button>
            </div>

            <p className="kicker mb-2">Portada</p>
            <div className="flex gap-4">
              <div className="w-28 shrink-0">
                <WritingCover writing={{ ...doc, cover }} category={category} />
              </div>
              <div className="flex flex-col justify-center gap-2">
                <button className="btn btn-sm" onClick={() => setCoverOpen(true)} disabled={isNew}>
                  <ImageIcon size={13} /> {cover ? 'Cambiar' : 'Añadir imagen'}
                </button>
                {cover && (
                  <button
                    className="btn btn-sm btn-ghost text-ink-3"
                    onClick={() => {
                      setCover(null)
                      update({ coverImageId: null })
                    }}
                  >
                    Quitar imagen
                  </button>
                )}
                {isNew && <p className="text-xs text-ink-3">Escribe algo primero y podrás añadir una portada.</p>}
              </div>
            </div>

            <p className="kicker mt-6 mb-2">Libro</p>
            <div className="rounded-2xl border border-line p-1">
              <CategoryList
                categories={categories}
                value={doc.categoryId ?? null}
                allowNone
                onCreate={(name) => createCategory(name)}
                onChange={(id) => {
                  update({ categoryId: id })
                  rememberCategory(id)
                }}
              />
            </div>

            <label className="mt-6 block">
              <span className="kicker mb-2 block">Descripción (opcional)</span>
              <textarea
                className="field min-h-24 font-serif text-[15px]"
                maxLength={600}
                placeholder="Unas líneas para recordar de qué va…"
                value={doc.description}
                onChange={(e) => update({ description: e.target.value })}
              />
            </label>

            <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="kicker !text-[10px]">Palabras</dt>
                <dd>{stats.words.toLocaleString('es-ES')}</dd>
              </div>
              <div>
                <dt className="kicker !text-[10px]">Caracteres</dt>
                <dd>
                  {stats.chars.toLocaleString('es-ES')} <span className="text-ink-3">({stats.charsNoSpaces.toLocaleString('es-ES')} sin espacios)</span>
                </dd>
              </div>
              <div>
                <dt className="kicker !text-[10px]">Lectura</dt>
                <dd>{stats.minutes ? `~${stats.minutes} min` : '—'}</dd>
              </div>
              <div>
                <dt className="kicker !text-[10px]">Creado</dt>
                <dd>{meta.createdAt ? longDate(meta.createdAt) : 'Aún sin guardar'}</dd>
              </div>
              <div>
                <dt className="kicker !text-[10px]">Modificado</dt>
                <dd>{meta.updatedAt ? relativeTime(meta.updatedAt) : '—'}</dd>
              </div>
              <div>
                <dt className="kicker !text-[10px]">Última escritura</dt>
                <dd>{meta.lastWrittenAt ? relativeTime(meta.lastWrittenAt) : '—'}</dd>
              </div>
            </dl>

            {social && !isNew && (
              <div className="mt-6 border-t border-line pt-5">
                <p className="kicker mb-2">Enviado como carta</p>
                {sentLetters === null ? (
                  <p className="text-xs text-ink-3">Consultando…</p>
                ) : sentLetters.length ? (
                  <ul className="space-y-1.5 text-sm">
                    {sentLetters.map((l) => (
                      <li key={l.id}>
                        <Link to={`/tertulia/cartas/${l.id}`} className="hover:underline">
                          A {l.to.join(', ') || 'alguien que ya no está'}
                        </Link>{' '}
                        <span className="text-xs text-ink-3">· {when(l.sentAt)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-ink-3">Todavía no lo has enviado. Las cartas enviadas no cambian aunque sigas editando este borrador.</p>
                )}
                <button className="btn btn-sm mt-3" onClick={() => setLetterOpen(true)}>
                  <Mail size={13} /> Enviar como carta
                </button>
              </div>
            )}

            <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-5">
              <button className="btn btn-sm" onClick={download}>
                <Download size={13} /> Descargar .txt
              </button>
              <button className="btn btn-sm" onClick={() => setPdfOpen(true)}>
                <Download size={13} /> Descargar PDF
              </button>
              {!isNew && (
                <button className="btn btn-sm btn-ghost text-[var(--ember)]" onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={13} /> Eliminar escrito
                </button>
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {social && publishOpen && (
        <Suspense fallback={null}>
          <PublishDialog open={publishOpen} onClose={() => setPublishOpen(false)} writingId={idRef.current} flush={flushForLetter} />
        </Suspense>
      )}

      {social && letterOpen && (
        <Suspense fallback={null}>
          <SendLetterDialog
            open={letterOpen}
            onClose={() => setLetterOpen(false)}
            writingId={idRef.current}
            getDoc={() => docRef.current}
            flush={flushForLetter}
            preselect={letterTo ? [letterTo] : []}
            replyTo={replyTo}
            senderName={senderName}
            onSent={loadSentLetters}
          />
        </Suspense>
      )}
      <CoverPicker
        open={coverOpen}
        onClose={() => setCoverOpen(false)}
        writing={doc ? { ...doc, cover } : null}
        category={category}
        onSelect={async (img) => {
          setCover(img || null)
          update({ coverImageId: img ? img.id : null })
          writeLocalNow()
          await saveRef.current()
        }}
      />
      <ConfirmDialog open={confirmPlain} onClose={() => setConfirmPlain(false)} title={richCopy.offTitle} message={richCopy.offMessage} confirmLabel={richCopy.offConfirm} onConfirm={dropFormat} />
      <PdfDialog open={pdfOpen} onClose={() => setPdfOpen(false)} getDoc={() => docRef.current} author={senderName} />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="¿Eliminar este escrito?"
        message={studioCopy.deleteMessage((doc?.title || '').trim() || 'Este escrito', booksOfThis || [])}
        confirmLabel="Eliminar escrito"
        danger
        onConfirm={async () => {
          const id = idRef.current
          deletedRef.current = true
          clearTimeout(timers.current.debounce)
          clearTimeout(timers.current.max)
          clearTimeout(timers.current.local)
          drafts.clear(id)
          navigate('/estudio')
          await removeWriting(id)
        }}
      />
    </div>
  )
}
