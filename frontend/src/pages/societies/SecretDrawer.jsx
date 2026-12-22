import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { Plus, X } from 'lucide-react'
import { useEscape, useFocusTrap } from '../../components/ui/Dialog'
import { Spinner } from '../../components/ui/Bits'
import { societiesApi } from '../../lib/societies/api'
import { inviteCode } from '../../lib/societies/cave'
import { Crest } from './shared'
import './societies.css'

/** How long the daylight of the office takes to go out before the other side appears. */
export const CROSSING_MS = 650

/** The sealed drawer behind the hidden door: my societies, an invitation, or founding one. */
export default function SecretDrawer({ onClose }) {
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [code, setCode] = useState('')
  const [crossing, setCrossing] = useState(false)
  const panel = useRef(null)
  const timer = useRef(null)
  useEscape(true, onClose)
  useFocusTrap(panel, true)
  useEffect(() => {
    societiesApi.mine().then(setData).catch((e) => setError(e.message))
    return () => clearTimeout(timer.current)
  }, [])

  const cross = (path) => {
    if (crossing) return
    setCrossing(true)
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    import('./Societies').catch(() => {}) // so no daylight spinner appears on the other side
    timer.current = setTimeout(() => navigate(path), still ? 0 : CROSSING_MS)
  }
  const clean = inviteCode(code)

  return createPortal(
    <div className="soc-root soc-drawer-layer">
      <div className="soc-drawer-shade" onClick={onClose} />
      <div className="soc-drawer" ref={panel} role="dialog" aria-modal="true" aria-label="Secret Societies">
        <button type="button" className="soc-drawer-close" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        <span className="soc-wax" aria-hidden="true" />
        <h2 className="soc-title">Secret Societies</h2>

        <section aria-label="Mis sociedades">
          <p className="soc-kicker">Mis sociedades</p>
          {!data && !error && <Spinner />}
          {error && <p className="soc-error" role="alert">{error}</p>}
          {data && data.societies.length === 0 && <p className="soc-muted">Aún no perteneces a ninguna sociedad.</p>}
          {data && data.societies.length > 0 && (
            <ul className="soc-drawer-seals">
              {data.societies.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => cross(`/tertulia/sociedades/${s.id}`)} aria-label={`Entrar en ${s.name}${s.unread ? `, ${s.unread} mensajes sin leer` : ''}`}>
                    <Crest society={s} big />
                    <span>{s.name}</span>
                    {s.unread > 0 && <i>{s.unread > 99 ? '99+' : s.unread}</i>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Tengo una invitación o fundar">
          <p className="soc-kicker">Tengo una invitación</p>
          <form className="soc-row" onSubmit={(e) => { e.preventDefault(); if (clean) cross(`/tertulia/sociedades/invitacion/${encodeURIComponent(clean)}`) }}>
            <input className="soc-input" style={{ flex: '1 1 180px' }} value={code} onChange={(e) => setCode(e.target.value)} placeholder="Pega el código o el enlace" aria-label="Código de invitación" />
            <button className="soc-btn is-ghost" type="submit" disabled={!clean}>Abrir</button>
          </form>
          <button type="button" className="soc-btn" onClick={() => cross('/tertulia/sociedades/fundar')}><Plus size={16} /> Fundar una sociedad</button>
        </section>
      </div>
      {crossing && <div className="soc-dusk" aria-hidden="true" />}
    </div>,
    document.body,
  )
}
