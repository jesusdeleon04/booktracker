import { useState } from 'react'
import { ROLE_LABEL } from '../../lib/societies/cave'
import { societiesApi } from '../../lib/societies/api'
import { useSociety } from './shared'

/** Pantalla 17 · Miembros: las sillas alrededor de la mesa. */
export default function Miembros() {
  const { society, setSociety } = useSociety()
  const [error, setError] = useState(null)
  const guardian = society.role !== 'member'
  const captain = society.role === 'captain'
  const run = async (fn) => { setError(null); try { setSociety(await fn()) } catch (e) { setError(e.message) } }
  return (
    <main className="soc-wrap is-narrow">
      <p className="soc-kicker">Pantalla 17</p>
      <h1 className="soc-title" style={{ fontSize: 'clamp(2rem, 6vw, 3rem)' }}>Miembros</h1>
      <p className="soc-muted">{society.members} {society.members === 1 ? 'persona' : 'personas'} en la mesa. Hay una silla vacía: el poeta del mes llegará pronto.</p>
      {error && <p className="soc-error" role="alert">{error}</p>}
      <ul className="soc-list">
        {society.roster.map((m) => (
          <li key={m.userId} className="soc-item">
            <span><strong className="soc-title" style={{ fontSize: 22 }}>{m.name}</strong>{m.realName && <span className="soc-muted"> ({m.realName})</span>}<br /><span className="soc-kicker">{ROLE_LABEL[m.role]}</span></span>
            <span className="soc-row">
              {captain && m.role !== 'captain' && (
                <>
                  <button className="soc-btn is-quiet is-small" onClick={() => run(() => societiesApi.setRole(society.id, m.userId, m.role === 'guardian' ? 'member' : 'guardian'))}>{m.role === 'guardian' ? 'Quitar de Guardián' : 'Nombrar Guardián'}</button>
                  <button className="soc-btn is-quiet is-small" onClick={() => { if (window.confirm(`¿Ceder la capitanía a ${m.name}? Pasarás a ser Guardián.`)) run(() => societiesApi.setRole(society.id, m.userId, 'captain')) }}>Ceder capitanía</button>
                </>
              )}
              {guardian && m.role !== 'captain' && (captain || m.role === 'member') && (
                <button className="soc-btn is-danger is-small" onClick={() => { if (window.confirm(`¿Expulsar a ${m.name}?`)) run(() => societiesApi.expel(society.id, m.userId)) }}>Expulsar</button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </main>
  )
}
