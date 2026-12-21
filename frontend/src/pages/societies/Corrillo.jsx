import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Pin, Reply, Trash2 } from 'lucide-react'
import { KINDS, ROLE_LABEL, SEALS } from '../../lib/societies/cave'
import { societiesApi } from '../../lib/societies/api'
import { useSociety } from './shared'
import BookPicker, { BookLine } from './BookPicker'
import PoemPicker, { PieceBody } from './PoemPicker'

const POLL_MS = 4000
const fmtTime = (iso) => {
  const d = new Date(iso)
  const today = new Date()
  const hm = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === today.toDateString() ? hm : `${d.toLocaleDateString('es', { day: 'numeric', month: 'short' })} · ${hm}`
}

function Note({ m, byId, canModerate, onSeal, onReply, onDelete, onPin }) {
  if (m.deleted) return <p className="soc-gone">Este mensaje se borró.</p>
  const parent = m.replyTo ? byId[m.replyTo] : null
  return (
    <article className={`soc-note is-${m.kind}${m.mine ? ' is-mine' : ''}`} aria-label={`${m.author}, ${fmtTime(m.createdAt)}`}>
      <div className="soc-note-head"><b>{m.author}</b><span>{fmtTime(m.createdAt)}</span>{m.pinned && <Pin size={12} aria-label="Anclado" />}</div>
      {m.replyTo && <p className="soc-reply">↩ {parent ? (parent.deleted ? 'mensaje borrado' : `${parent.author}: ${parent.body}`) : 'mensaje anterior'}</p>}
      <PieceBody text={m.body} meta={m.meta} />
      <BookLine meta={m.meta} />
      <div className="soc-note-foot">
        {SEALS.map((s) => (
          <button key={s.id} type="button" className="soc-sealbtn" aria-pressed={m.mySeals.includes(s.id)} aria-label={`${s.label}: ${s.hint}`} title={s.hint} onClick={() => onSeal(m, s.id)}>
            <span aria-hidden="true">{s.glyph}</span>{m.seals[s.id] ? <span>{m.seals[s.id]}</span> : null}
          </button>
        ))}
        <button type="button" className="soc-sealbtn is-tool" onClick={() => onReply(m)}><Reply size={13} /> Responder</button>
        {canModerate && <button type="button" className="soc-sealbtn is-tool" onClick={() => onPin(m)}><Pin size={13} /> {m.pinned ? 'Soltar' : 'Anclar'}</button>}
        {(m.mine || canModerate) && <button type="button" className="soc-sealbtn is-tool" onClick={() => onDelete(m)}><Trash2 size={13} /> Borrar</button>}
      </div>
    </article>
  )
}

