import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, Check, Download, GripVertical, ImagePlus, Send, Users, X } from 'lucide-react'
import { Spinner } from '../../components/ui/Bits'
import CoverPicker from '../../components/studio/CoverPicker'
import BookLook from '../../components/studio/BookLook'
import { useStudio } from '../../store/useStudio'
import { look as lookCopy } from '../../lib/copy'
import StudioBookAdapter from '../../reading/adapters/StudioBookAdapter'
import { EDITION_LIST, editionVars, getEdition } from '../../reading/editions'
import '../../reading/room.css'
import { api, authHeaders } from '../../lib/api'
import { useStore } from '../../store/useStore'
import { studioBook as copy } from '../../lib/copy'

const SAVE_DELAY = 900
const PublishBookDialog = lazy(() => import('../../components/social/BookShareDialogs').then((m) => ({ default: m.PublishBookDialog })))
const SendBookDialog = lazy(() => import('../../components/social/BookShareDialogs').then((m) => ({ default: m.SendBookDialog })))

/** The live preview: the same adapter the reading room uses, mounted here without the room's chrome. */
function Preview({ book, editionId }) {
  const host = useRef(null)
  const adapter = useRef(null)
  const ed = getEdition(editionId)

  useEffect(() => {
    if (!book) return
    let live = true
    const a = new StudioBookAdapter()
    adapter.current = a
    ;(async () => {
      await a.open({ book })
      if (live && host.current) await a.render(host.current, { edition: getEdition(book.edition), locator: undefined })
    })()
    return () => {
      live = false
      a.destroy()
      adapter.current = null
    }
    // the book is rebuilt when its content changes; the edition alone is repainted below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book])

  useEffect(() => {
    adapter.current?.applySettings({}, ed)
  }, [ed])

  return (
    <div className="overflow-hidden rounded-[22px] border border-line" style={{ ...editionVars(ed), background: ed.paper.bg, color: ed.paper.ink }}>
      <div ref={host} className="h-[62vh] min-h-[22rem] lg:h-[calc(100dvh-9rem)]" aria-label={copy.previewLabel} />
    </div>
  )
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="kicker mb-1.5 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
    </label>
  )
}

export default function BookSheet() {
  const { categoryId } = useParams()
  const navigate = useNavigate()
  const toast = useStore((s) => s.toast)
  const social = useStore((s) => s.authRequired)
  const [share, setShare] = useState(null) // publish | send
  const [form, setForm] = useState(null)
  const [read, setRead] = useState(null) // the assembled book (server truth) the preview draws
  const [status, setStatus] = useState('loading') // loading | idle | dirty | saving | conflict | error
  const [coverOpen, setCoverOpen] = useState(false)
  const [lookOpen, setLookOpen] = useState(false)
  const [busy, setBusy] = useState(null)
  const [dragId, setDragId] = useState(null)
  const versionRef = useRef(0)
  const timer = useRef(null)
  const formRef = useRef(null)
  formRef.current = form

  const refresh = useCallback(async () => {
    setRead(await api.get(`/studio/books/${categoryId}/read`))
  }, [categoryId])

  useEffect(() => {
    let live = true
    setStatus('loading')
    Promise.all([api.get(`/studio/books/${categoryId}`), api.get(`/studio/books/${categoryId}/read`)])
      .then(([sheet, book]) => {
        if (!live) return
        versionRef.current = sheet.version
        setForm(sheet)
        setRead(book)
        setStatus('idle')
      })
      .catch(() => live && setStatus('error'))
    return () => {
      live = false
      clearTimeout(timer.current)
    }
  }, [categoryId])

  const payload = (f) => ({
    title: f.title,
    subtitle: f.subtitle,
    author: f.author,
    dedication: f.dedication,
    epigraph: f.epigraph,
    preface: f.preface,
    edition: f.edition,
    coverImageId: f.cover?.id || null,
    chapters: f.chapters.map((c) => ({ writingId: c.writingId, included: c.included })),
    baseVersion: versionRef.current,
  })

  const save = useCallback(async () => {
    const f = formRef.current
    if (!f) return
    setStatus('saving')
    try {
      const sheet = await api.put(`/studio/books/${categoryId}`, payload(f))
      versionRef.current = sheet.version
      setStatus(formRef.current === f ? 'idle' : 'dirty')
      await refresh()
    } catch (err) {
      if (err.status === 409) setStatus('conflict')
      else {
        setStatus('dirty')
        toast(err.message, { tone: 'error' })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryId, refresh, toast])

  const edit = (patch) => {
    setForm((f) => ({ ...f, ...patch }))
    setStatus((s) => (s === 'conflict' ? s : 'dirty'))
    clearTimeout(timer.current)
    timer.current = setTimeout(save, SAVE_DELAY)
  }

  const setChapters = (chapters) => edit({ chapters })
  const move = (i, dir) => {
    const list = [...form.chapters]
    const j = i + dir
    if (j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    setChapters(list)
  }
  const dropOn = (overId) => {
    if (dragId == null || dragId === overId) return
    const list = [...form.chapters]
    const from = list.findIndex((c) => c.writingId === dragId)
    const to = list.findIndex((c) => c.writingId === overId)
    const [item] = list.splice(from, 1)
    list.splice(to, 0, item)
    setChapters(list)
  }

  // the preview: the server's chapters (order, exclusions) with the front matter and edition as typed
  const preview = useMemo(() => {
    if (!read || !form) return null
    return {
      ...read,
      title: form.title,
      subtitle: form.subtitle,
      author: form.author,
      edition: form.edition,
      front: { cover: form.cover, dedication: form.dedication, epigraph: form.epigraph, preface: form.preface },
    }
  }, [read, form])
  const previewKey = useMemo(() => JSON.stringify({ ...preview, edition: undefined }), [preview])
  const stablePreview = useMemo(() => preview, [previewKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const flush = async () => {
    clearTimeout(timer.current)
    if (status === 'dirty') await save()
  }

  // «Personalizar» changes the cover on the server: save what is pending and refresh the shelf data first,
  // and when it closes take the cover back into this form so a later autosave cannot undo it.
  const openLook = async () => {
    await flush()
    await useStudio.getState().load({ quiet: true })
    setLookOpen(true)
  }
  const closeLook = () => {
    setLookOpen(false)
    const cover = useStudio.getState().shelf.find((b) => b.id === Number(categoryId))?.cover
    setForm((f) => (f ? { ...f, cover: cover ? { id: cover.id, url: cover.url, token: cover.url.split('/').pop() } : null } : f))
  }

  const downloadEpub = async () => {
    setBusy('epub')
    try {
      await flush()
      const res = await fetch(`/api/studio/books/${categoryId}/file.epub`, { headers: authHeaders() })
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new Error(body?.error || 'No se pudo preparar el EPUB.')
      }
      const blob = await res.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${(form.title || 'libro').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 80) || 'libro'}.epub`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      toast(copy.downloadDone, { tone: 'success' })
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const downloadPdf = async () => {
    setBusy('pdf')
    try {
      await flush()
      const book = await api.get(`/studio/books/${categoryId}/read`)
      if (!book.chapters.length) throw new Error(copy.allExcluded)
      const { downloadBookPdf } = await import('../../lib/bookPdf')
      await downloadBookPdf(book)
      toast(copy.downloadDone, { tone: 'success' })
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  if (status === 'loading') return <div className="grid min-h-dvh place-items-center"><Spinner size={28} className="text-accent" /></div>
  if (status === 'error' || !form)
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

  const included = form.chapters.filter((c) => c.included).length
  const badge = status === 'saving' ? copy.saving : status === 'dirty' ? '…' : status === 'conflict' ? copy.conflict : copy.saved

  return (
    <div className="mx-auto max-w-7xl px-4 pt-6 pb-24 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Link to="/estudio" className="btn btn-ghost btn-sm">
          <ArrowLeft size={16} /> {copy.back}
        </Link>
        <span className={`mx-auto font-mono text-xs ${status === 'conflict' ? 'text-accent' : 'text-ink-3'}`} role="status">
          {status === 'idle' && <Check size={12} className="mr-1 inline" />}
          {badge}
        </span>
        <button className="btn btn-sm" onClick={() => navigate(`/leer/estudio/${categoryId}`)} disabled={!included}>
          <BookOpen size={15} /> {copy.readInRoom}
        </button>
        <button className="btn btn-sm" onClick={downloadEpub} disabled={!included || busy}>
          {busy === 'epub' ? <Spinner size={14} /> : <Download size={15} />} {busy === 'epub' ? copy.preparing : copy.downloadEpub}
        </button>
        <button className="btn btn-sm" onClick={downloadPdf} disabled={!included || busy}>
          {busy === 'pdf' ? <Spinner size={14} /> : <Download size={15} />} {busy === 'pdf' ? copy.preparing : copy.downloadPdf}
        </button>
        {social && (
          <>
            <button className="btn btn-sm" onClick={() => setShare('publish')} disabled={!included}>
              <Users size={15} /> {copy.publish}
            </button>
            <button className="btn btn-sm" onClick={() => setShare('send')} disabled={!included}>
              <Send size={15} /> {copy.sendToFriends}
            </button>
          </>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="space-y-5">
          <p className="kicker">{copy.kicker}</p>
          <Field label={copy.titleLabel}>
            <input className="field" maxLength={200} value={form.title} onChange={(e) => edit({ title: e.target.value })} />
          </Field>
          <Field label={copy.subtitleLabel}>
            <input className="field" maxLength={200} value={form.subtitle} onChange={(e) => edit({ subtitle: e.target.value })} />
          </Field>
          <Field label={copy.authorLabel}>
            <input className="field" maxLength={120} value={form.author} onChange={(e) => edit({ author: e.target.value })} />
          </Field>

          <div>
            <span className="kicker mb-1.5 block">{copy.coverLabel}</span>
            <div className="flex items-center gap-3">
              {form.cover ? <img src={form.cover.url} alt="" className="h-24 w-16 rounded-[3px] object-cover shadow" /> : <span className="grid h-24 w-16 place-items-center rounded-[3px] border border-dashed border-line-strong text-ink-3"><ImagePlus size={18} /></span>}
              <div className="min-w-0 flex-1">
                {!form.cover && <p className="mb-2 text-xs text-ink-3">{copy.coverAuto}</p>}
                <div className="flex flex-wrap gap-2">
                  <button className="btn btn-sm" onClick={() => setCoverOpen(true)}>
                    {form.cover ? copy.coverChange : copy.coverChoose}
                  </button>
                  <button className="btn btn-sm" onClick={openLook}>
                    {lookCopy.open}
                  </button>
                  {form.cover && (
                    <button className="btn btn-ghost btn-sm" onClick={() => edit({ cover: null })}>
                      <X size={14} /> {copy.coverRemove}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div>
            <span className="kicker mb-1.5 block">{copy.editionLabel}</span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {EDITION_LIST.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => edit({ edition: e.id })}
                  aria-pressed={form.edition === e.id}
                  className={`rounded-2xl border p-3 text-left transition ${form.edition === e.id ? 'border-accent bg-accent-soft' : 'border-line hover:bg-surface-2'}`}
                >
                  <span className="flex items-center gap-2 font-display text-lg">
                    <span className="h-3 w-3 rounded-full border border-line-strong" style={{ background: e.paper.bg }} /> {e.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-3">{e.note}</span>
                </button>
              ))}
            </div>
          </div>

          <Field label={copy.dedicationLabel} hint={copy.dedicationHint}>
            <textarea className="field" rows={2} maxLength={4000} value={form.dedication} onChange={(e) => edit({ dedication: e.target.value })} />
          </Field>
          <Field label={copy.epigraphLabel} hint={copy.epigraphHint}>
            <textarea className="field" rows={3} maxLength={4000} value={form.epigraph} onChange={(e) => edit({ epigraph: e.target.value })} />
          </Field>
          <Field label={copy.prefaceLabel} hint={copy.prefaceHint}>
            <textarea className="field" rows={6} maxLength={20000} value={form.preface} onChange={(e) => edit({ preface: e.target.value })} />
          </Field>

          <div>
            <span className="kicker mb-1 block">{copy.chaptersLabel}</span>
            <p className="mb-2 text-xs text-ink-3">{copy.chaptersHint}</p>
            {form.chapters.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line-strong p-6 text-center text-sm text-ink-2">{copy.noChapters}</p>
            ) : (
              <ul className="space-y-1.5">
                {form.chapters.map((c, i) => (
                  <li
                    key={c.writingId}
                    draggable
                    onDragStart={() => setDragId(c.writingId)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      dropOn(c.writingId)
                      setDragId(null)
                    }}
                    onDragEnd={() => setDragId(null)}
                    className={`flex items-center gap-2 rounded-2xl border border-line px-2.5 py-2 ${dragId === c.writingId ? 'opacity-50' : ''} ${c.included ? '' : 'opacity-60'}`}
                  >
                    <GripVertical size={15} className="shrink-0 cursor-grab text-ink-3" aria-hidden="true" />
                    <input type="checkbox" checked={c.included} onChange={(e) => setChapters(form.chapters.map((x) => (x.writingId === c.writingId ? { ...x, included: e.target.checked } : x)))} aria-label={`${copy.include}: ${c.title || copy.untitled}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{c.title || copy.untitled}</span>
                      <span className="font-mono text-[11px] text-ink-3">{copy.words(c.words)}</span>
                    </span>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={copy.up}>
                      <ArrowUp size={14} />
                    </button>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={() => move(i, 1)} disabled={i === form.chapters.length - 1} aria-label={copy.down}>
                      <ArrowDown size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {form.chapters.length > 0 && !included && <p className="mt-2 text-sm text-accent">{copy.allExcluded}</p>}
          </div>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <p className="kicker mb-2">{copy.previewLabel}</p>
          {stablePreview && stablePreview.chapters.length ? <Preview book={stablePreview} editionId={form.edition} /> : <p className="rounded-[22px] border border-dashed border-line-strong p-10 text-center text-ink-2">{copy.emptyBook}</p>}
        </div>
      </div>

      {social && share && (
        <Suspense fallback={null}>
          {share === 'publish' ? (
            <PublishBookDialog open onClose={() => setShare(null)} categoryId={Number(categoryId)} title={form.title} flush={flush} />
          ) : (
            <SendBookDialog open onClose={() => setShare(null)} categoryId={Number(categoryId)} title={form.title} flush={flush} />
          )}
        </Suspense>
      )}

      <BookLook open={lookOpen} onClose={closeLook} bookId={Number(categoryId)} />
      <CoverPicker
        open={coverOpen}
        onClose={() => setCoverOpen(false)}
        writing={{ cover: form.cover }}
        category={null}
        onSelect={async (img) => edit({ cover: img ? { id: img.id, token: img.token, url: img.url } : null })}
      />
    </div>
  )
}
