import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, BookOpen, Check, CloudOff, LayoutGrid, Library, List, PanelLeftOpen, PanelRightOpen, RotateCcw } from 'lucide-react'
import { Spinner } from '../../ui/Bits'
import { Dialog } from '../../ui/Dialog'
import CoverPicker from '../CoverPicker'
import BookLook from '../BookLook'
import FichaPanel from './FichaPanel'
import OutlineTree from './OutlineTree'
import OutlineBoard from './OutlineBoard'
import PreviewPane from './PreviewPane'
import Preliminaries from './Preliminaries'
import { DesignBand, ProgressBand } from './Bands'
import PublishMenu from './PublishMenu'
import LibraryDialog from './LibraryDialog'
import PrintDialog from './PrintDialog'
import { useBookAtlas } from '../../atlas/WorkshopAtlas'
import { BookMeta, Editions, Notebook, Progress } from './BookData'
import { WORK_TYPES } from '../../../lib/workTypes'
import { resolveDesign } from '../../../lib/print/design'
import { useBookStructure } from '../../../hooks/useBookStructure'
import { useStudio } from '../../../store/useStudio'
import { useStore } from '../../../store/useStore'
import { api } from '../../../lib/api'
import { addPiece, find, flatten, place, update, writingIds } from '../../../lib/outline'
import { treeOf } from '../../../lib/bookSaver'
import { studioBook as copy } from '../../../lib/copy'
import './workshop.css'

const PublishBookDialog = lazy(() => import('../../social/BookShareDialogs').then((m) => ({ default: m.PublishBookDialog })))
const SendBookDialog = lazy(() => import('../../social/BookShareDialogs').then((m) => ({ default: m.SendBookDialog })))

const TABS = ['outline', 'sheet', 'preview']
const remembered = (key, fallback, allowed) => {
  try {
    const v = localStorage.getItem(key)
    return allowed.includes(v) ? v : fallback
  } catch {
    return fallback
  }
}
const remember = (key, v) => {
  try {
    localStorage.setItem(key, v)
  } catch {
    /* ignore */
  }
}

function useMedia(query) {
  const get = () => globalThis.matchMedia?.(query).matches ?? false
  const [on, setOn] = useState(get)
  useEffect(() => {
    const m = globalThis.matchMedia?.(query)
    if (!m) return
    const f = () => setOn(m.matches)
    m.addEventListener('change', f)
    f()
    return () => m.removeEventListener('change', f)
  }, [query])
  return on
}

/** The first chapter a node leads to, for the preview to jump there. */
function chapterOf(tree, key) {
  const at = key && find(tree, key)
  if (!at) return null
  if (at.node.kind === 'writing') return `w${at.node.writingId}`
  const first = flatten([at.node]).find((r) => r.node.kind === 'writing')
  return first ? `w${first.node.writingId}` : null
}

function SaveState({ b }) {
  const map = {
    idle: [copy.saved, Check, 'text-ink-3'],
    dirty: [copy.dirty, null, 'text-ink-3'],
    saving: [copy.saving, null, 'text-ink-3'],
    offline: [copy.offline, CloudOff, 'text-brass'],
    conflict: [copy.changedElsewhere, null, 'text-accent'],
    error: [b.error || copy.dirty, null, 'text-ember'],
  }
  const [label, Icon, tone] = map[b.status] || map.idle
  return (
    <span className={`wk-save flex min-w-0 items-center gap-1.5 font-mono text-xs ${tone}`} role="status" aria-live="polite">
      {b.status === 'saving' ? <Spinner size={12} /> : Icon && <Icon size={13} aria-hidden="true" className="shrink-0" />}
      <span className="truncate">{label}</span>
      {b.status === 'error' && (
        <button type="button" className="btn btn-ghost btn-sm wk-touch" onClick={b.retry}>
          <RotateCcw size={13} /> {copy.retry}
        </button>
      )}
    </span>
  )
}

/** Two versions side by side: the order of the chapters on each side. */
function Outline({ tree }) {
  const rows = flatten(tree)
  return (
    <ol className="space-y-0.5 text-sm">
      {rows.map((r) => (
        <li key={r.key} style={{ paddingLeft: `${(r.depth - 1) * 0.9}rem` }} className={r.node.included === false ? 'text-ink-3 line-through' : ''}>
          {r.node.kind === 'section' ? <strong>{r.node.title || copy.untitledPart}</strong> : r.node.title || copy.untitled}
        </li>
      ))}
    </ol>
  )
}

