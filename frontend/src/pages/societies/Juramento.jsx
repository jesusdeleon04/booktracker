import { useCallback, useEffect, useState } from 'react'
import { societiesApi } from '../../lib/societies/api'
import { useSociety } from './shared'

const fmtDate = (iso) => new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'long' })

/** Pantalla 9 · Juramento e invitaciones: el pergamino y las cartas lacradas. */
export default function Juramento() {
  const { society, reload } = useSociety()
  const guardian = society.role !== 'member'
  const [invites, setInvites] = useState([])
  const [days, setDays] = useState(7)
  const [uses, setUses] = useState(1)
  const [editing, setEditing] = useState(false)
  const [oath, setOath] = useState(society.oath)
  const [error, setError] = useState(null)
  const [copied, setCopied] = useState(null)
  const load = useCallback(() => (guardian ? societiesApi.invites(society.id).then(setInvites).catch((e) => setError(e.message)) : null), [guardian, society.id])
  useEffect(() => { load() }, [load])
  const link = (code) => `${window.location.origin}/tertulia/sociedades/invitacion/${code}`
  const create = async () => { setError(null); try { await societiesApi.createInvite(society.id, { days, uses }); await load() } catch (e) { setError(e.message) } }
  const revoke = async (i) => { try { await societiesApi.revokeInvite(society.id, i.id); await load() } catch (e) { setError(e.message) } }
  const copy = async (code) => {
    try { await navigator.clipboard.writeText(link(code)); setCopied(code) } catch { setCopied(null); setError('No se pudo copiar: selecciona el enlace a mano.') }
  }
  const saveOath = async () => { try { await societiesApi.edit(society.id, { oath }); await reload(); setEditing(false) } catch (e) { setError(e.message) } }
  return (
    <main className="soc-wrap is-narrow">
      <p className="soc-kicker">Pantalla 9</p>
      <h1 className="soc-title" style={{ fontSize: 'clamp(2rem, 6vw, 3rem)' }}>Juramento e invitaciones</h1>
      {!editing ? <div className="soc-oath">{society.oath}</div> : (
        <div style={{ margin: '18px 0' }}>
          <textarea className="soc-textarea" style={{ minHeight: 160 }} value={oath} maxLength={1200} onChange={(e) => setOath(e.target.value)} aria-label="Juramento" />
          <div className="soc-row" style={{ marginTop: 8 }}><button className="soc-btn is-small" onClick={saveOath}>Guardar</button><button className="soc-btn is-quiet is-small" onClick={() => setEditing(false)}>Cancelar</button></div>
        </div>
      )}
      {guardian && !editing && <button className="soc-btn is-quiet is-small" onClick={() => setEditing(true)}>Reescribir el juramento</button>}
      {error && <p className="soc-error" role="alert">{error}</p>}
      {guardian ? (
        <section style={{ marginTop: 28 }}>
          <h2 className="soc-title" style={{ fontSize: 26 }}>Cartas lacradas</h2>
          <p className="soc-muted">Cada invitación es un enlace que caduca. Quien lo abra lee el juramento y rompe el sello para entrar.</p>
          <div className="soc-row" style={{ margin: '12px 0' }}>
            <label className="soc-row"><span className="soc-muted">Válida</span>
              <select className="soc-select" style={{ width: 'auto' }} value={days} onChange={(e) => setDays(Number(e.target.value))}>{[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} {d === 1 ? 'día' : 'días'}</option>)}</select></label>
            <label className="soc-row"><span className="soc-muted">Personas</span>
              <select className="soc-select" style={{ width: 'auto' }} value={uses} onChange={(e) => setUses(Number(e.target.value))}>{[1, 2, 5, 10, 30].map((d) => <option key={d} value={d}>{d}</option>)}</select></label>
            <button className="soc-btn" onClick={create}>Lacrar una invitación</button>
          </div>
          <ul className="soc-list">
            {invites.length === 0 && <li className="soc-muted">No hay invitaciones vigentes.</li>}
            {invites.map((i) => (
              <li key={i.id} className="soc-envelope">
                <code>{link(i.code)}</code>
                <span style={{ fontSize: 14 }}>{i.usable ? `Caduca el ${fmtDate(i.expiresAt)} · ${i.uses} de ${i.maxUses} usos` : 'Caducó o ya se usó'}</span>
                <span className="soc-row">
                  {i.usable && <button className="soc-btn is-small" onClick={() => copy(i.code)}>{copied === i.code ? 'Copiado' : 'Copiar enlace'}</button>}
                  <button className="soc-btn is-quiet is-small" style={{ color: 'var(--paper-ink)', borderColor: 'rgba(43,27,15,.4)' }} onClick={() => revoke(i)}>Revocar</button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : <p className="soc-muted" style={{ marginTop: 24 }}>Solo el Capitán y los Guardianes pueden invitar.</p>}
    </main>
  )
}
