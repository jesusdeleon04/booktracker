import { useState } from 'react'
import { Plus, Share, SquarePlus, X } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { useInstallShortcut } from '../../hooks/useInstallShortcut'

/** A quiet line at the end of the page (mobile only, never floating): add Lectio to the home screen. */
export default function InstallShortcut() {
  const { kind, install, dismiss } = useInstallShortcut()
  const [guide, setGuide] = useState(false)
  if (!kind) return null
  return (
    <div className="mt-10 flex items-center justify-center gap-1 text-xs text-ink-3 lg:hidden">
      <button
        type="button"
        onClick={() => (kind === 'ios' ? setGuide(true) : install())}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 transition hover:text-ink-2"
      >
        <SquarePlus size={14} /> Añadir Lectio a tu pantalla de inicio
      </button>
      <button type="button" onClick={dismiss} className="grid h-10 w-10 place-items-center rounded-full transition hover:text-ink-2" aria-label="No volver a mostrar">
        <X size={14} />
      </button>
      <Dialog open={guide} onClose={() => setGuide(false)} title="Lectio en tu pantalla de inicio" width="max-w-md">
        <ol className="space-y-4 text-sm text-ink-2">
          <li className="flex items-start gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line-strong text-ink"><Share size={15} /></span>
            <span>Toca <strong className="text-ink">Compartir</strong>, el cuadrado con la flecha, en la barra de Safari.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line-strong text-ink"><Plus size={15} /></span>
            <span>Desliza hasta <strong className="text-ink">«Añadir a pantalla de inicio»</strong> y tócalo.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line-strong font-display text-ink">L</span>
            <span>Confirma con <strong className="text-ink">Añadir</strong>. Lectio aparecerá como una app más.</span>
          </li>
        </ol>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn" onClick={() => { setGuide(false); dismiss() }}>No volver a mostrar</button>
          <button className="btn btn-primary" onClick={() => setGuide(false)}>Entendido</button>
        </div>
      </Dialog>
    </div>
  )
}
