import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { HOUSE_TOPICS_FALLBACK } from '../../lib/societies/cave'
import { societiesApi } from '../../lib/societies/api'
import { TopBar } from './shared'

const STEPS = ['Nombre', 'Temas de la casa', 'Juramento']

/** Pantalla 2 · Fundar una sociedad: tres pasos en una sola hoja. */
export default function Fundar() {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [motto, setMotto] = useState('')
  const [topics, setTopics] = useState([])
  const [custom, setCustom] = useState('')
  const [oath, setOath] = useState('')
  const [house, setHouse] = useState(HOUSE_TOPICS_FALLBACK)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => {
    societiesApi.mine().then((d) => d.houseTopics && setHouse(d.houseTopics)).catch(() => {})
  }, [])
  const toggle = (t) => setTopics((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : cur.length < 6 ? [...cur, t] : cur))
  const addCustom = () => {
    const t = custom.trim().slice(0, 40)
    if (t && !topics.includes(t) && topics.length < 6) setTopics([...topics, t])
    setCustom('')
  }
  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const s = await societiesApi.found({ name, motto, topics, oath })
      navigate(`/tertulia/sociedades/${s.id}/juramento`, { replace: true })
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <>
      <TopBar to="/tertulia/sociedades" label="Mis sociedades" />
      <main className="soc-wrap is-narrow">
        <p className="soc-kicker">Paso {step + 1} de 3 · {STEPS[step]}</p>
        <h1 className="soc-title" style={{ fontSize: 'clamp(2rem, 6vw, 3rem)', marginBottom: 18 }}>Fundar una sociedad</h1>
        {step === 0 && (
          <div className="soc-card">
            <label className="soc-field"><span>Nombre</span>
              <input className="soc-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Los poetas vivos" /></label>
            <label className="soc-field"><span>Lema (opcional)</span>
              <input className="soc-input" value={motto} maxLength={160} onChange={(e) => setMotto(e.target.value)} placeholder="Carpe diem" /></label>
            <button className="soc-btn" disabled={name.trim().length < 3} onClick={() => setStep(1)}>Continuar</button>
          </div>
        )}
        {step === 1 && (
          <div className="soc-card">
            <p className="soc-muted" style={{ marginTop: 0 }}>Elige de 3 a 6 temas para empezar (siempre existe «General»). Después los cambia el Capitán o los Guardianes.</p>
            <div className="soc-row" role="group" aria-label="Temas de la casa">
              {[...house, ...topics.filter((t) => !house.includes(t))].map((t) => (
                <button key={t} type="button" className="soc-chip" aria-pressed={topics.includes(t)} onClick={() => toggle(t)}>{t}</button>
              ))}
            </div>
            <div className="soc-row" style={{ margin: '16px 0' }}>
              <input className="soc-input" style={{ maxWidth: 240 }} value={custom} maxLength={40} onChange={(e) => setCustom(e.target.value)} placeholder="Un tema propio"
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCustom())} aria-label="Tema propio" />
              <button className="soc-btn is-quiet is-small" type="button" onClick={addCustom}>Añadir</button>
            </div>
            <div className="soc-row">
              <button className="soc-btn is-quiet" onClick={() => setStep(0)}>Atrás</button>
              <button className="soc-btn" disabled={topics.length < 3} onClick={() => setStep(2)}>Continuar ({topics.length} elegidos)</button>
            </div>
          </div>
        )}
        {step === 2 && (
          <div className="soc-card">
            <label className="soc-field"><span>Juramento de la casa (opcional)</span>
              <textarea className="soc-textarea" style={{ minHeight: 150 }} value={oath} maxLength={1200} onChange={(e) => setOath(e.target.value)}
                placeholder="Déjalo vacío para usar el juramento por defecto. Cada persona nueva lo lee al entrar." /></label>
            {error && <p className="soc-error" role="alert">{error}</p>}
            <div className="soc-row">
              <button className="soc-btn is-quiet" onClick={() => setStep(1)}>Atrás</button>
              <button className="soc-btn" disabled={busy} onClick={create}>{busy ? 'Fundando…' : 'Fundar la sociedad'}</button>
            </div>
          </div>
        )}
      </main>
    </>
  )
}
