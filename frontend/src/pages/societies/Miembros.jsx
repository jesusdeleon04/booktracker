import { useState } from 'react'
import { Link } from 'react-router'
import { societiesApi } from '../../lib/societies/api'
import { ROLE_LABEL } from '../../lib/societies/cave'
import { chairPoet, tenure } from '../../lib/societies/house'
import { Head, useSociety } from './shared'

/** Miembros: una credencial lacrada por persona, y la silla vacía. */
export default function Miembros() {
  const { society, setSociety, reload, base } = useSociety()
  const [error, setError] = useState(null)
  const [verse, setVerse] = useState(society.roster.find((m) => m.mine)?.verse || '')
  const [note, setNote] = useState(null)
  const guardian = society.role !== 'member'
  const captain = society.role === 'captain'
  const run = async (fn) => { setError(null); try { setSociety(await fn()) } catch (e) { setError(e.message) } }
  const saveVerse = async (e) => {
    e.preventDefault()
    setError(null)
    setNote(null)
    try { await societiesApi.myVerse(society.id, verse); await reload(); setNote('Verso guardado.') } catch (err) { setError(err.message) }
  }
  return (
    <main className="soc-wrap">
      <Head title="Miembros">{society.members} {society.members === 1 ? 'persona' : 'personas'} en la mesa y una silla vacía.</Head>
      {error && <p className="soc-error" role="alert">{error}</p>}
      <div className="soc-members">
        <ul className="soc-wood soc-credentials">
          {society.roster.map((m) => (
            <li key={m.userId} className="soc-parch soc-nailed soc-credential">
              <strong>{m.name}</strong>
              {m.realName && <span className="soc-label">({m.realName})</span>}
              <span className="soc-wax" aria-hidden="true">{m.name.slice(0, 1)}</span>
              <span className="soc-plate">{ROLE_LABEL[m.role]}</span>
              <span className="soc-label">{tenure(m.joinedAt)}</span>
              {m.verse && <p className="soc-verse-own">{m.verse}</p>}
              <span className="soc-row soc-center">
                {captain && m.role !== 'captain' && (
                  <>
                    <button type="button" className="soc-btn is-ghost is-small" onClick={() => run(() => societiesApi.setRole(society.id, m.userId, m.role === 'guardian' ? 'member' : 'guardian'))}>{m.role === 'guardian' ? 'Quitar de Guardián' : 'Nombrar Guardián'}</button>
                    <button type="button" className="soc-btn is-ghost is-small" onClick={() => { if (window.confirm(`¿Ceder la capitanía a ${m.name}? Pasarás a ser Guardián.`)) run(() => societiesApi.setRole(society.id, m.userId, 'captain')) }}>Ceder capitanía</button>
                  </>
                )}
                {guardian && !m.mine && m.role !== 'captain' && (captain || m.role === 'member') && (
                  <button type="button" className="soc-btn is-danger is-small" onClick={() => { if (window.confirm(`¿Expulsar a ${m.name}?`)) run(() => societiesApi.expel(society.id, m.userId)) }}>Expulsar</button>
                )}
              </span>
            </li>
          ))}
          {guardian && (
            <li className="soc-invite-slot"><Link to={`${base}/juramento`}><span className="soc-wax" aria-hidden="true" />Invitar miembro</Link></li>
          )}
        </ul>
        <aside className="soc-wood soc-chair" aria-label="La silla vacía">
          <h2 className="soc-plate">La silla vacía</h2>
          <img className="soc-prop" src="/sociedades/silla.jpg" alt="" />
          <p className="soc-brass"><strong>{chairPoet()}</strong></p>
          <p className="soc-label">Poeta del mes</p>
        </aside>
      </div>
      <form className="soc-parch soc-stack" style={{ marginTop: 22 }} onSubmit={saveVerse}>
        <label className="soc-label" htmlFor="my-verse">Tu verso de iniciación</label>
        <textarea id="my-verse" className="soc-textarea" value={verse} maxLength={300} onChange={(e) => setVerse(e.target.value)} placeholder="Escríbelo tal como quieres que se lea." />
        <div className="soc-row">
          <button type="submit" className="soc-btn is-small">Guardar verso</button>
          <Link to={`${base}/ajustes`} className="soc-link">Cambiar tu seudónimo</Link>
          {note && <span role="status">{note}</span>}
        </div>
      </form>
    </main>
  )
}
