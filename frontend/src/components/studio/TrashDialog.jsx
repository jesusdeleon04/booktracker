import { useCallback, useEffect, useState } from 'react'
import { ConfirmDialog, Dialog } from '../ui/Dialog'
import { Spinner } from '../ui/Bits'
import { studioApi } from '../../lib/studio'
import { useStudio } from '../../store/useStudio'
import { useStore } from '../../store/useStore'
import { trash as copy } from '../../lib/copy'

/** The trash of the Studio: bring a writing back, or erase it for good (always asking first). */
export default function TrashDialog({ onClose }) {
  const toast = useStore((s) => s.toast)
  const load = useStudio((s) => s.load)
  const [box, setBox] = useState(null)
  const [ask, setAsk] = useState(null) // a writing to erase, or 'all'

  const read = useCallback(
    () =>
      studioApi
        .trash()
        .then(setBox)
        .catch(() => toast(copy.failed, { tone: 'error' })),
    [toast],
  )
  useEffect(() => {
    read()
  }, [read])

  const act = async (fn, done) => {
    try {
      await fn()
      if (done) toast(done, { tone: 'success' })
    } catch {
      toast(copy.failed, { tone: 'error' })
    }
    read()
    load({ quiet: true })
  }
  const name = (w) => w.title || copy.untitled
  const rows = box?.writings || []

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        title={copy.title}
        width="max-w-lg"
        footer={
          <>
            {rows.length > 0 && (
              <button className="btn btn-ghost mr-auto text-[var(--ember)]" onClick={() => setAsk('all')}>
                {copy.emptyAll}
              </button>
            )}
            <button className="btn" onClick={onClose}>
              {copy.close}
            </button>
          </>
        }
      >
        {!box ? (
          <p className="inline-flex items-center gap-2 text-sm text-ink-2">
            <Spinner size={14} /> {copy.loading}
          </p>
        ) : (
          <>
            <p className="mb-3 text-sm text-ink-2">{copy.intro(box.days)}</p>
            {!rows.length && <p className="py-6 text-center text-sm text-ink-2">{copy.empty}</p>}
            <ul className="space-y-2">
              {rows.map((w) => (
                <li key={w.id} className="rounded-2xl border border-line p-3">
                  <p className="font-display text-xl leading-tight">{name(w)}</p>
                  <p className="text-xs text-ink-3">
                    {w.book ? `${w.book} · ` : ''}
                    {w.words.toLocaleString('es-ES')} palabras · {copy.left(w.daysLeft)}
                  </p>
                  {w.excerpt && <p className="mt-1 line-clamp-2 text-sm text-ink-2">{w.excerpt}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button className="btn btn-sm" onClick={() => act(() => studioApi.restore(w.id), copy.restored(name(w)))}>
                      {copy.restore}
                    </button>
                    <button className="btn btn-ghost btn-sm text-[var(--ember)]" onClick={() => setAsk(w)}>
                      {copy.erase}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Dialog>
      <ConfirmDialog
        open={!!ask}
        onClose={() => setAsk(null)}
        danger
        title={ask === 'all' ? copy.emptyTitle : copy.eraseTitle}
        message={ask === 'all' ? copy.emptyMessage(rows.length) : ask ? copy.eraseMessage(name(ask)) : ''}
        confirmLabel={ask === 'all' ? copy.emptyAll : copy.erase}
        onConfirm={() => {
          const target = ask
          setAsk(null)
          act(() => (target === 'all' ? studioApi.emptyTrash() : studioApi.erase(target.id)))
        }}
      />
    </>
  )
}
