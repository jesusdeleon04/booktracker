import { useEffect, useRef, useState } from 'react'
import { FileUp } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { Spinner } from '../ui/Bits'
import { studioApi } from '../../lib/studio'
import { importDoc as copy } from '../../lib/copy'

/**
 * A .docx, .pdf or .epub as a book. The server reads it and shows how it would be divided; nothing is
 * written until «Importar».
 */
export default function ImportDialog({ open, onClose, books, onDone }) {
  const input = useRef(null)
  const asked = useRef(0)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [picked, setPicked] = useState(new Set())
  const [target, setTarget] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    asked.current += 1
    setFile(null)
    setPreview(null)
    setError('')
    setBusy(false)
    setTarget('')
  }, [open])

  const read = async (chosen, options = {}) => {
    const turn = ++asked.current
    setBusy(true)
    setError('')
    try {
      const data = await studioApi.importPreview(chosen, options)
      if (turn !== asked.current) return
      setPreview(data)
      setPicked(new Set(data.chapters.filter((c) => c.suggested).map((c) => c.index)))
      if (!options.mode && !options.lineMode) setName(data.name)
    } catch (err) {
      if (turn !== asked.current) return
      setPreview(null)
      setError(err.message)
    }
    setBusy(false)
  }

  const choose = (e) => {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    setFile(chosen)
    setPreview(null)
    read(chosen)
  }

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await studioApi.importDocument(file, {
        mode: preview.mode,
        lineMode: preview.lineMode,
        include: JSON.stringify([...picked]),
        ...(target ? { bookId: target } : { name: name.trim() }),
      })
      await onDone(result)
      onClose()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const toggle = (index) =>
    setPicked((current) => {
      const next = new Set(current)
      if (!next.delete(index)) next.add(index)
      return next
    })

  const words = preview ? preview.chapters.filter((c) => picked.has(c.index)).reduce((sum, c) => sum + c.words, 0) : 0
  const option = (patch) => read(file, { mode: preview.mode, lineMode: preview.lineMode, ...patch })

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={copy.title}
      width="max-w-2xl"
      footer={
        preview && (
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-ink-3">{copy.total(picked.size, words)}</span>
            <button type="button" className="btn btn-primary" disabled={busy || !picked.size || (!target && !name.trim())} onClick={submit}>
              {copy.confirm}
            </button>
          </div>
        )
      }
    >
      <p className="text-sm text-ink-2">{copy.intro}</p>
      <input ref={input} type="file" accept=".docx,.pdf,.epub" className="sr-only" data-testid="import-file" onChange={choose} />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-sm" onClick={() => input.current?.click()}>
          <FileUp size={14} aria-hidden="true" /> {file ? copy.another : copy.choose}
        </button>
        {file && <span className="min-w-0 truncate text-sm">{file.name}</span>}
        {busy && <Spinner />}
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm" style={{ color: 'var(--danger, #b3402f)' }}>
          {error}
        </p>
      )}

      {preview && (
        <div className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs text-ink-3">
              {copy.into}
              <select className="field mt-1 h-10" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">{copy.newBook}</option>
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            {!target && (
              <label className="block text-xs text-ink-3">
                {copy.name}
                <input className="field mt-1 h-10" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
              </label>
            )}
            {preview.modes.length > 1 && (
              <label className="block text-xs text-ink-3">
                {copy.split}
                <select className="field mt-1 h-10" value={preview.mode} onChange={(e) => option({ mode: e.target.value })}>
                  {preview.modes.map((m) => (
                    <option key={m} value={m}>
                      {copy.modes[m]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {preview.lineMode && (
              <label className="block text-xs text-ink-3">
                {copy.lines}
                <select className="field mt-1 h-10" value={preview.lineMode} onChange={(e) => option({ lineMode: e.target.value })}>
                  <option value="prosa">{copy.prose}</option>
                  <option value="versos">{copy.verses}</option>
                </select>
              </label>
            )}
          </div>

          {preview.notes.map((note) => (
            <p key={note} className="text-xs text-ink-3">
              {note}
            </p>
          ))}

          <ul className="space-y-2">
            {preview.chapters.map((c) => (
              <li key={c.index} className="rounded-2xl border border-line px-3 py-2.5">
                <label className="flex items-start gap-3">
                  <input type="checkbox" className="mt-1" checked={picked.has(c.index)} onChange={() => toggle(c.index)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-display text-lg">{c.title}</span>
                      <span className="font-mono text-[11px] text-ink-3">{copy.words(c.words)}</span>
                    </span>
                    {c.part.length > 0 && <span className="block text-[11px] text-ink-3">{c.part.join(' · ')}</span>}
                    <span className="mt-1 line-clamp-3 block font-mono text-[12px] whitespace-pre-wrap text-ink-2">{c.excerpt}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  )
}
