import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ROLE_LABEL } from '../../lib/societies/cave'
import { societiesApi } from '../../lib/societies/api'
import { useSociety } from './shared'

/** Pantalla 18 · Ajustes y salida: tu seudónimo, el nombre y el lema de la casa, salir o disolver. */
export default function Ajustes() {
  const { society, reload, setSociety } = useSociety()
  const navigate = useNavigate()
  const guardian = society.role !== 'member'
  const [alias, setAlias] = useState(society.alias || '')
  const [name, setName] = useState(society.name)
  const [motto, setMotto] = useState(society.motto)
  const [confirm, setConfirm] = useState('')
  const [note, setNote] = useState(null)
  const [error, setError] = useState(null)
  const run = async (fn, ok) => { setError(null); setNote(null); try { await fn(); if (ok) setNote(ok) } catch (e) { setError(e.message) } }
  return (
    <main className="soc-wrap is-narrow">
      <p className="soc-kicker">Pantalla 18</p>
      <h1 className="soc-title" style={{ fontSize: 'clamp(2rem, 6vw, 3rem)' }}>Ajustes</h1>
      <p className="soc-muted">Tu cargo: {ROLE_LABEL[society.role]}.</p>
      {note && <p role="status" style={{ color: 'var(--gold)' }}>{note}</p>}
      {error && <p className="soc-error" role="alert">{error}</p>}
      <section className="soc-card" style={{ margin: '16px 0' }}>
        <label className="soc-field"><span>Tu seudónimo en esta sociedad</span>
          <input className="soc-input" value={alias} maxLength={40} onChange={(e) => setAlias(e.target.value)} placeholder="Déjalo vacío para usar tu nombre" /></label>
        <button className="soc-btn is-small" onClick={() => run(async () => setSociety(await societiesApi.editMe(society.id, alias)), 'Seudónimo guardado.')}>Guardar seudónimo</button>
      </section>
      {guardian && (
        <section className="soc-card" style={{ margin: '16px 0' }}>
          <label className="soc-field"><span>Nombre de la sociedad</span><input className="soc-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
          <label className="soc-field"><span>Lema</span><input className="soc-input" value={motto} maxLength={160} onChange={(e) => setMotto(e.target.value)} /></label>
          <button className="soc-btn is-small" onClick={() => run(async () => { await societiesApi.edit(society.id, { name, motto }); await reload() }, 'Guardado.')}>Guardar</button>
        </section>
      )}
      <section className="soc-card" style={{ margin: '16px 0' }}>
        <h2 className="soc-title" style={{ fontSize: 24, marginBottom: 8 }}>Salir de la sociedad</h2>
        <p className="soc-muted">{society.role === 'captain' ? 'Si sales, la capitanía pasa a un Guardián (o al miembro más antiguo). Si eres la última persona, la sociedad se cierra.' : 'Tus mensajes se quedan con tu nombre.'}</p>
        <button className="soc-btn is-danger is-small" onClick={() => { if (window.confirm('¿Salir de la sociedad?')) run(async () => { await societiesApi.leave(society.id); navigate('/tertulia/sociedades', { replace: true }) }) }}>Salir</button>
      </section>
      {society.role === 'captain' && (
        <section className="soc-card" style={{ margin: '16px 0', borderColor: 'var(--danger)' }}>
          <h2 className="soc-title" style={{ fontSize: 24, marginBottom: 8 }}>Disolver la sociedad</h2>
          <p className="soc-muted">Se borran para todos los mensajes, el himno, el escudo y el cuaderno. No se puede deshacer. Escribe el nombre exacto: <b>{society.name}</b></p>
          <input className="soc-input" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Nombre de la sociedad para confirmar" style={{ marginBottom: 10 }} />
          <button className="soc-btn is-danger is-small" disabled={confirm !== society.name} onClick={() => run(async () => { await societiesApi.dissolve(society.id, confirm); navigate('/tertulia/sociedades', { replace: true }) })}>Disolver para siempre</button>
        </section>
      )}
    </main>
  )
}
