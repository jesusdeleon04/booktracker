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
      {error && <p className="soc-error" role="alert">{error}</p>}
      <p className="soc-muted" style={{ marginTop: 22, fontSize: 15 }}>Debates con dos bandos, turnos de réplica y resultado: pronto.</p>
    </main>
  )
}
