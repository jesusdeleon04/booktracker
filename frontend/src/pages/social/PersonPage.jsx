import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { motion } from 'motion/react'
import { Ban, Check, Feather, Lock, MoreHorizontal, PenLine, Plus, Settings2, UserMinus, UserPlus, Volume2, VolumeX, X } from 'lucide-react'
import { Spinner } from '../../components/ui/Bits'
import { ConfirmDialog } from '../../components/ui/Dialog'
import Cover from '../../components/book/Cover'
import { Avatar } from '../../components/social/SocialBits'
import { BookShelf } from '../../components/social/FavoriteShelf'
import { FollowPersonButton } from '../../components/social/FollowButtons'
import ComposeDialog from '../../components/social/ComposeDialog'
import PostTile, { BookTile, SharedPoemTile } from '../../components/social/PostTile'
import { PoetSeal } from '../../components/poetry/PoetSeal'
import { feedApi, socialApi, when } from '../../lib/social'
import { useSocial } from '../../store/useSocial'
import { useStore } from '../../store/useStore'
import { startLetter } from './Correspondence'

function Stat({ value, label, to }) {
  const inner = (
    <>
      <span className="block font-display text-[1.6rem] leading-none md:text-[2rem]">{value}</span>
      <span className="mt-1 block font-mono text-[10.5px] tracking-[0.12em] text-ink-3 uppercase">{label}</span>
    </>
  )
  return to ? (
    <Link to={to} className="px-4 text-center transition first:pl-0 hover:text-accent md:px-6">
      {inner}
    </Link>
  ) : (
    <div className="px-4 text-center first:pl-0 md:px-6">{inner}</div>
  )
}

