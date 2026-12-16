import { useState } from 'react'
import { EyeOff, Flag, MoreHorizontal, VolumeX } from 'lucide-react'
import PublicationCard from './PublicationCard'
import ReportDialog from './ReportDialog'
import { feedApi } from '../../lib/social'
import { useStore } from '../../store/useStore'

/** A publication in a feed, with WHY it is there and the ways to say «no more of this». */
export default function FeedItem({ pub, onGone }) {
  const toast = useStore((s) => s.toast)
  const [menu, setMenu] = useState(false)
  const [report, setReport] = useState(false)
  const run = async (fn, msg) => {
    setMenu(false)
    try {
      await fn()
      toast(msg, { tone: 'success' })
      onGone?.(pub)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }
  return (
    <article className="relative">
      <PublicationCard pub={pub} />
      <div className="mt-2 flex items-start justify-between gap-2 px-1">
        <p className="text-xs text-ink-3">
          <span className="font-mono tracking-wide uppercase">Por qué lo ves · </span>
          {(pub.reasons || []).join(' · ')}
        </p>
        <div className="relative shrink-0">
          <button className="btn btn-icon btn-sm btn-ghost" aria-label="Más opciones" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <MoreHorizontal size={16} />
          </button>
          {menu && (
            <div role="menu" className="absolute right-0 z-20 mt-1 w-60 rounded-2xl border border-line bg-surface-2 p-1.5 shadow-xl">
              <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface" onClick={() => run(() => feedApi.hide(pub.id), 'Ya no lo verás en tu feed.')}>
                <EyeOff size={15} /> No me interesa
              </button>
              {pub.author?.id && (
                <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface" onClick={() => run(() => feedApi.mute(pub.author.id), `Silenciaste a ${pub.author.name}.`)}>
                  <VolumeX size={15} /> Silenciar a {pub.author.name}
                </button>
              )}
              <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface" onClick={() => (setMenu(false), setReport(true))}>
                <Flag size={15} /> Denunciar
              </button>
            </div>
          )}
        </div>
      </div>
      <ReportDialog open={report} onClose={() => setReport(false)} publicationId={pub.id} />
    </article>
  )
}