function ConflictDialog({ b }) {
  const [show, setShow] = useState(false)
  const c = b.conflict
  if (!c) return null
  const theirs = treeOf(c.theirs)
  return (
    <Dialog
      open
      onClose={() => {}}
      title={copy.conflictTitle}
      width="max-w-2xl"
      footer={
        <div className="flex w-full flex-wrap justify-end gap-2">
          <button type="button" className="btn wk-touch mr-auto" onClick={() => setShow((s) => !s)} aria-expanded={show}>
            {show ? copy.hideChanges : copy.seeChanges}
          </button>
          <button type="button" className="btn wk-touch" onClick={() => b.resolve('theirs')}>
            {copy.keepTheirs}
          </button>
          <button type="button" className="btn btn-primary wk-touch" onClick={() => b.resolve('mine')}>
            {copy.keepMine}
          </button>
        </div>
      }
    >
      <p className="text-ink-2">{c.restored ? copy.conflictRestored : copy.conflictBody}</p>
      {show && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-line p-3">
            <p className="kicker mb-2">{copy.mineLabel}</p>
            {c.mine.form?.title && <p className="mb-2 font-display text-lg">{c.mine.form.title}</p>}
            <Outline tree={c.mine.tree} />
          </div>
          <div className="rounded-2xl border border-line p-3">
            <p className="kicker mb-2">{copy.theirsLabel}</p>
            <p className="mb-2 font-display text-lg">{c.theirs.title}</p>
            <Outline tree={theirs} />
          </div>
        </div>
      )}
    </Dialog>
  )
}

/**
 * The book's workshop. Desktop (≥1024): index on the left, the preview in the middle, the sheet on the right,
 * a design band above and a progress band below; «Ampliar vista» folds the two sides into rails. Phone: one panel at a time behind three tabs (the last one is remembered).
 */
