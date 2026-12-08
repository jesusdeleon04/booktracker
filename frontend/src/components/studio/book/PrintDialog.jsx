import { useEffect, useState } from 'react'
import { Download, Eye } from 'lucide-react'
import { Dialog } from '../../ui/Dialog'
import { Spinner } from '../../ui/Bits'
import { api } from '../../../lib/api'
import { TRIMS, resolveDesign } from '../../../lib/print/design'
import { preflight } from '../../../lib/print/preflight'
import { studioBook } from '../../../lib/copy'
import { AtlasNotice } from '../../atlas/WorkshopAtlas'

const copy = studioBook.print

/** «PDF para imprenta»: lays the interior out, says what to look at, and hands over the file. */
export default function PrintDialog({ open, onClose, bookId, flush }) {
  const [state, setState] = useState({ phase: 'busy' })

  useEffect(() => {
    if (!open) return
    let live = true
    let url = null
    setState({ phase: 'busy' })
    ;(async () => {
      try {
        await flush()
        const book = await api.get(`/studio/books/${bookId}/read`)
        if (!book.chapters.length) throw new Error(studioBook.allExcluded)
        const { buildBookPdf } = await import('../../../lib/bookPdf')
        let layout
        let images
        const bytes = await buildBookPdf(book, { mode: 'print', onLayout: (l, i) => ((layout = l), (images = i)) })
        if (!live) return
        url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
        const design = resolveDesign(book.edition, book.design)
        setState({
          phase: 'ready',
          url,
          name: `${(book.title || 'libro').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 80) || 'libro'} - imprenta.pdf`,
          summary: copy.summary(layout.pages.length, `${TRIMS[design.trim].label} (${TRIMS[design.trim].hint})`, ((layout.margins.inside * 25.4) / 72).toFixed(1).replace('.', ',')),
          findings: preflight(book, layout, images),
        })
      } catch (err) {
        if (live) setState({ phase: 'failed', error: err.message })
      }
    })()
    return () => {
      live = false
      if (url) setTimeout(() => URL.revokeObjectURL(url), 60000)
    }
  }, [open, bookId]) // eslint-disable-line react-hooks/exhaustive-deps

  const ready = state.phase === 'ready'
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={copy.title}
      footer={
        <div className="flex w-full flex-wrap justify-end gap-2">
          <button type="button" className="btn wk-touch" onClick={onClose}>
            {copy.close}
          </button>
          {ready && (
            <>
              <a className="btn wk-touch" href={state.url} target="_blank" rel="noreferrer">
                <Eye size={15} /> {copy.view}
              </a>
              <a className="btn btn-primary wk-touch" href={state.url} download={state.name}>
                <Download size={15} /> {copy.download}
              </a>
            </>
          )}
        </div>
      }
    >
      <p className="text-sm text-ink-2">{copy.intro}</p>
      <AtlasNotice bookId={bookId} />
      <div className="mt-4" role="status" aria-live="polite">
        {state.phase === 'busy' && (
          <p className="flex items-center gap-2 text-sm">
            <Spinner size={16} /> {copy.checking}
          </p>
        )}
        {state.phase === 'failed' && <p className="text-sm text-ember">{state.error || copy.failed}</p>}
        {ready && (
          <>
            <p className="font-display text-xl">{state.summary}</p>
            {state.findings.length === 0 ? (
              <p className="mt-3 text-sm text-sage">{copy.ok}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {state.findings.map((f, i) => (
                  <li key={i} className="rounded-2xl border border-line px-3 py-2 text-sm">
                    <span className={`mr-2 font-mono text-[11px] ${f.level === 'error' ? 'text-ember' : f.level === 'warn' ? 'text-accent' : 'text-ink-3'}`}>{copy.levels[f.level]}</span>
                    {f.text}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Dialog>
  )
}
