import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { BookOpen } from 'lucide-react'
import { Spinner } from '../../components/ui/Bits'
import { Avatar } from '../../components/social/SocialBits'
import BookCover from '../../components/social/BookCover'
import { bookGiftsApi, bookPublicationsApi, when } from '../../lib/social'
import { tertuliaBooks as copy } from '../../lib/copy'

const BOXES = {
  feed: { label: copy.feed, load: (p) => bookPublicationsApi.list({ scope: 'feed', ...p }), kind: 'publicado', empty: copy.emptyFeed },
  mine: { label: copy.mine, load: (p) => bookPublicationsApi.list({ scope: 'mine', ...p }), kind: 'publicado', empty: copy.emptyMine },
  recibidos: { label: copy.received, load: (p) => bookGiftsApi.list({ box: 'inbox', ...p }), kind: 'obsequio', empty: copy.emptyReceived },
  enviados: { label: copy.sentBox, load: (p) => bookGiftsApi.list({ box: 'sent', ...p }), kind: 'obsequio', empty: copy.emptySent },
}

function BookCard({ item, kind, box }) {
  const person = box === 'recibidos' ? item.sender : box === 'feed' ? item.author : null
  const unread = box === 'recibidos' && !item.readAt
  const to = `/tertulia/libros/${kind}/${item.id}`
  return (
    <Link to={to} className="group flex gap-4 rounded-[24px] border border-line bg-surface p-4 transition hover:border-line-strong">
      <div className="w-24 shrink-0 sm:w-28">
        <BookCover url={item.cover?.url} title={item.title} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="kicker mb-1">
          {copy.chapters(item.chapters)} · {item.words} palabras
        </p>
        <h2 className="font-display text-xl leading-tight break-words">{item.title}</h2>
        {item.subtitle && <p className="text-sm text-ink-2">{item.subtitle}</p>}
        {item.authorName && <p className="mt-1 text-sm text-ink-3">{copy.by(item.authorName)}</p>}
        {person && (
          <p className="mt-3 flex items-center gap-2 text-xs text-ink-2">
            <Avatar person={person} size={20} /> {person.name} · {when(item.sentAt || item.publishedAt)}
          </p>
        )}
        {box === 'mine' && (
          <p className="mt-3 text-xs text-ink-3">
            {item.withdrawn ? 'Retirado' : item.audience === 'friends' ? 'Para tus amigos' : 'Privado'}
            {item.downloadAllowed ? ' · descarga permitida' : ''}
          </p>
        )}
        {box === 'enviados' && (
          <p className="mt-3 text-xs text-ink-3">
            Para {item.recipients.map((r) => r.person.name).join(', ')} · {when(item.sentAt)}
          </p>
        )}
        {unread && <span className="mt-3 inline-block rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-medium">Sin abrir</span>}
      </div>
    </Link>
  )
}

/** The Tertulia's books: friends' published books, yours, and the gifts you received or sent. */
export default function Books() {
  const [params, setParams] = useSearchParams()
  const box = BOXES[params.get('caja')] ? params.get('caja') : 'feed'
  const cfg = BOXES[box]
  const [state, setState] = useState({ status: 'loading', items: [], more: false })

  const load = useCallback(
    async (offset = 0) => {
      try {
        const res = await cfg.load({ offset, limit: 12 })
        const more = res.more ?? res.next != null
        setState((s) => ({ status: 'ready', items: offset ? [...s.items, ...res.items] : res.items, more }))
      } catch (err) {
        setState({ status: 'error', items: [], more: false, error: err.message })
      }
    },
    [cfg],
  )
  useEffect(() => {
    setState({ status: 'loading', items: [], more: false })
    load(0)
  }, [load])

  return (
    <div>
      <header className="mb-8">
        <p className="kicker mb-3">Tertulia</p>
        <h1 className="font-display text-[2.4rem] leading-[1] font-light md:text-[3.4rem]">
          Libros <em className="display-wonk">de la casa</em>
        </h1>
        <p className="mt-3 max-w-xl text-ink-2">Los que tus amigos han publicado, los que te han enviado y los que tú has sacado del estudio.</p>
      </header>
      <div className="mb-8 flex flex-wrap items-center gap-2">
        {Object.entries(BOXES).map(([k, b]) => (
          <button key={k} className="chip" data-active={box === k} onClick={() => setParams(k === 'feed' ? {} : { caja: k })}>
            {b.label}
          </button>
        ))}
        <Link to="/estudio" className="btn btn-sm ml-auto">
          <BookOpen size={14} /> Ir al estudio
        </Link>
      </div>
      {state.status === 'loading' && (
        <div className="flex items-center gap-2 py-10 text-ink-2">
          <Spinner /> Abriendo los estantes…
        </div>
      )}
      {state.status === 'error' && <p className="text-ember">{state.error}</p>}
      {state.status === 'ready' && state.items.length === 0 && (
        <div className="rounded-[28px] border border-dashed border-line-strong px-6 py-14 text-center">
          <h2 className="font-display text-2xl">{cfg.empty[0]}</h2>
          <p className="mx-auto mt-2 max-w-md text-ink-2">{cfg.empty[1]}</p>
        </div>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        {state.items.map((it) => (
          <BookCard key={`${box}-${it.id}`} item={it} kind={cfg.kind} box={box} />
        ))}
      </div>
      {state.more && (
        <div className="mt-8 flex justify-center">
          <button className="btn" onClick={() => load(state.items.length)}>
            Ver más
          </button>
        </div>
      )}
    </div>
  )
}
