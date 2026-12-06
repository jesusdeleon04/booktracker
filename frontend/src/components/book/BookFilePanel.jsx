import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { BookOpen, FileUp, Trash2 } from 'lucide-react'
import { ConfirmDialog } from '../ui/Dialog'
import { Progress, Spinner } from '../ui/Bits'
import { ApiError, bookFiles } from '../../lib/api'
import { ACCEPT, isPdf, pdfMetadata, precheck } from '../../lib/bookUpload'
import { useStore } from '../../store/useStore'
import { room, upload as copy } from '../../lib/copy'

const mb = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)

/** In the book sheet: read the uploaded copy, add one, or remove it. */
export default function BookFilePanel({ book }) {
  const toast = useStore((s) => s.toast)
  const reload = useStore((s) => s.reloadBooks)
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const file = book.file

  const attach = async (f) => {
    const problem = precheck(f)
    if (problem) return toast(problem, { tone: 'error' })
    setBusy(true)
    try {
      const extra = (await isPdf(f)) ? await pdfMetadata(f) : { meta: {}, cover: null }
      await bookFiles.upload(f, { bookId: book.id, cover: extra.cover })
      await reload()
      toast(copy.attached, { tone: 'success' })
    } catch (err) {
      toast(err instanceof ApiError ? err.message : copy.failed, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    setConfirm(false)
    try {
      await bookFiles.remove(book.id)
      await reload()
      toast('Archivo eliminado. La ficha del libro sigue en tu biblioteca.', { tone: 'success' })
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }

  return (
    <div className="card space-y-3 p-4">
      {file ? (
        <>
          <Link to={`/leer/libro/${book.id}`} className="btn btn-primary w-full justify-center">
            <BookOpen size={16} /> {file.fraction > 0.01 ? room.resume : room.read}
          </Link>
          {file.fraction > 0.01 && <Progress value={Math.round(file.fraction * 100)} />}
          <div className="flex items-center justify-between text-xs text-ink-3">
            <span className="font-mono uppercase">
              {file.format} · {mb(file.sizeBytes)}
            </span>
            <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => setConfirm(true)}>
              <Trash2 size={12} /> Quitar archivo
            </button>
          </div>
          <ConfirmDialog
            open={confirm}
            onClose={() => setConfirm(false)}
            onConfirm={remove}
            title="¿Quitar el archivo?"
            message="Se borra la copia subida, tu posición y tus subrayados. La ficha del libro no se toca. No se puede deshacer."
            confirmLabel="Quitar archivo"
            danger
          />
        </>
      ) : (
        <>
          <button className="btn w-full justify-center" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? <Spinner size={14} /> : <FileUp size={16} />} Subir el archivo
          </button>
          <p className="text-xs text-ink-3">¿Tienes este libro en EPUB o PDF? Súbelo y léelo aquí, con tu marca y tus subrayados.</p>
          <input ref={input} type="file" accept={ACCEPT} className="sr-only" aria-label="Subir el archivo del libro" onChange={(e) => e.target.files[0] && attach(e.target.files[0])} />
        </>
      )}
    </div>
  )
}