/** A reader's profile: header with figures and actions, then their publications as a grid of typed sheets. */
export default function PersonPage() {
  const { username } = useParams()
  const navigate = useNavigate()
  const toast = useStore((s) => s.toast)
  const invalidateFriends = useSocial((s) => s.invalidateFriends)
  const refreshSummary = useSocial((s) => s.refreshSummary)
  const [state, setState] = useState({ status: 'loading' })
  const [busy, setBusy] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [menu, setMenu] = useState(false)
  const [compose, setCompose] = useState(false)
  const [tab, setTab] = useState('todo')

  const load = useCallback(() => {
    socialApi
      .person(username)
      .then((p) => setState({ status: 'ready', p }))
      .catch((err) => setState({ status: 'error', error: err.message }))
  }, [username])
  useEffect(() => {
    setState({ status: 'loading' })
    setTab('todo')
    load()
  }, [load])

  const act = async (key, fn, msg) => {
    setBusy(key)
    setMenu(false)
    try {
      await fn()
      if (msg) toast(msg, { tone: 'success' })
      invalidateFriends()
      refreshSummary()
      load()
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const p = state.p
  const posts = p?.posts || []
  const tabs = useMemo(() => {
    if (!p) return []
    const count = (k) => posts.filter((x) => (x.kind || 'escrito') === k).length
    const out = [{ key: 'todo', label: 'Publicaciones', n: (p.postCount ?? posts.length) + (p.books?.length || 0) + (p.sharedPoems?.length || 0) }]
    for (const [k, label] of [['poema', 'Poemas'], ['resena', 'Recomendaciones'], ['momento', 'Lecturas'], ['carta', 'Cartas'], ['escrito', 'Notas']]) {
      if (count(k)) out.push({ key: k, label, n: count(k) })
    }
    if (p.sharedPoems?.length) out.push({ key: 'elegidos', label: 'Poemas que comparto', n: p.sharedPoems.length })
    if (p.books?.length) out.push({ key: 'libros', label: 'Libros', n: p.books.length })
    out.push({ key: 'sobre', label: 'Sobre' })
    return out
  }, [p, posts])

  if (state.status === 'loading')
    return (
      <div className="flex items-center gap-2 py-16 text-ink-2">
        <Spinner /> Abriendo el perfil…
      </div>
    )
  if (state.status === 'error')
    return (
      <div className="py-16 text-center">
        <p className="font-display text-2xl">Este perfil no está disponible</p>
        <p className="mt-2 text-ink-2">{state.error}</p>
        <Link to="/tertulia/amigos" className="btn mt-6">
          Volver a amigos
        </Link>
      </div>
    )
  const rel = p.relationship
  const self = rel === 'self'
  const books = p.books || []
  const chosen = p.sharedPoems || []
  // «Publicaciones» mixes everything that is theirs to show; the other tabs narrow it down.
  const shown = tab === 'todo' ? posts : tab === 'libros' || tab === 'elegidos' ? [] : posts.filter((x) => (x.kind || 'escrito') === tab)
  const showBooks = tab === 'todo' || tab === 'libros'
  const showChosen = tab === 'todo' || tab === 'elegidos'
  const total = shown.length + (showBooks ? books.length : 0) + (showChosen ? chosen.length : 0)
  const locked = p.isPrivate && !self && rel !== 'friends' && p.following !== 'active'
  const poet = { kind: 'user' }

  return (
    <div className="mx-auto max-w-4xl">
      <motion.header initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mb-8 pt-2">
        <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-start">
          <div className="rounded-full p-1 ring-2 ring-accent/60 ring-offset-4 ring-offset-bg">
            <Avatar person={p} size={112} className="sm:!h-[136px] sm:!w-[136px]" />
          </div>
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 sm:justify-start">
              <h1 className="font-display text-[2.2rem] leading-none md:text-[2.8rem]">{p.name}</h1>
              {p.isPoet && <PoetSeal poet={poet} />}
              {p.isPrivate && (
                <span className="inline-flex items-center gap-1 font-mono text-[10.5px] tracking-wide text-ink-3 uppercase">
                  <Lock size={11} /> Perfil privado
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-sm text-ink-3">@{p.username}</p>

            <div className="mt-4 flex justify-center divide-x divide-line sm:justify-start" aria-label="Cifras del perfil">
              <Stat value={(p.postCount ?? posts.length) + (p.books?.length || 0) + (p.sharedPoems?.length || 0)} label="publicaciones" />
              <Stat value={p.followers} label="seguidores" to={self ? '/tertulia/amigos' : undefined} />
              <Stat value={p.followingCount} label="siguiendo" to={self ? '/tertulia/amigos' : undefined} />
            </div>

            {p.bio && <p className="mt-4 font-serif text-[1.1rem] leading-relaxed whitespace-pre-wrap text-ink-2">{p.bio}</p>}
            <p className="mt-2 font-mono text-[11px] text-ink-3">
              {p.followsMe && !self ? 'Te sigue' : ''}
              {p.followsMe && p.friendsSince && !self ? ' · ' : ''}
              {p.friendsSince ? `Amigos desde ${when(p.friendsSince)}` : ''}
            </p>
            {p.affinity?.length > 0 && <p className="mt-1 text-sm text-ink-2">Os une: {p.affinity.join(', ')}</p>}

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              {self ? (
                <>
                  <Link to="/tertulia/ficha" className="btn">
                    <Settings2 size={15} /> Editar perfil
                  </Link>
                  <button className="btn btn-primary" onClick={() => setCompose(true)}>
                    <Plus size={15} /> Nueva publicación
                  </button>
                </>
              ) : (
                <>
                  {rel !== 'blocked' && <FollowPersonButton person={{ ...p, relationship: rel }} onChanged={() => load()} />}
                  {rel === 'friends' && (
                    <button className="btn" onClick={() => act('letter', () => startLetter(navigate, { to: p.id }))} disabled={!!busy}>
                      {busy === 'letter' ? <Spinner size={14} /> : <Feather size={15} />} Correspondencia
                    </button>
                  )}
                  {rel === 'none' && (
                    <button className="btn" onClick={() => act('send', () => socialApi.sendRequest(p.id), 'Solicitud enviada.')} disabled={!!busy}>
                      {busy === 'send' ? <Spinner size={14} /> : <UserPlus size={15} />} Añadir amigo
                    </button>
                  )}
                  {rel === 'pending_out' && (
                    <button className="btn" onClick={() => act('cancel', () => socialApi.cancel(p.requestId), 'Solicitud cancelada.')} disabled={!!busy || !p.requestId}>
                      <X size={15} /> Cancelar solicitud de amistad
                    </button>
                  )}
                  {rel === 'pending_in' && (
                    <>
                      <button className="btn btn-primary" onClick={() => act('accept', () => socialApi.accept(p.requestId), `Ya eres amigo de ${p.name}.`)} disabled={!!busy}>
                        <Check size={15} /> Aceptar amistad
                      </button>
                      <button className="btn" onClick={() => act('decline', () => socialApi.decline(p.requestId))} disabled={!!busy}>
                        Ahora no
                      </button>
                    </>
                  )}
                  {rel === 'blocked' && (
                    <button className="btn" onClick={() => act('unblock', () => socialApi.unblock(p.id), 'Desbloqueado.')} disabled={!!busy}>
                      Desbloquear
                    </button>
                  )}
                  <div className="relative">
                    <button className="btn btn-icon" aria-label="Más opciones" aria-expanded={menu} onClick={() => setMenu(!menu)}>
                      <MoreHorizontal size={16} />
                    </button>
                    {menu && (
                      <div role="menu" className="absolute left-0 z-20 mt-1 w-56 rounded-2xl border border-line bg-surface-2 p-1.5 shadow-xl sm:right-0 sm:left-auto">
                        {rel !== 'blocked' && (
                          <button
                            role="menuitem"
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface"
                            onClick={() => act('mute', () => (p.muted ? feedApi.unmute(p.id) : feedApi.mute(p.id)), p.muted ? 'Ya verás de nuevo lo que publica.' : 'Silenciado: no verás lo que publica en tus feeds.')}
                          >
                            {p.muted ? <Volume2 size={15} /> : <VolumeX size={15} />} {p.muted ? 'Dejar de silenciar' : 'Silenciar'}
                          </button>
                        )}
                        {rel === 'friends' && (
                          <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface" onClick={() => (setMenu(false), setConfirm('remove'))}>
                            <UserMinus size={15} /> Quitar amistad
                          </button>
                        )}
                        {rel !== 'blocked' && (
                          <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-ember hover:bg-surface" onClick={() => (setMenu(false), setConfirm('block'))}>
                            <Ban size={15} /> Bloquear
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </motion.header>

      <nav className="no-scrollbar -mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0" role="tablist" aria-label="Contenido del perfil">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`relative flex shrink-0 items-center gap-2 px-3 py-3 text-sm font-medium transition ${tab === t.key ? 'text-ink' : 'text-ink-3 hover:text-ink-2'}`}
          >
            {t.label}
            {t.n != null && <span className="font-mono text-[10.5px] text-ink-3">{t.n}</span>}
            {tab === t.key && <span className="absolute inset-x-3 -bottom-px h-[2px] bg-accent" />}
          </button>
        ))}
      </nav>

      {tab !== 'sobre' ? (
        total ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-6">
            {shown.map((w) => (
              <PostTile key={w.id} pub={w} mine={self} />
            ))}
            {showBooks && books.map((b) => <BookTile key={`b${b.id}`} book={b} mine={self} />)}
            {showChosen && chosen.map((m) => <SharedPoemTile key={`m${m.id}`} poem={m} />)}
          </div>
        ) : locked ? (
          <div className="rounded-2xl border border-dashed border-line-strong p-8 text-center">
            <Lock className="mx-auto mb-3 text-ink-3" size={22} />
            <p className="font-display text-2xl">Esta cuenta es privada</p>
            <p className="mt-2 text-sm text-ink-2">Sigue a {p.name.split(' ')[0]} y espera su aprobación para ver lo que publica.</p>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-line-strong p-8 text-center">
            <PenLine className="mx-auto mb-3 text-ink-3" size={22} />
            <p className="font-display text-2xl">{self ? 'Aún no has publicado nada' : 'Todavía no hay publicaciones'}</p>
            {self ? (
              <button className="btn btn-primary mt-5" onClick={() => setCompose(true)}>
                <Plus size={15} /> Nueva publicación
              </button>
            ) : (
              <p className="mt-2 text-sm text-ink-2">Lo que publique para todos —o para sus amigos— aparecerá aquí.</p>
            )}
          </div>
        )
      ) : (
        <div className="space-y-12">
          {p.archetype?.name && (
            <section className="text-center">
              <p className="kicker mb-3">{p.name.split(' ')[0]} lee como…</p>
              <h2 className="mx-auto max-w-xl font-display text-[2rem] leading-[1.05] font-medium tracking-[0.03em] text-balance md:text-[2.8rem]" style={{ fontVariant: 'small-caps' }}>
                {p.archetype.name}
              </h2>
              {p.archetype.description && <p className="prose-book mx-auto mt-4 max-w-xl !text-[17px] italic">{p.archetype.description}</p>}
            </section>
          )}
          {p.favoriteBooks?.length > 0 && (
            <section>
              <p className="kicker mb-1">{self ? 'Tu estantería' : 'Su estantería'}</p>
              <h2 className="mb-3 font-display text-2xl">{p.favoriteBooks.length === 1 ? 'El libro que le acompaña' : 'Libros que le acompañan'}</h2>
              <BookShelf books={p.favoriteBooks} />
            </section>
          )}
          {(p.genres?.length > 0 || p.authors?.length > 0) && (
            <section className="grid gap-8 sm:grid-cols-2">
              {p.genres?.length > 0 && (
                <div>
                  <p className="kicker mb-3">Géneros favoritos</p>
                  <div className="flex flex-wrap gap-1.5">
                    {p.genres.map((g) => (
                      <span key={g.key} className="chip !cursor-default">
                        {g.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {p.authors?.length > 0 && (
                <div>
                  <p className="kicker mb-3">Autores de cabecera</p>
                  <p className="font-serif text-[1.1rem] leading-relaxed italic">{p.authors.join(' · ')}</p>
                </div>
              )}
            </section>
          )}
          {p.reading?.length > 0 && (
            <section>
              <p className="kicker mb-3">Leyendo ahora</p>
              <ul className="grid grid-cols-4 gap-4 sm:grid-cols-6">
                {p.reading.map((b, i) => (
                  <li key={i}>
                    <Cover book={b} compact />
                    <p className="mt-2 line-clamp-2 text-xs">{b.title}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!p.archetype && !p.favoriteBooks?.length && !p.genres?.length && !p.authors?.length && !p.reading?.length && (
            <p className="text-center text-sm text-ink-3">{self ? 'Completa tu ficha para que aquí se vea cómo lees.' : 'El resto de su ficha solo lo ven sus amigos.'}</p>
          )}
        </div>
      )}
      {self && tab !== 'sobre' && total > 0 && <p className="mt-8 text-center text-xs text-ink-3">Así ven tu perfil los demás. Lo que lleva candado solo lo ves tú.</p>}

      <ComposeDialog open={compose} onClose={() => setCompose(false)} onPublished={load} />
      <ConfirmDialog
        open={confirm === 'remove'}
        onClose={() => setConfirm(null)}
        onConfirm={() => act('remove', () => socialApi.removeFriend(p.id), `${p.name} ya no está en tu tertulia.`)}
        title="Quitar de tus amigos"
        message="Dejaréis de ver lo que os habéis compartido. Las cartas ya enviadas se quedan en la correspondencia de cada uno."
        confirmLabel="Quitar amistad"
        danger
      />
      <ConfirmDialog
        open={confirm === 'block'}
        onClose={() => setConfirm(null)}
        onConfirm={() => act('block', () => socialApi.block(p.id), 'Bloqueado. No podrá encontrarte ni escribirte.')}
        title={`Bloquear a ${p.name}`}
        message="No podrá encontrarte, enviarte solicitudes ni compartir nada contigo, y termina vuestra amistad si la había. No recibirá ningún aviso. Las cartas que ya tienes se quedan contigo."
        confirmLabel="Bloquear"
        danger
      />
    </div>
  )
}
