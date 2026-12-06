import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, BookOpen, Download, Send, Trash2 } from 'lucide-react'
import { Spinner } from '../../components/ui/Bits'
import { ConfirmDialog } from '../../components/ui/Dialog'
import { Avatar } from '../../components/social/SocialBits'
import BookCover from '../../components/social/BookCover'
import { AUDIENCES, bookBase, bookGiftsApi, bookPublicationsApi, downloadSharedEpub, longDate, when } from '../../lib/social'
import { api } from '../../lib/api'
import { useStore } from '../../store/useStore'
import { tertuliaBooks as copy, writings as wcopy } from '../../lib/copy'

/** A shared book's page: a published book of a friend (or yours) or a gift. Reading, downloads (only if
 *  the author allowed them), discreet reactions and private replies. */
export default function BookView() {
  const { kind, id } = useParams()
  const navigate = useNavigate()
  const toast = useStore((s) => s.toast)
  const gift = kind === 'obsequio'
  const [state, setState] = useState({ status: 'loading' })
  const [busy, setBusy] = useState(null)
  const [reply, setReply] = useState('')
  const [replyTo, setReplyTo] = useState({})
  const [confirm, setConfirm] = useState(false)

  const load = useCallback(async () => {
    try {
      const book = gift ? await bookGiftsApi.get(id) : await bookPublicationsApi.get(id)
      setState({ status: 'ready', book })
    } catch (err) {
      setState({ status: 'error', error: err.message })
    }
  }, [gift, id])
  useEffect(() => {
    setState({ status: 'loading' })
    load()
  }, [load])

  const act = async (name, fn, done) => {
    setBusy(name)
    try {
      await fn()
      if (done) toast(done, { tone: 'success' })
      await load()
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  const downloadPdf = async (book) => {
    setBusy('pdf')
    try {
      const payload = await api.get(gift ? `/book-gifts/${id}/read-payload` : `/book-publications/${id}/read`)
      const { downloadBookPdf } = await import('../../lib/bookPdf')
      await downloadBookPdf(payload)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(null)
    }
  }

  if (state.status === 'loading')
    return (
      <div className="flex items-center gap-2 py-10 text-ink-2">
        <Spinner /> Abriendo el libro…
      </div>
    )
  if (state.status === 'error')
    return (
      <div className="py-10">
        <p className="text-ember">{state.error}</p>
        <Link to="/tertulia/libros" className="btn mt-4">
          <ArrowLeft size={15} /> Volver a los libros
        </Link>
      </div>
    )
  const book = state.book
  const mine = gift ? book.role === 'sender' : book.mine
  const who = gift ? book.sender : book.author
  const readHref = `/leer/${gift ? 'obsequio-libro' : 'tertulia-libro'}/${book.id}`
  const openRead = async () => {
    if (gift && book.role === 'recipient' && !book.readAt) await bookGiftsApi.read(book.id).catch(() => {})
    navigate(readHref)
  }
  const sendReply = (text, threadUserId) =>
    act('reply', async () => {
      await bookPublicationsApi.comment(book.id, text, threadUserId)
      setReply('')
      setReplyTo((r) => ({ ...r, [threadUserId]: '' }))
    })

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/tertulia/libros" className="btn btn-ghost btn-sm mb-6">
        <ArrowLeft size={15} /> Volver a los libros
      </Link>
      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="w-40 shrink-0 self-center sm:self-start">
          <BookCover url={book.cover?.url} title={book.title} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="kicker mb-2">
            {copy.chapters(book.chapters)} · {book.words} palabras
          </p>
          <h1 className="font-display text-[2rem] leading-tight font-light break-words md:text-[2.6rem]">{book.title}</h1>
          {book.subtitle && <p className="mt-1 text-ink-2">{book.subtitle}</p>}
          {book.authorName && <p className="mt-1 text-ink-3">{copy.by(book.authorName)}</p>}
          {who && (
            <p className="mt-4 flex items-center gap-2 text-sm text-ink-2">
              <Avatar person={who} size={26} />
              {who.username ? (
                <Link to={`/tertulia/lector/${who.username}`} className="underline-offset-4 hover:underline">
                  {who.name}
                </Link>
              ) : (
                who.name
              )}
              · {longDate(book.sentAt || book.publishedAt)}
            </p>
          )}
          {!gift && (
            <p className="mt-1 font-mono text-[11px] text-ink-3">
              Para {AUDIENCES[book.audience].label.toLowerCase()}
              {book.updatedAt ? ` · actualizado ${when(book.updatedAt)}` : ''}
              {book.withdrawn ? ' · retirado' : ''}
            </p>
          )}
          {gift && book.note && (
            <blockquote className="journal mt-5 -rotate-[0.4deg] !py-2 !pl-6 !text-[1.2rem]">
              <p className="whitespace-pre-wrap">{book.note}</p>
            </blockquote>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={openRead}>
              <BookOpen size={15} /> {copy.read}
            </button>
            {book.canDownload && (
              <>
                <button className="btn" disabled={!!busy} onClick={() => act('epub', () => downloadSharedEpub(kind, book.id, book.title))}>
                  {busy === 'epub' ? <Spinner size={14} /> : <Download size={15} />} {busy === 'epub' ? copy.preparing : copy.downloadEpub}
                </button>
                <button className="btn" disabled={!!busy} onClick={() => downloadPdf(book)}>
                  {busy === 'pdf' ? <Spinner size={14} /> : <Download size={15} />} {busy === 'pdf' ? copy.preparing : copy.downloadPdf}
                </button>
              </>
            )}
            {gift && (
              <button className="btn btn-ghost" disabled={!!busy} onClick={() => act('hide', async () => { await bookGiftsApi.hide(book.id); navigate('/tertulia/libros?caja=recibidos') })}>
                {copy.hide}
              </button>
            )}
          </div>
          {!book.canDownload && !mine && <p className="mt-3 text-xs text-ink-3">{copy.noDownload}</p>}
          {mine && !gift && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {book.sourceCategoryId && (
                <Link to={`/estudio/libro/${book.sourceCategoryId}`} className="btn btn-sm">
                  Abrir la ficha del libro
                </Link>
              )}
              <button className="btn btn-sm btn-ghost text-ink-3" onClick={() => setConfirm(true)} aria-label="Eliminar publicación">
                <Trash2 size={14} />
              </button>
            </div>
          )}
          {mine && gift && book.recipients && (
            <ul className="mt-5 space-y-1 text-sm text-ink-2">
              {book.recipients.map((r) => (
                <li key={r.person.id || r.person.name}>
                  {r.person.name} · {r.readAt ? `lo abrió ${when(r.readAt)}` : 'aún sin abrir'}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {!gift && (mine ? (
        <section className="mt-10">
          <p className="kicker mb-3">{wcopy.reactions}</p>
          {book.reactions?.length ? (
            <ul className="mb-6 space-y-1 text-sm text-ink-2">
              {book.reactions.map((r) => (
                <li key={r.person.id}>
                  {r.person.name}: «{r.label}»
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-6 text-sm text-ink-3">Todavía nadie ha reaccionado.</p>
          )}
          <p className="kicker mb-3">{wcopy.replies}</p>
          {book.threads.length === 0 && <p className="text-sm text-ink-3">Nadie te ha escrito aún.</p>}
          <ul className="space-y-6">
            {book.threads.map((t) => (
              <li key={t.reader.id}>
                <p className="mb-2 text-sm font-medium">{t.reader.name}</p>
                <Messages messages={t.messages} onDelete={(mid) => act('del', () => bookPublicationsApi.deleteComment(book.id, mid))} />
                <Reply value={replyTo[t.reader.id] || ''} onChange={(v) => setReplyTo((r) => ({ ...r, [t.reader.id]: v }))} onSend={() => sendReply(replyTo[t.reader.id], t.reader.id)} busy={busy === 'reply'} />
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="mt-10">
          <p className="kicker mb-3">{copy.reactTitle}</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Reacciones">
            {book.reactionOptions.map((o) => (
              <button key={o.key} className="chip" data-active={book.myReaction === o.key} aria-pressed={book.myReaction === o.key} disabled={!!busy} onClick={() => act('react', () => bookPublicationsApi.react(book.id, book.myReaction === o.key ? null : o.key))}>
                {o.label}
              </button>
            ))}
          </div>
          <p className="kicker mt-8 mb-2">{copy.reply}</p>
          {book.threads[0] && <Messages messages={book.threads[0].messages} onDelete={(mid) => act('del', () => bookPublicationsApi.deleteComment(book.id, mid))} />}
          <Reply value={reply} onChange={setReply} onSend={() => sendReply(reply)} busy={busy === 'reply'} />
        </section>
      ))}

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={async () => {
          try {
            await bookPublicationsApi.remove(book.id)
            toast('Publicación eliminada. El libro sigue en tu estudio.', { tone: 'success' })
            navigate('/tertulia/libros?caja=mine')
          } catch (err) {
            toast(err.message, { tone: 'error' })
          }
        }}
        title="Eliminar la publicación"
        message="Se borrará de la Tertulia con sus reacciones y respuestas. Tu libro sigue en el Writer's Studio."
        confirmLabel="Eliminar"
        danger
      />
    </div>
  )
}

function Messages({ messages, onDelete }) {
  return (
    <ul className="mb-3 space-y-2">
      {messages.map((m) => (
        <li key={m.id} className={`flex ${m.mine ? 'justify-end' : ''}`}>
          <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${m.mine ? 'bg-accent-soft' : 'bg-surface-2'}`}>
            <p className="break-words whitespace-pre-wrap">{m.body}</p>
            <p className="mt-1 flex items-center gap-2 font-mono text-[10px] text-ink-3">
              {when(m.createdAt)}
              {m.mine && (
                <button className="underline" onClick={() => onDelete(m.id)} aria-label="Borrar mi mensaje">
                  borrar
                </button>
              )}
            </p>
          </div>
        </li>
      ))}
    </ul>
  )
}

function Reply({ value, onChange, onSend, busy }) {
  return (
    <div className="mt-2">
      <textarea className="field" rows={2} maxLength={1000} value={value} onChange={(e) => onChange(e.target.value)} placeholder={copy.replyPlaceholder} aria-label={copy.reply} />
      <div className="mt-2 flex justify-end">
        <button className="btn btn-sm btn-primary" onClick={onSend} disabled={busy || !value.trim()}>
          {busy ? <Spinner size={13} /> : <Send size={13} />} Enviar
        </button>
      </div>
    </div>
  )
}