export default function Workshop() {
  const { categoryId } = useParams()
  const bookId = Number(categoryId)
  const navigate = useNavigate()
  const social = useStore((s) => s.authRequired)
  const b = useBookStructure(bookId)
  const atlas = useBookAtlas(bookId) // Fase 9: dots per chapter and the tray's count, quietly
  const desktop = useMedia('(min-width: 1024px)')
  const [tab, setTab] = useState(() => remembered('bt-workshop-tab', 'outline', TABS))
  const [view, setView] = useState(() => remembered('bt-workshop-view', 'list', ['list', 'board']))
  const [wide, setWide] = useState(false)
  const [selectedKey, setSelectedKey] = useState(null)
  const [collapsed, setCollapsed] = useState(() => new Set())
  const [read, setRead] = useState(null)
  const [live, setLive] = useState('')
  const [share, setShare] = useState(null)
  const [coverOpen, setCoverOpen] = useState(false)
  const [lookOpen, setLookOpen] = useState(false)
  const [bringOpen, setBringOpen] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  const [design, setDesign] = useState(null) // the author's choices; null until the book has been read
  const designQueue = useRef(Promise.resolve())
  const [designSaved, setDesignSaved] = useState(0)
  const [meta, setMeta] = useState(null)
  const tabRefs = useRef({})
  const [writing, setWriting] = useState('view') // what the middle shows: the pages, or the texts edited on them
  const [reveal, setReveal] = useState(null) // a group of the sheet one of the bands asked for
  const revealGroup = (id) => {
    setWide(false)
    setReveal({ id, at: Date.now() })
  }
  const [query, setQuery] = useSearchParams()

  // «Ver en la vista del libro» from a chapter: choose it, and on a phone open the preview
  useEffect(() => {
    const wid = Number(query.get('ver'))
    if (!wid || !b.tree.length) return
    const row = flatten(b.tree).find((r) => r.node.kind === 'writing' && r.node.writingId === wid)
    if (row) {
      setSelectedKey(row.key)
      setTab('preview')
    }
    setQuery({}, { replace: true })
  }, [query, b.tree]) // eslint-disable-line react-hooks/exhaustive-deps

  // the assembled book the preview draws: after loading and after every save
  useEffect(() => {
    if (b.status === 'loading' || b.status === 'failed') return
    let on = true
    api.get(`/studio/books/${bookId}/read`).then((r) => on && (setRead(r), setDesign((d) => d ?? r.design ?? {}), setMeta((m) => m ?? r.meta ?? {}))).catch(() => {})
    return () => {
      on = false
    }
  }, [bookId, b.savedAt, designSaved, b.status === 'loading']) // eslint-disable-line react-hooks/exhaustive-deps

  const pickTab = (t) => {
    setTab(t)
    remember('bt-workshop-tab', t)
  }
  const pickView = (v) => {
    setView(v)
    remember('bt-workshop-view', v)
  }
  const onTabKey = (e) => {
    const i = TABS.indexOf(tab)
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key]
    if (j == null) return
    e.preventDefault()
    const t = TABS[(j + TABS.length) % TABS.length]
    pickTab(t)
    tabRefs.current[t]?.focus()
  }

  // design choices: shown at once, saved one after another (only the keys that changed)
  const changeDesign = (patch) => {
    setDesign((d) => {
      if (patch.reset) return Object.fromEntries(Object.entries(d || {}).filter(([k]) => k === 'backText' || k === 'aboutText'))
      return { ...d, ...patch }
    })
    designQueue.current = designQueue.current
      .then(() => api.patch(`/studio/books/${bookId}/design`, patch))
      .then(() => setDesignSaved((n) => n + 1))
      .catch(() => useStore.getState().toast(copy.design.failed, { tone: 'error' }))
  }
  // description, tags, collaborators, goal: same queue, only what changed
  const changeMeta = (patch) => {
    setMeta((m) => ({ ...m, ...patch }))
    designQueue.current = designQueue.current
      .then(() => api.patch(`/studio/books/${bookId}/meta`, patch))
      .catch(() => useStore.getState().toast(copy.design.failed, { tone: 'error' }))
  }
  // tags belong to the writing itself: saved there, shown here at once
  const changeTags = (node, tags) => {
    b.touch((t) => update(t, node.key, { tags }))
    api.patch(`/studio/writings/${node.writingId}`, { tags }).catch(() => useStore.getState().toast(copy.tagFailed, { tone: 'error' }))
  }
  // choosing the kind of work sets the design that suits it (each choice can be changed afterwards)
  const chooseType = (kind) => {
    b.edit({ kind })
    if (design) changeDesign(WORK_TYPES[kind].design)
    useStore.getState().toast(copy.typeApplied(WORK_TYPES[kind].label), { tone: 'success' })
  }
  const addTypePieces = (kinds) => {
    const have = new Set(flatten(b.tree).filter((r) => r.node.kind === 'matter').map((r) => r.node.matterKind))
    const missing = kinds.filter((k) => !have.has(k))
    if (missing.length) b.change((t) => missing.reduce((acc, k) => addPiece(acc, k)[0], t))
    useStore.getState().toast(copy.piecesAdded(missing.length), { tone: 'success' })
  }
  const flushAll = async () => {
    await b.flush()
    await designQueue.current
  }

  const preview = useMemo(() => {
    if (!read || !b.form) return null
    const f = b.form
    return { ...read, design: design || read.design, title: f.title, subtitle: f.subtitle, author: f.author, edition: f.edition, front: { ...read.front, cover: f.cover, dedication: f.dedication, epigraph: f.epigraph, preface: f.preface } }
  }, [read, b.form, design])
  const previewKey = useMemo(() => JSON.stringify(preview), [preview])
  const stablePreview = useMemo(() => (preview?.chapters?.length ? preview : null), [previewKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const selected = selectedKey ? find(b.tree, selectedKey) : null
  const target = chapterOf(b.tree, selectedKey)
  const select = useCallback((key) => setSelectedKey(key), [])

  const openLook = async () => {
    await b.flush()
    await useStudio.getState().load({ quiet: true })
    setLookOpen(true)
  }
  const closeLook = () => {
    setLookOpen(false)
    const cover = useStudio.getState().shelf.find((x) => x.id === bookId)?.cover
    const next = cover ? { id: cover.id, url: cover.url, token: cover.url.split('/').pop() } : null
    if ((next?.id ?? null) !== (b.form?.cover?.id ?? null)) b.edit({ cover: next })
  }

  if (b.status === 'loading') return <div className="grid min-h-dvh place-items-center"><Spinner size={28} className="text-accent" /></div>
  if (b.status === 'failed' || !b.form)
    return (
      <div className="grid min-h-dvh place-items-center p-8 text-center">
        <div>
          <p className="font-display text-2xl">{copy.failedLoad}</p>
          <Link to="/estudio" className="btn mt-4">
            {copy.back}
          </Link>
        </div>
      </div>
    )

  const included = flatten(b.tree).some((r) => r.node.kind === 'writing' && r.node.included !== false) || b.unplaced.length > 0
  const allOut = writingIds(b.tree).size > 0 && !included
  const showPanel = (t) => desktop || tab === t

  const outline = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="kicker mr-auto">{copy.outline}</h2>
        <div role="group" aria-label={copy.viewLabel} className="wk-seg">
          <button type="button" className="wk-touch" aria-pressed={view === 'list'} onClick={() => pickView('list')}>
            <List size={14} aria-hidden="true" /> {copy.list}
          </button>
          <button type="button" className="wk-touch" aria-pressed={view === 'board'} onClick={() => pickView('board')}>
            <LayoutGrid size={14} aria-hidden="true" /> {copy.board}
          </button>
        </div>
      </div>
      <button type="button" className="btn btn-sm wk-touch mb-3 self-start" onClick={() => setBringOpen(true)}>
        <Library size={14} aria-hidden="true" /> {copy.bring}
      </button>
      {allOut && <p className="mb-2 text-sm text-accent">{copy.allExcluded}</p>}
      {view === 'list' ? (
        <OutlineTree tree={b.tree} change={b.change} collapsed={collapsed} setCollapsed={setCollapsed} selectedKey={selectedKey} onSelect={select} unplaced={b.unplaced} announce={setLive} atlas={atlas} />
      ) : (
        <OutlineBoard tree={b.tree} change={b.change} unplaced={b.unplaced} selectedKey={selectedKey} onSelect={select} announce={setLive} atlas={atlas} />
      )}
    </div>
  )

  const rail = (label, onClick, Icon = PanelLeftOpen) => (
    <button type="button" className="wk-rail wk-touch" onClick={onClick} aria-label={label} title={label}>
      <Icon size={16} aria-hidden="true" />
      <span className="wk-rail-text">{label}</span>
    </button>
  )

  return (
    <div className="wk flex h-dvh flex-col" data-view={view} data-wide={wide && desktop ? 'true' : 'false'}>
      <header className="wk-head">
        <Link to="/estudio" className="btn btn-ghost btn-sm wk-touch shrink-0" aria-label={copy.myBooks}>
          <ArrowLeft size={16} /> <span className="max-sm:hidden">{copy.myBooks}</span>
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-xl leading-tight sm:text-2xl">{b.form.title || copy.untitled}</h1>
          <SaveState b={b} />
        </div>
        <button type="button" className="btn btn-sm wk-touch shrink-0" disabled={!included} onClick={async () => (await b.flush(), navigate(`/leer/estudio/${bookId}`))}>
          <BookOpen size={15} /> <span className="max-xs:hidden">{copy.read}</span>
        </button>
        <Link to={`/estudio/libro/${bookId}/atlas`} className="btn btn-sm wk-touch shrink-0" title="Atlas narrativo de este libro">
          Atlas
        </Link>
        <PublishMenu bookId={bookId} title={b.form.title} flush={flushAll} canRead={included} social={social} onShare={setShare} onPrint={() => setPrintOpen(true)} atlasFindings={atlas.findings} />
      </header>

      {!desktop && (
        <div role="tablist" aria-label={copy.tabsLabel} className="wk-tabs" onKeyDown={onTabKey}>
          {TABS.map((t) => (
            <button
              key={t}
              ref={(el) => (tabRefs.current[t] = el)}
              type="button"
              role="tab"
              id={`wk-tab-${t}`}
              aria-controls={`wk-panel-${t}`}
              aria-selected={tab === t}
              tabIndex={tab === t ? 0 : -1}
              onClick={() => pickTab(t)}
            >
              {copy.tabs[t]}
            </button>
          ))}
        </div>
      )}

      {desktop && <DesignBand edition={b.form.edition} design={design} onEdition={(edition) => b.edit({ edition })} onChange={changeDesign} onMore={() => revealGroup('edition')} kind={b.form.kind} onType={chooseType} />}

      <main className="wk-grid min-h-0 flex-1">
        <section
          id="wk-panel-outline"
          role={desktop ? 'region' : 'tabpanel'}
          aria-labelledby={desktop ? undefined : 'wk-tab-outline'}
          aria-label={desktop ? copy.outline : undefined}
          hidden={!showPanel('outline')}
          className="wk-panel wk-panel-outline"
        >
          {desktop && wide ? rail(copy.showOutline, () => setWide(false)) : outline}
        </section>
        <section
          id="wk-panel-preview"
          role={desktop ? 'region' : 'tabpanel'}
          aria-labelledby={desktop ? undefined : 'wk-tab-preview'}
          aria-label={desktop ? copy.tabs.preview : undefined}
          hidden={!showPanel('preview')}
          className="wk-panel wk-panel-preview"
        >
          <PreviewPane
            tabs={
              <div role="group" aria-label={copy.centerLabel} className="wk-seg">
                {Object.entries(copy.center).map(([k, label]) => (
                  <button key={k} type="button" className="wk-touch" aria-pressed={writing === k} onClick={() => setWriting(k)}>
                    {label}
                  </button>
                ))}
              </div>
            }
            panel={
              writing === 'front' ? <Preliminaries form={b.form} edit={b.edit} />
                : writing === 'notebook' && meta ? <Notebook meta={meta} onChange={changeMeta} />
                  : writing === 'meta' && meta ? <BookMeta meta={meta} onChange={changeMeta} />
                    : null
            }
            book={stablePreview} editionId={b.form.edition} design={resolveDesign(b.form.edition, design)} target={target} wide={wide} onWide={() => setWide((w) => !w)} canWiden={desktop} />
        </section>
        <section
          id="wk-panel-sheet"
          role={desktop ? 'region' : 'tabpanel'}
          aria-labelledby={desktop ? undefined : 'wk-tab-sheet'}
          aria-label={desktop ? copy.tabs.sheet : undefined}
          hidden={!showPanel('sheet')}
          className="wk-panel wk-panel-sheet wk-scroll"
        >
          {desktop && wide ? (
            rail(copy.showSheet, () => setWide(false), PanelRightOpen)
          ) : (
            <FichaPanel form={b.form} edit={b.edit} selected={selected} onNode={(key, patch) => b.change((t) => update(t, key, patch))} onCover={() => setCoverOpen(true)} onLook={openLook} design={design}
              onDesign={changeDesign}
              onTags={changeTags}
              reveal={reveal}
              onType={chooseType}
              onPieces={addTypePieces}
              extras={
                meta
                  ? [
                      { id: 'editions', render: () => <Editions bookId={bookId} flush={flushAll} /> },
                      { id: 'progress', render: () => <Progress bookId={bookId} tree={b.tree} loose={b.unplaced} goal={meta.goal} onGoal={(goal) => changeMeta({ goal })} flush={flushAll} dailyGoal={meta.dailyGoal} today={meta.today} onMeta={changeMeta} /> },
                    ]
                  : []
              }
            />
          )}
        </section>
      </main>

      {desktop && <ProgressBand tree={b.tree} loose={b.unplaced} meta={meta} onMeta={changeMeta} onMore={() => revealGroup('progress')} />}

      <p className="sr-only" aria-live="assertive">
        {live}
      </p>

      <ConflictDialog b={b} />

      {printOpen && <PrintDialog open onClose={() => setPrintOpen(false)} bookId={bookId} flush={flushAll} />}

      <LibraryDialog
        open={bringOpen}
        onClose={() => setBringOpen(false)}
        bookId={bookId}
        parts={flatten(b.tree).filter((r) => r.node.kind === 'section' && r.depth <= 2).map((r) => ({ key: r.key, title: r.node.title }))}
        onBring={(list, parentKey) => {
          if (!list.length) return
          b.change((t) => list.reduce((acc, w) => place(acc, w, parentKey), t))
          setLive(copy.bringDone(list.length))
          useStore.getState().toast(copy.bringDone(list.length), { tone: 'success' })
        }}
      />

      {social && share && (
        <Suspense fallback={null}>
          {share === 'publish' ? (
            <PublishBookDialog open onClose={() => setShare(null)} categoryId={bookId} title={b.form.title} flush={b.flush} />
          ) : (
            <SendBookDialog open onClose={() => setShare(null)} categoryId={bookId} title={b.form.title} flush={b.flush} />
          )}
        </Suspense>
      )}
      <BookLook open={lookOpen} onClose={closeLook} bookId={bookId} />
      <CoverPicker
        open={coverOpen}
        onClose={() => setCoverOpen(false)}
        writing={{ cover: b.form.cover }}
        category={null}
        onSelect={async (img) => b.edit({ cover: img ? { id: img.id, token: img.token, url: img.url } : null })}
      />
    </div>
  )
}
