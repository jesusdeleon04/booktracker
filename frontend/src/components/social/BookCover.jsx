import { useEffect, useState } from 'react'
import { BookOpen } from 'lucide-react'
import { privateBlobUrl } from '../../lib/social'

/** A shared book's cover (fetched with the session, kept in memory) or a plain paper stand-in. */
export default function BookCover({ url, title, className = '' }) {
  const [src, setSrc] = useState(null)
  useEffect(() => {
    if (!url) return
    let alive = true
    let made
    privateBlobUrl(url)
      .then((u) => {
        made = u
        if (alive) setSrc(u)
        else URL.revokeObjectURL(u)
      })
      .catch(() => {})
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [url])
  return src ? (
    <img src={src} alt="" className={`aspect-[2/3] w-full rounded-[3px] object-cover shadow-[0_10px_24px_-12px_rgba(0,0,0,0.6)] ${className}`} />
  ) : (
    <div className={`manuscript letter-marfil grid aspect-[2/3] w-full place-items-center rounded-[3px] p-3 text-center shadow-[0_10px_24px_-12px_rgba(0,0,0,0.6)] ${className}`} aria-hidden="true">
      <div>
        <BookOpen size={20} className="mx-auto mb-2 opacity-60" />
        <span className="typed text-[12px] leading-tight font-bold tracking-[0.1em] uppercase">{title}</span>
      </div>
    </div>
  )
}
