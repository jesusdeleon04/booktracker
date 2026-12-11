import { Link } from 'react-router'
import { Globe2, Lock } from 'lucide-react'
import { FORMATS, when } from '../../lib/social'

/**
 * One publication in a profile grid: a small typed sheet. The text is shown exactly as written
 * (line breaks kept, never summarised or rewritten); only its length is cropped by the tile.
 */
export default function PostTile({ pub, mine = false }) {
  const kind = pub.kind || 'escrito'
  const quote = kind === 'momento'
  const hidden = pub.withdrawn || pub.audience === 'private'
  return (
    <Link
      to={`/tertulia/escritos/${pub.id}`}
      className="manuscript typewriter-sheet letter-marfil group relative flex aspect-[4/5] min-w-0 flex-col overflow-hidden rounded-[4px] p-4 transition hover:-translate-y-0.5 hover:shadow-xl md:p-6"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="typed truncate text-[10.5px] font-bold tracking-[0.12em] uppercase opacity-70">{FORMATS[kind]?.label}</span>
        {mine && (hidden ? <Lock size={12} className="shrink-0 opacity-60" aria-label="Privado" /> : pub.public ? <Globe2 size={12} className="shrink-0 opacity-60" aria-label="Público" /> : null)}
      </div>
      <h3 className="typed line-clamp-2 text-[13px] leading-snug font-bold tracking-[0.06em] uppercase md:text-[14px]">{pub.title}</h3>
      <p
        className={`typed relative mt-2 min-h-0 flex-1 overflow-hidden text-[12.5px] leading-[1.65] break-words whitespace-pre-line md:text-[13.5px] ${quote ? '!font-serif text-[14px] italic md:text-[15px]' : ''}`}
      >
        {quote && <span aria-hidden="true">« </span>}
        {pub.preview}
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[var(--sheet)] to-transparent" aria-hidden="true" />
      </p>
      <p className="typed mt-2 truncate text-[11px] opacity-60">{when(pub.publishedAt)}</p>
    </Link>
  )
}