/** Composer shared by the chat and by «Escribir algo nuevo». */
export function Composer({ society, topicId, topics, onTopic, onSent, replyTo, onCancelReply, fixedKind, initialKind }) {
  const [kind, setKind] = useState(fixedKind || initialKind || 'text')
  const [body, setBody] = useState('')
  const [meta, setMeta] = useState({ title: '', author: '', page: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const key = useRef(null)
  const [byHand, setByHand] = useState(false)
  const [piece, setPiece] = useState(null) // a poem picked from Poesía or from my writings
  const importing = (kind === 'poem' || kind === 'verse') && !byHand
  const ready = importing ? !!piece && (kind === 'poem' || piece.lines?.length > 0) : !!body.trim()
  const send = async () => {
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    key.current = key.current || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    try {
      const sent = await societiesApi.send(society.id, { topicId, kind, body: importing ? '' : body, meta: importing ? piece : kind === 'text' || kind === 'verse' ? undefined : meta, replyTo: replyTo?.id, clientKey: key.current })
      key.current = null
      setBody('')
      setMeta({ title: '', author: '', page: '' })
      setPiece(null)
      onSent?.(sent)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const richer = kind !== 'text' && kind !== 'verse'
  return (
    <div className={`soc-composer is-${kind}`}>
      {replyTo && <div className="soc-replying"><span>Respondiendo a {replyTo.author}</span><button type="button" className="soc-sealbtn is-tool" style={{ color: 'var(--text-2)' }} onClick={onCancelReply}>Cancelar</button></div>}
      <div className="soc-row" role="group" aria-label="Tipo de mensaje">
        {KINDS.map((k) => <button key={k.id} type="button" className="soc-chip" aria-pressed={kind === k.id} onClick={() => { if ((k.id === 'poem') !== (kind === 'poem')) setMeta({ title: '', author: '', page: '' }); setPiece(null); setKind(k.id) }} disabled={!!fixedKind && fixedKind !== k.id && fixedKind !== 'reading'}>{k.label}</button>)}
        {topics && (
          <select className="soc-select" style={{ width: 'auto', minHeight: 36, padding: '4px 10px' }} value={topicId} onChange={(e) => onTopic(Number(e.target.value))} aria-label="Tema">
            {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
      </div>
      {richer && !(kind === 'poem' && !byHand) && (
        <div className="soc-row">
          {kind === 'poem' ? (
            <>
              <input className="soc-input" style={{ flex: '2 1 160px' }} placeholder="Título" value={meta.title} maxLength={200} onChange={(e) => setMeta({ ...meta, title: e.target.value })} aria-label="Título" />
              <input className="soc-input" style={{ flex: '2 1 140px' }} placeholder="Autor" value={meta.author} maxLength={200} onChange={(e) => setMeta({ ...meta, author: e.target.value })} aria-label="Autor" />
            </>
          ) : (
            <BookPicker value={meta} onChange={(book) => setMeta({ page: meta.page, title: '', author: '', ...book })} />
          )}
          {kind === 'quote' && <input className="soc-input" style={{ flex: '1 1 70px' }} placeholder="Página" value={meta.page} maxLength={20} onChange={(e) => setMeta({ ...meta, page: e.target.value })} aria-label="Página" />}
        </div>
      )}
      {(kind === 'poem' || kind === 'verse') && (
        <div className="soc-row">
          {importing
            ? <PoemPicker key={kind} societyId={society.id} verse={kind === 'verse'} value={piece} onChange={setPiece} />
            : null}
          <button type="button" className="soc-btn is-quiet" onClick={() => { setByHand(!byHand); setPiece(null) }}>{byHand ? 'Buscar en Poesía' : 'Escribirlo a mano'}</button>
        </div>
      )}
      {!importing && (
        <textarea className="soc-textarea" value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} aria-label="Escribe tu mensaje"
        placeholder={kind === 'verse' || kind === 'poem' ? 'Un verso por línea…' : kind === 'quote' ? 'La cita…' : kind === 'book' ? '¿Qué opinas de este libro?' : 'Escribe en el corrillo…'}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send() } }} />
      )}
      {error && <p className="soc-error" role="alert" style={{ margin: 0 }}>{error}</p>}
      <div className="soc-row" style={{ justifyContent: 'space-between' }}>
        <span className="soc-muted soc-mono" style={{ fontSize: 12 }}>Ctrl + Enter para enviar</span>
        <button type="button" className="soc-btn" disabled={!ready || busy} onClick={send}>{busy ? 'Enviando…' : 'Enviar'}</button>
      </div>
    </div>
  )
}

/** El corrillo: un cuaderno compartido sobre la mesa. Temas como marcapáginas, sellos en vez de «me gusta». */
export default function Corrillo() {
  const { society, reload } = useSociety()
  const [params, setParams] = useSearchParams()
  const topics = society.topics
  const general = topics.find((t) => t.general) || topics[0]
  const topicId = Number(params.get('tema')) || general.id
  const topic = topics.find((t) => t.id === topicId) || general
  const [messages, setMessages] = useState([])
  const [pinned, setPinned] = useState(null)
  const [error, setError] = useState(null)
  const [replyTo, setReplyTo] = useState(null)
  const [loading, setLoading] = useState(true)
  const feed = useRef(null)
  const stick = useRef(true)
  const canModerate = society.role === 'captain' || society.role === 'guardian'
  const byId = useMemo(() => Object.fromEntries(messages.map((m) => [m.id, m])), [messages])

  const merge = useCallback((incoming) => {
    setMessages((cur) => {
      const map = new Map(cur.map((m) => [m.id, m]))
      incoming.forEach((m) => map.set(m.id, m))
      return [...map.values()].sort((a, b) => a.id - b.id)
    })
  }, [])

  useEffect(() => {
    let live = true
    setLoading(true)
    setMessages([])
    setPinned(null)
    setReplyTo(null)
    societiesApi.messages(society.id, { topic: topic.id }).then((r) => {
      if (!live) return
      setMessages(r.messages)
      setPinned(r.pinned)
      setLoading(false)
      stick.current = true
    }).catch((e) => live && (setError(e.message), setLoading(false)))
    return () => { live = false }
  }, [society.id, topic.id])

  // Polling: only what is newer than the last message, while the tab is visible.
  const lastId = useRef(0)
  lastId.current = messages.length ? messages[messages.length - 1].id : 0
  useEffect(() => {
    const tick = async () => {
      if (document.visibilityState !== 'visible' || loading) return
      try {
        const r = await societiesApi.messages(society.id, { topic: topic.id, after: lastId.current })
        if (r.messages.length) merge(r.messages)
      } catch { /* a missed poll is harmless */ }
    }
    const t = setInterval(tick, POLL_MS)
    return () => clearInterval(t)
  }, [society.id, topic.id, loading, merge])

  useEffect(() => {
    const el = feed.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [messages])
  useEffect(() => { reload() }, [topic.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = () => {
    const el = feed.current
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }
  const replace = (m) => setMessages((cur) => cur.map((x) => (x.id === m.id ? m : x)))
  const onSeal = async (m, seal) => { try { replace(await societiesApi.seal(society.id, m.id, seal)) } catch (e) { setError(e.message) } }
  const onDelete = async (m) => { try { await societiesApi.removeMessage(society.id, m.id); replace({ id: m.id, topicId: m.topicId, deleted: true, createdAt: m.createdAt, replyTo: m.replyTo }); if (pinned?.id === m.id) setPinned(null) } catch (e) { setError(e.message) } }
  const onPin = async (m) => { try { await societiesApi.pin(society.id, m.id, !m.pinned); const r = await societiesApi.messages(society.id, { topic: topic.id }); setMessages(r.messages); setPinned(r.pinned) } catch (e) { setError(e.message) } }

  return (
    <div className="soc-chat">
      <nav className="soc-marks" aria-label="Temas (marcapáginas)">
        {topics.map((t) => (
          <button key={t.id} type="button" className="soc-mark" aria-current={t.id === topic.id} onClick={() => setParams(t.general ? {} : { tema: t.id })}>
            <span>{t.name}</span>{t.unread > 0 && t.id !== topic.id && <i aria-label={`${t.unread} sin leer`}>{t.unread}</i>}
          </button>
        ))}
      </nav>
      <section className="soc-board" aria-label={`Tema: ${topic.name}`}>
        <div className="soc-board-head">
          <h1 className="soc-title" style={{ fontSize: 28 }}>{topic.name}</h1>
          {society.motto && <p className="soc-muted" style={{ margin: 0, fontStyle: 'italic' }}>{society.motto}</p>}
        </div>
        {pinned && <div className="soc-pinned"><b className="soc-mono" style={{ fontSize: 12 }}>ANCLADO · {pinned.author}</b><br />{pinned.body}</div>}
        <div className="soc-feed" ref={feed} onScroll={onScroll} role="log" aria-live="polite" aria-label="Mensajes">
          {loading && <p className="soc-muted">Abriendo el cuaderno…</p>}
          {!loading && messages.length === 0 && <p className="soc-muted" style={{ textAlign: 'center', margin: 'auto', fontStyle: 'italic', fontSize: 20 }}>Una hoja en blanco. Sé quien rompa el silencio.</p>}
          {messages.map((m) => (m.kind === 'system'
            ? <p key={m.id} className="soc-system">{m.body}</p>
            : <Note key={m.id} m={m} byId={byId} canModerate={canModerate} onSeal={onSeal} onReply={setReplyTo} onDelete={onDelete} onPin={onPin} />))}
        </div>
        {error && <p className="soc-error" role="alert" style={{ padding: '0 16px' }}>{error}</p>}
        <Composer society={society} topicId={topic.id} replyTo={replyTo} onCancelReply={() => setReplyTo(null)}
          onSent={(m) => { stick.current = true; merge([m]); setReplyTo(null) }} />
      </section>
      <aside className="soc-side" aria-label="En la mesa">
        <h3>En la mesa</h3>
        {society.roster.map((p) => <div key={p.userId} className="soc-person"><span>{p.name}</span>{p.role !== 'member' && <span className="soc-kicker">{ROLE_LABEL[p.role]}</span>}</div>)}
        <p className="soc-muted" style={{ fontSize: 14, marginTop: 14 }}>🕯 me conmovió · ✒ bien escrito · ⚓ gran argumento · ❓ quiero debatir</p>
      </aside>
    </div>
  )
}
