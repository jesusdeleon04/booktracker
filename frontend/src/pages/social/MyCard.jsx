import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Eye, ImagePlus } from 'lucide-react'
import { SectionHead, Spinner } from '../../components/ui/Bits'
import { ShelfEditor } from '../../components/social/FavoriteShelf'
import { tertulia } from '../../lib/copy'
import { Avatar } from '../../components/social/SocialBits'
import { prepareCover } from '../../lib/poetryCloud'
import { socialApi } from '../../lib/social'
import { useStore } from '../../store/useStore'

const shelfCopy = tertulia.shelf
const LEVELS = { everyone: 'Todo el mundo', friends: 'Solo mis amigos', nobody: 'Nadie' }
const FIELDS = [
  ['showGenres', 'Géneros favoritos'],
  ['showAuthors', 'Autores favoritos'],
  ['showReading', 'Lo que estoy leyendo'],
]

/** "Tu ficha": the public literary card and its privacy. */
export default function MyCard() {
  const toast = useStore((s) => s.toast)
  const [me, setMe] = useState(null)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [view, setView] = useState('perfil')
  const fileRef = useRef(null)

  useEffect(() => {
    socialApi
      .me()
      .then((m) => {
        setMe(m)
        setForm({ displayName: m.displayName, username: m.username, bio: m.bio, favoriteBookIds: m.favoriteBooks.map((b) => b.bookId), privacy: m.privacy })
      })
      .catch((err) => setError(err.message))
  }, [])

  if (error) return <p className="text-ink-2">No se pudo cargar tu ficha: {error}</p>
  if (!form)
    return (
      <div className="flex items-center gap-2 text-ink-2">
        <Spinner /> Cargando tu ficha…
      </div>
    )

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const setPrivacy = (patch) => setForm((f) => ({ ...f, privacy: { ...f.privacy, ...patch } }))
  const save = async (e) => {
    e?.preventDefault()
    setSaving(true)
    try {
      const m = await socialApi.updateMe(form)
      setMe(m)
      toast('Ficha guardada.', { tone: 'success' })
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setSaving(false)
    }
  }
  const avatarAction = async (fn) => {
    setUploading(true)
    try {
      setMe(await fn())
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setUploading(false)
    }
  }
  const onFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) avatarAction(async () => socialApi.uploadAvatar(await prepareCover(file, 512)))
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-3xl">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="kicker mb-3">Editar perfil</p>
          <h1 className="font-display text-[2.4rem] leading-[1] font-light md:text-[3.2rem]">
            Cómo te <em className="display-wonk">presentas</em>
          </h1>
        </div>
        <Link to={`/tertulia/lector/${me.username}`} className="btn">
          <Eye size={15} /> Ver como me ven
        </Link>
      </header>

      <div className="mb-8 flex gap-1.5" role="tablist" aria-label="Qué editar">
        {[['perfil', 'Perfil'], ['privacidad', 'Privacidad']].map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} className="chip" data-active={view === k} onClick={() => setView(k)}>
            {label}
          </button>
        ))}
      </div>

      {view === 'perfil' && (
      <>
      <section className="mb-10 rounded-3xl border border-line bg-surface/50 p-5 md:p-6">
        <div className="flex flex-col gap-6 sm:flex-row">
          <div className="flex flex-col items-center gap-3">
            <Avatar person={me} size={96} />
            <div className="flex flex-col gap-1.5">
              <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                {uploading ? <Spinner size={13} /> : <ImagePlus size={14} />} Subir foto
              </button>
              {me.googleAvatar && me.avatarMode !== 'google' && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => avatarAction(() => socialApi.updateMe({ avatarMode: 'google' }))}>
                  Usar la de Google
                </button>
              )}
              {me.avatarMode !== 'none' && (me.googleAvatar || me.hasCustomAvatar) && (
                <button type="button" className="btn btn-sm btn-ghost text-ink-3" onClick={() => avatarAction(() => socialApi.updateMe({ avatarMode: 'none' }))}>
                  Solo iniciales
                </button>
              )}
              {me.hasCustomAvatar && (
                <button type="button" className="btn btn-sm btn-ghost text-ink-3" onClick={() => avatarAction(() => socialApi.deleteAvatar())}>
                  Borrar mi foto
                </button>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={onFile} />
          </div>
          <div className="min-w-0 flex-1 space-y-4">
            <label className="block">
              <span className="kicker mb-1.5 block">Nombre visible</span>
              <input className="field" maxLength={80} value={form.displayName} placeholder={me.googleName || 'Tu nombre'} onChange={(e) => set({ displayName: e.target.value })} />
              {me.googleName && <span className="mt-1 block text-xs text-ink-3">En Google te llamas «{me.googleName}». Lo que escribas aquí tiene prioridad y Google no lo cambiará.</span>}
            </label>
            <label className="block">
              <span className="kicker mb-1.5 block">Nombre de usuario</span>
              <span className="relative block">
                <span className="absolute top-1/2 left-3.5 -translate-y-1/2 font-mono text-ink-3">@</span>
                <input className="field pl-8 font-mono" maxLength={24} value={form.username} onChange={(e) => set({ username: e.target.value.toLowerCase() })} pattern="[a-z0-9][a-z0-9_.]{1,22}[a-z0-9]" title="3 a 24 caracteres: letras, números, «_» o «.»" />
              </span>
            </label>
            <label className="block">
              <span className="kicker mb-1.5 block">Sobre ti</span>
              <textarea className="field" rows={3} maxLength={400} value={form.bio} onChange={(e) => set({ bio: e.target.value })} placeholder="Qué lees, qué escribes, qué te conmueve…" />
            </label>
          </div>
        </div>
      </section>

      <section className="mb-10">
        <SectionHead kicker={shelfCopy.kicker} title={shelfCopy.title} subtitle={shelfCopy.sub} />
        <ShelfEditor
          ids={form.favoriteBookIds}
          onChange={(ids) => set({ favoriteBookIds: ids })}
          visible={form.privacy.showBooks !== 'nobody'}
          onVisible={(on) => setPrivacy({ showBooks: on ? 'friends' : 'nobody' })}
          level={form.privacy.showBooks === 'everyone' ? 'everyone' : 'friends'}
          onLevel={(level) => setPrivacy({ showBooks: level })}
        />
        <p className="mt-4 text-xs text-ink-3">
          Tus géneros y autores favoritos se editan en tu <Link to="/perfil" className="text-dusk underline">perfil lector</Link>.
        </p>
      </section>

      </>
      )}

      {view === 'privacidad' && (
      <section className="mb-10 rounded-3xl border border-line bg-surface/50 p-5 md:p-6">
        <SectionHead kicker="Privacidad" title="Quién te encuentra y qué ve" />
        <label className="flex items-start gap-3 py-2">
          <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={form.privacy.discoverable} onChange={(e) => setPrivacy({ discoverable: e.target.checked })} />
          <span>
            <span className="block font-medium">Aparecer en la búsqueda por nombre y @usuario</span>
            <span className="block text-sm text-ink-3">Si lo desactivas, solo te verán tus amigos y quien tenga una solicitud contigo.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 py-2">
          <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={!!form.privacy.isPrivate} onChange={(e) => setPrivacy({ isPrivate: e.target.checked })} />
          <span>
            <span className="block font-medium">Perfil privado: aprobar quién me sigue</span>
            <span className="block text-sm text-ink-3">
              Por defecto cualquiera puede seguirte. Con el perfil privado cada seguidor espera tu aprobación y tus poemas públicos solo los leen tus amigos y quien apruebes.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 py-2">
          <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={form.privacy.emailLookup} onChange={(e) => setPrivacy({ emailLookup: e.target.checked })} />
          <span>
            <span className="block font-medium">Permitir que me encuentren escribiendo mi correo exacto</span>
            <span className="block text-sm text-ink-3">
              Tu correo{me.email ? <> (<span className="font-mono">{me.email}</span>)</> : null} nunca se muestra a nadie: solo lo ves tú. Sirve para que quien ya lo conoce pueda encontrarte.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 py-2">
          <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={form.privacy.showWritings !== 'nobody'} onChange={(e) => setPrivacy({ showWritings: e.target.checked ? 'friends' : 'nobody' })} />
          <span>
            <span className="block font-medium">Mostrar «Lo que he escrito» en mi ficha</span>
            <span className="block text-sm text-ink-3">Solo aparecen los escritos que hayas publicado para tus amigos. Los privados y los borradores nunca se muestran.</span>
          </span>
        </label>
        <label className="flex items-start gap-3 py-2">
          <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={!!form.privacy.shareTaste} onChange={(e) => setPrivacy({ shareTaste: e.target.checked })} />
          <span>
            <span className="block font-medium">Que mis lecturas orienten las sugerencias de mis amigos</span>
            <span className="block text-sm text-ink-3">
              Los libros que valoras bien pueden subir en sus sugerencias, siempre sin tu nombre y solo si coinciden varias personas. Con «Mi estantería» oculta no se usan.
            </span>
          </span>
        </label>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {FIELDS.map(([key, label]) => (
            <label key={key} className="block">
              <span className="mb-1 block text-sm text-ink-2">{label}</span>
              <select className="field h-10" value={form.privacy[key]} onChange={(e) => setPrivacy({ [key]: e.target.value })}>
                {Object.entries(LEVELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <p className="mt-4 text-xs text-ink-3">Tu nombre, tu @usuario, tu foto y tu presentación los ve quien puede ver tu ficha. Tus cartas nunca aparecen en ningún perfil.</p>
      </section>
      )}

      <div className="sticky bottom-24 z-10 flex justify-end lg:bottom-6">
        <button className="btn btn-primary h-11 px-6 shadow-[var(--shadow-pop)]" disabled={saving}>
          {saving && <Spinner size={15} />} Guardar ficha
        </button>
      </div>
    </form>
  )
}
