import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Plus } from 'lucide-react'
import { Spinner } from '../../components/ui/Bits'
import { societiesApi } from '../../lib/societies/api'
import { Crest, TopBar } from './shared'

/** Pantalla 1 · Mis sociedades: un sello de cera por cada una. */
export default function Lista() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [code, setCode] = useState('')
  const navigate = useNavigate()
  useEffect(() => {
    societiesApi.mine().then(setData).catch((e) => setError(e.message))
  }, [])
  const cleanCode = (v) => v.trim().replace(/^.*\/invitacion\//, '').replace(/[?#].*$/, '')
  return (
    <>
      <TopBar to="/tertulia" label="Tertulia" />
      <main className="soc-wrap">
        <p className="soc-kicker">Tertulia</p>
        <h1 className="soc-title" style={{ fontSize: 'clamp(2.2rem, 6vw, 3.4rem)' }}>Secret Societies</h1>
        <p className="soc-muted" style={{ maxWidth: '36rem' }}>Cuartos cerrados donde unas pocas personas leen, escriben y discuten. Solo se entra por invitación.</p>
        <div className="soc-row" style={{ marginTop: 16 }}>
          <Link to="fundar" className="soc-btn"><Plus size={16} /> Fundar una sociedad</Link>
        </div>
        <form className="soc-row" style={{ marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); if (cleanCode(code)) navigate(`invitacion/${encodeURIComponent(cleanCode(code))}`) }}>
          <input className="soc-input" style={{ maxWidth: 320 }} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Tengo una invitación: pega el código o el enlace" aria-label="Código de invitación" />
          <button className="soc-btn is-ghost" type="submit" disabled={!cleanCode(code)}>Abrir invitación</button>
        </form>
        {error && <p className="soc-error">{error}</p>}
        {!data && !error && <div style={{ marginTop: 32 }}><Spinner /></div>}
        {data && data.societies.length === 0 && (
          <div className="soc-empty">
            <p className="soc-title" style={{ fontSize: 26 }}>Aún no perteneces a ninguna</p>
            <p className="soc-muted">Funda la tuya o pídele a alguien su invitación lacrada.</p>
          </div>
        )}
        {data && data.societies.length > 0 && (
          <>
            <ul className="soc-seals" style={{ listStyle: 'none', padding: 0 }}>
              {data.societies.map((s) => (
                <li key={s.id}>
                  <Link to={String(s.id)} className="soc-seal-card" aria-label={`${s.name}${s.unread ? `, ${s.unread} mensajes sin leer` : ''}`}>
                    {s.unread > 0 && <span className="soc-badge">{s.unread > 99 ? '99+' : s.unread}</span>}
                    <Crest society={s} big />
                    <span className="soc-title">{s.name}</span>
                    {s.motto && <span className="soc-muted" style={{ fontStyle: 'italic' }}>{s.motto}</span>}
                    <span className="soc-kicker">{s.members} {s.members === 1 ? 'miembro' : 'miembros'}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="soc-muted" style={{ marginTop: 18, fontSize: 14 }}>Perteneces a {data.societies.length} de {data.limit} sociedades posibles.</p>
          </>
        )}
      </main>
    </>
  )
}
