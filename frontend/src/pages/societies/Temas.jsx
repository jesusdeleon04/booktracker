import { useState } from 'react'
import { Link } from 'react-router'
import { HOUSE_TOPICS_FALLBACK } from '../../lib/societies/cave'
import { societiesApi } from '../../lib/societies/api'
import { useSociety } from './shared'

/** Pantalla 6 · Temas y debates: la pizarra con los temas de la casa. (Los debates formales con bandos llegan después.) */
export default function Temas() {
  const { society, reload, base } = useSociety()
  const guardian = society.role !== 'member'
  const [name, setName] = useState('')
  const [error, setError] = useState(null)
  const [wish, setWish] = useState('')
  const [verse, setVerse] = useState(society.dayVerse?.body || '')
  const [verseAuthor, setVerseAuthor] = useState(society.dayVerse?.author || '')
  const run = async (action) => {
    setError(null)
    try { await action(); await reload(); return true } catch (e) { setError(e.message); return false }
  }
  const have = new Set(society.topics.map((t) => t.name.toLowerCase()))
  const add = async (n) => {
    setError(null)
    try { await societiesApi.addTopic(society.id, n); setName(''); await reload() } catch (e) { setError(e.message) }
  }
  const remove = async (t) => {
    setError(null)
    try { await societiesApi.removeTopic(society.id, t.id); await reload() } catch (e) { setError(e.message) }
  }
  return (
    <main className="soc-wrap is-narrow">
      <p className="soc-kicker">Pantalla 6</p>
      <h1 className="soc-title" style={{ fontSize: 'clamp(2rem, 6vw, 3rem)' }}>Temas y debates</h1>
      <p className="soc-muted">Cada tema es una mesa del corrillo. Toca uno para conversar.</p>
      <ul className="soc-list">
        {society.topics.map((t) => (
          <li key={t.id} className="soc-item">
            <Link to={`${base}/corrillo${t.general ? '' : `?tema=${t.id}`}`} style={{ textDecoration: 'none', flex: 1 }}>
              <strong className="soc-title" style={{ fontSize: 24 }}>{t.name}</strong>{t.unread > 0 && <span className="soc-badge" style={{ position: 'static', display: 'inline-grid', marginLeft: 8 }}>{t.unread}</span>}
            </Link>
            {guardian && !t.general && <button className="soc-btn is-quiet is-small" onClick={() => remove(t)} aria-label={`Quitar el tema ${t.name}`}>Quitar</button>}
          </li>
        ))}
      </ul>
      {guardian && (
        <div className="soc-card" style={{ marginTop: 22 }}>
          <h2 className="soc-title" style={{ fontSize: 22, marginBottom: 10 }}>Abrir una mesa nueva</h2>
          <div className="soc-row" role="group" aria-label="Temas sugeridos">
            {HOUSE_TOPICS_FALLBACK.filter((t) => !have.has(t.toLowerCase())).map((t) => <button key={t} type="button" className="soc-chip" onClick={() => add(t)}>+ {t}</button>)}
          </div>
          <form className="soc-row" style={{ marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) add(name) }}>
            <input className="soc-input" style={{ maxWidth: 260 }} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Un tema propio" aria-label="Tema propio" />
            <button className="soc-btn is-small" type="submit" disabled={!name.trim()}>Añadir</button>
          </form>
        </div>
      )}
      {society.topicProposals.length > 0 && (
        <section aria-label="Temas propuestos">
          <h2 className="soc-title" style={{ fontSize: 22, marginTop: 22 }}>{guardian ? 'Temas propuestos' : 'Tus propuestas'}</h2>
          <ul className="soc-list">
            {society.topicProposals.map((p) => (
              <li key={p.id} className="soc-item">
                <span style={{ flex: 1 }}><strong>{p.name}</strong> <span className="soc-muted">· {p.by}</span></span>
                {guardian && <button className="soc-btn is-small" onClick={() => run(() => societiesApi.approveTopic(society.id, p.id))} aria-label={`Aprobar el tema ${p.name}`}>Aprobar</button>}
                <button className="soc-btn is-quiet is-small" onClick={() => run(() => societiesApi.dropTopicProposal(society.id, p.id))} aria-label={`Descartar el tema ${p.name}`}>{p.mine ? 'Retirar' : 'Descartar'}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!guardian && (
        <form className="soc-row" style={{ marginTop: 18 }} onSubmit={async (e) => { e.preventDefault(); if (wish.trim() && await run(() => societiesApi.proposeTopic(society.id, wish))) setWish('') }}>
          <input className="soc-input" style={{ maxWidth: 260 }} value={wish} maxLength={40} onChange={(e) => setWish(e.target.value)} placeholder="Proponer un tema" aria-label="Proponer un tema" />
          <button className="soc-btn is-small" type="submit" disabled={!wish.trim()}>Proponer</button>
        </form>
      )}
      {guardian && (
        <form className="soc-card" style={{ marginTop: 22 }} onSubmit={(e) => { e.preventDefault(); run(() => societiesApi.setDayVerse(society.id, verse, verseAuthor)) }}>
          <h2 className="soc-title" style={{ fontSize: 22, marginBottom: 10 }}>Verso del día</h2>
          <textarea className="soc-textarea" value={verse} maxLength={600} onChange={(e) => setVerse(e.target.value)} aria-label="Verso del día" placeholder="Escríbelo tal como quieres que se lea. Vacío: se quita de la portada." />
          <input className="soc-input" style={{ margin: '10px 0' }} value={verseAuthor} maxLength={120} onChange={(e) => setVerseAuthor(e.target.value)} aria-label="Autor del verso" placeholder="Autor (opcional)" />
          <button className="soc-btn is-small" type="submit">Fijar en la portada</button>
        </form>
      )}
      {error && <p className="soc-error" role="alert">{error}</p>}
      <p className="soc-muted" style={{ marginTop: 22, fontSize: 15 }}>Debates con dos bandos, turnos de réplica y resultado: pronto.</p>
    </main>
  )
}
