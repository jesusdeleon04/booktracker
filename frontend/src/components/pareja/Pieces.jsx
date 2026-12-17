import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Pause, Play, Trash2 } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { EnvelopeCard } from '../social/SocialBits'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import { A } from '../../lib/pareja/album'
import { KINDS, dayLabel, tilt } from '../../lib/pareja/kinds'
import Sound, { spotifyRef } from './Sound'

/** A letter as a sealed (or opened) envelope. */
export function Sealed({ letter }) {
  return <EnvelopeCard letter={letter} from={{ name: letter.authorName }} open={letter.mine || letter.read} />
}

/** A private photo: fetched with the session, shown from memory. */
export function usePhoto(url) {
  const [src, setSrc] = useState(null)
  useEffect(() => {
    if (!url) return undefined
    let alive = true
    let made = null
    parejaApi.photoUrl(url).then((u) => {
      made = u
      if (alive) setSrc(u)
    }).catch(() => {})
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [url])
  return src
}

function Photo({ url, ...rest }) {
  const src = usePhoto(url)
  return src ? <img src={src} alt="" {...rest} /> : <div className="blank" />
}

const excerpt = (text, n = 140) => {
  const t = (text || '').replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n)}…` : t
}

/** A collectible piece of the universe. Never a row: every kind has its own shape. */
export function Piece({ obj, onOpen }) {
  const Icon = KINDS[obj.kind]?.icon
  const style = { '--tilt': `${tilt(obj.id)}deg` }
  const open = () => onOpen?.(obj)
  let body
  if (obj.kind === 'photo') {
    body = (
      <figure className="piece-polaroid">
        <Photo url={obj.photoUrl} />
        <figcaption>{obj.body || obj.title || dayLabel(obj.happenedOn)}</figcaption>
      </figure>
    )
  } else if (obj.kind === 'quote') {
    body = (
      <div className="piece-slip">
        <blockquote>«{excerpt(obj.body || obj.title, 120)}»</blockquote>
        {obj.source && <p className="mt-3 font-mono text-[11px] tracking-widest uppercase opacity-70">{obj.source}</p>}
      </div>
    )
  } else if (obj.kind === 'song') {
    body = (
      <div className="piece-vinyl" aria-label={obj.title}>
        {obj.music?.artworkUrl ? <img src={obj.music.artworkUrl} alt="" referrerPolicy="no-referrer" className="h-[34%] w-[34%] rounded-full object-cover" />
          : <span className="label">{excerpt(obj.title, 28)}<br />{excerpt(obj.source, 20)}</span>}
      </div>
    )
  } else if (obj.kind === 'milestone') {
    body = (
      <div className="piece-medal">
        <div>
          {Icon && <Icon size={20} className="mx-auto mb-1 opacity-70" />}
          <p className="pareja-title text-lg leading-tight">{excerpt(obj.title || obj.body, 44)}</p>
          {obj.happenedOn && <p className="mt-1 font-mono text-[10px]">{dayLabel(obj.happenedOn)}</p>}
        </div>
      </div>
    )
  } else if (obj.kind === 'video') {
    body = (
      <div className="piece-ticket">
        <p className="font-mono text-[10px] tracking-widest uppercase opacity-70">{T.piece.kinds.video}</p>
        <p className="pareja-title mt-1 text-xl leading-tight">{excerpt(obj.title, 60)}</p>
        {obj.body && <p className="mt-2 text-sm opacity-80">{excerpt(obj.body, 80)}</p>}
      </div>
    )
  } else {
    body = (
      <div className="piece-note">
        {obj.title && <p className="pareja-title text-xl leading-tight">{obj.title}</p>}
        <p className="mt-1 text-[15px] leading-snug">{excerpt(obj.body, 150)}</p>
        {obj.happenedOn && <p className="mt-3 font-mono text-[10px] opacity-60">{dayLabel(obj.happenedOn)}</p>}
      </div>
    )
  }
  return (
    <button type="button" className="pareja-piece" style={style} onClick={open} aria-label={`${T.piece.kinds[obj.kind]}: ${obj.title || excerpt(obj.body, 40)}`}>
      {obj.kind !== 'song' && obj.kind !== 'milestone' && <span className="pin" aria-hidden="true" />}
      {body}
    </button>
  )
}

/** 30-second preview from the catalog. Stops when the dialog closes. */
function Preview({ url }) {
  const audio = useRef(null)
  const [playing, setPlaying] = useState(false)
  useEffect(() => () => audio.current?.pause(), [])
  const toggle = () => {
    if (!audio.current) {
      audio.current = new Audio(url)
      audio.current.onended = () => setPlaying(false)
    }
    if (playing) audio.current.pause()
    else audio.current.play().catch(() => setPlaying(false))
    setPlaying(!playing)
  }
  return <button type="button" className="btn btn-sm w-fit" onClick={toggle}>{playing ? <Pause size={14} /> : <Play size={14} />} {playing ? T.music.pause : T.music.play}</button>
}

/** The piece, whole. Its author may take it back. */
export function PieceDialog({ obj, onClose, onWithdraw, onPaste, readOnly }) {
  const src = usePhoto(obj?.photoUrl)
  return (
    <Dialog
      open={!!obj}
      onClose={onClose}
      title={obj ? T.piece.kinds[obj.kind] : ''}
      footer={obj && !readOnly ? (
        <>
          {obj.mine && <button className="btn text-ember" onClick={() => onWithdraw(obj)}><Trash2 size={14} /> {T.piece.withdraw}</button>}
          {onPaste && <button className="btn btn-primary" onClick={() => onPaste(obj)}>{A.paste}</button>}
        </>
      ) : null}
    >
      {obj && (
        <div className="grid gap-3">
          {src && <img src={src} alt="" className="mx-auto max-h-[60dvh] rounded" />}
          {obj.music?.artworkUrl && <img src={obj.music.artworkUrl} alt="" referrerPolicy="no-referrer" className="mx-auto h-40 w-40 rounded-full object-cover shadow-lg" />}
          {obj.music?.previewUrl && <Preview url={obj.music.previewUrl} />}
          {obj.title && <p className="font-display text-2xl">{obj.title}</p>}
          {obj.body && <p className="leading-relaxed whitespace-pre-wrap">{obj.body}</p>}
          {obj.source && <p className="text-sm text-ink-2">{obj.source}</p>}
          {obj.kind === 'song' && spotifyRef(obj.url) && <Sound key={obj.id} spotify={spotifyRef(obj.url)} />}
          {obj.url && (
            <a href={obj.url} target="_blank" rel="noopener noreferrer nofollow" className="btn btn-sm w-fit"><ExternalLink size={14} /> {obj.music ? T.music.open : obj.url.replace(/^https?:\/\//, '').slice(0, 48)}</a>
          )}
          <p className="font-mono text-[11px] text-ink-3">{obj.authorName}{obj.happenedOn ? ` · ${dayLabel(obj.happenedOn)}` : ''}</p>
        </div>
      )}
    </Dialog>
  )
}
