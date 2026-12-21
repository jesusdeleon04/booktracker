import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { societiesApi } from '../../lib/societies/api'
import { AuthImg, TopBar } from './shared'

/** Pantalla 9 (cara del invitado) · La carta lacrada: se rompe el sello, se lee el juramento y se entra. */
export default function Invitacion() {
  const { code } = useParams()
  const navigate = useNavigate()
  const [info, setInfo] = useState(null)
  const [error, setError] = useState(null)
  const [alias, setAlias] = useState('')
  const [sworn, setSworn] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    societiesApi.peekInvite(code).then(setInfo).catch((e) => setError(e.message))
  }, [code])
  const enter = async () => {
    setBusy(true)
    setError(null)
    try {
      const s = await societiesApi.join(code, alias.trim())
      navigate(`/tertulia/sociedades/${s.id}`, { replace: true })
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <>
      <TopBar to="/tertulia/sociedades" label="Mis sociedades" />
      <main className="soc-wrap is-narrow">
        {error && !info && (
          <div className="soc-empty"><p className="soc-title" style={{ fontSize: 26 }}>Esta carta no se puede abrir</p><p className="soc-error">{error}</p></div>
        )}
        {info && (
          <>
            <p className="soc-kicker">Una carta lacrada para ti</p>
            <h1 className="soc-title" style={{ fontSize: 'clamp(2rem, 6vw, 3rem)' }}>{info.name}</h1>
            {info.motto && <p className="soc-muted" style={{ fontStyle: 'italic', fontSize: 20 }}>{info.motto}</p>}
            {info.emblem && <AuthImg src={info.emblem} className="soc-crest is-big" style={{ display: 'block', margin: '12px 0' }} />}
            <p className="soc-muted">{info.members} {info.members === 1 ? 'miembro' : 'miembros'}</p>
            {info.already ? (
              <p>Ya perteneces a esta sociedad. <Link to={`/tertulia/sociedades/${info.societyId}`} style={{ color: 'var(--gold)' }}>Entrar a la cueva</Link></p>
            ) : (
              <>
                <div className="soc-oath">{info.oath}</div>
                <label className="soc-field"><span>Tu seudónimo en la sociedad (opcional)</span>
                  <input className="soc-input" value={alias} maxLength={40} onChange={(e) => setAlias(e.target.value)} placeholder="Capitán Nemo" /></label>
                <label className="soc-row" style={{ marginBottom: 16, flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={sworn} onChange={(e) => setSworn(e.target.checked)} style={{ width: 22, height: 22, marginTop: 4 }} />
                  <span>Juro lo que dice el juramento.</span>
                </label>
                {error && <p className="soc-error" role="alert">{error}</p>}
                <button className="soc-btn" disabled={!sworn || busy} onClick={enter}>{busy ? 'Entrando…' : 'Romper el sello y entrar'}</button>
              </>
            )}
          </>
        )}
      </main>
    </>
  )
}
