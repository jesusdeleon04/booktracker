import { useEffect, useState } from 'react'
import { societiesApi } from '../../lib/societies/api'
import { useSociety } from './shared'

/** Pantalla 15 · Cuaderno de actas: la memoria de la sociedad, del hecho más nuevo al más viejo. */
export default function Actas() {
  const { society } = useSociety()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { societiesApi.events(society.id).then(setRows).catch((e) => setError(e.message)) }, [society.id])
  return (
    <main className="soc-wrap is-narrow">
      <p className="soc-kicker">Pantalla 15</p>
      <h1 className="soc-title" style={{ fontSize: 'clamp(2rem, 6vw, 3rem)' }}>Cuaderno de actas</h1>
      {error && <p className="soc-error">{error}</p>}
      {rows && rows.length === 0 && <p className="soc-muted">Todavía no hay nada anotado.</p>}
      <ol className="soc-timeline">
        {(rows || []).map((e) => (
          <li key={e.id}>
            <span className="soc-kicker">{new Date(e.at).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
            <p style={{ margin: '2px 0 0' }}>{e.text}</p>
          </li>
        ))}
      </ol>
    </main>
  )
}
