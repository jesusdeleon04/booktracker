import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { AlertCircle, BookOpen, Check, FileUp, Loader2, UploadCloud, X } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { ApiError, bookFiles } from '../../lib/api'
import { useStore } from '../../store/useStore'
import { ACCEPT, isPdf, pdfMetadata, precheck, uploadLimitMb } from '../../lib/bookUpload'
import { upload as copy } from '../../lib/copy'

let seq = 0

/** Drag & drop (or choose) several books; each one uploads on its own with its progress. */
export default function UploadDialog({ open, onClose, initialFiles }) {
  const reload = useStore((s) => s.reloadBooks)
  const [items, setItems] = useState([])
  const [over, setOver] = useState(false)
  const input = useRef(null)
  const queue = useRef(Promise.resolve())

  const patch = useCallback((id, p) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...p } : i))), [])

  const run = useCallback(
    async (item) => {
      try {
        let extra = { meta: {}, cover: null }
        if (await isPdf(item.file)) {
          patch(item.id, { state: 'reading' })
          extra = await pdfMetadata(item.file)
        }
        patch(item.id, { state: 'uploading', progress: 0 })
        const res = await bookFiles.upload(item.file, { ...extra, onProgress: (p) => patch(item.id, { progress: p }) })
        patch(item.id, { state: res.duplicate ? 'duplicate' : 'done', book: res.book, attached: res.attached, progress: 1 })
      } catch (err) {
        patch(item.id, { state: 'error', error: err instanceof ApiError ? err.message : copy.failed, book: err?.payload?.bookId ? { id: err.payload.bookId } : undefined })
      }
    },
    [patch],
  )

  const add = useCallback(
    (files) => {
      const fresh = [...files].map((file) => {
        const problem = precheck(file)
        return { id: ++seq, file, name: file.name, size: file.size, state: problem ? 'error' : 'queued', error: problem, progress: 0 }
      })
      if (!fresh.length) return
      setItems((list) => [...list, ...fresh])
      // One at a time: friendlier to a small server than ten simultaneous big bodies.
      fresh.filter((i) => i.state === 'queued').forEach((i) => (queue.current = queue.current.then(() => run(i))))
    },
    [run],
  )

  const seeded = useRef(null)
  useEffect(() => {
    if (open && initialFiles?.length && seeded.current !== initialFiles) {
      seeded.current = initialFiles
      add(initialFiles)
    }
  }, [open, initialFiles, add])

  const close = () => {
    if (items.some((i) => ['done', 'duplicate'].includes(i.state))) reload?.()
    setItems([])
    onClose()
  }
  const busy = items.some((i) => ['queued', 'reading', 'uploading'].includes(i.state))

  return (
    <Dialog open={open} onClose={busy ? () => {} : close} title={copy.title} width="max-w-xl">
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          add(e.dataTransfer.files)
        }}
        className={`flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-9 text-center transition ${over ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface'}`}
      >
        <UploadCloud size={30} className="text-accent" />
        <p className="font-display text-xl">{copy.drop}</p>
        <p className="max-w-md text-sm text-ink-2">{copy.hint(uploadLimitMb())}</p>
        <button className="btn btn-primary" onClick={() => input.current?.click()}>
          <FileUp size={16} /> {copy.choose}
        </button>
        <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" aria-label={copy.choose} onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      </div>
      <p className="mt-3 text-xs text-ink-3">{copy.privacy}</p>

      {items.length > 0 && (
        <ul className="mt-4 space-y-2" aria-live="polite">
          {items.map((i) => (
            <li key={i.id} className="rounded-xl border border-line bg-surface px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center">
                  {i.state === 'done' && <Check size={18} className="text-sage" />}
                  {i.state === 'duplicate' && <BookOpen size={18} className="text-ink-2" />}
                  {i.state === 'error' && <AlertCircle size={18} className="text-[#c0473a]" />}
                  {['queued', 'reading', 'uploading'].includes(i.state) && <Loader2 size={18} className="animate-spin text-ink-3" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{i.book?.title || i.name}</p>
                  <p className="text-xs text-ink-3">
                    {i.state === 'queued' && copy.queued}
                    {i.state === 'reading' && copy.reading}
                    {i.state === 'uploading' && `${copy.uploading} ${Math.round(i.progress * 100)} %`}
                    {i.state === 'done' && (i.attached ? copy.attached : copy.done)}
                    {i.state === 'duplicate' && copy.duplicate}
                    {i.state === 'error' && i.error}
                  </p>
                </div>
                {i.book && (
                  <Link to={`/libro/${i.book.id}`} onClick={close} className="btn btn-sm btn-ghost">
                    {copy.open}
                  </Link>
                )}
                {i.state === 'error' && (
                  <button className="btn btn-icon btn-sm" aria-label={copy.dismiss} onClick={() => setItems((l) => l.filter((x) => x.id !== i.id))}>
                    <X size={14} />
                  </button>
                )}
              </div>
              {i.state === 'uploading' && (
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuenow={Math.round(i.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full bg-accent transition-[width]" style={{ width: `${i.progress * 100}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 flex justify-end">
        <button className="btn" onClick={close} disabled={busy}>
          {copy.close}
        </button>
      </div>
    </Dialog>
  )
}
