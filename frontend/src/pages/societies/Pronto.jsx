import { Link, useParams } from 'react-router'
import { CAVE_OBJECTS } from '../../lib/societies/cave'
import { useSociety } from './shared'

/** Las pantallas que la cueva ya señala pero aún no están construidas: lo dicen sin esconderse. */
export default function Pronto() {
  const { screen } = useParams()
  const { base } = useSociety()
  const obj = CAVE_OBJECTS.find((o) => o.screen === screen)
  return (
    <main className="soc-wrap is-narrow">
      <div className="soc-soon soc-card">
        <p className="soc-kicker">Pronto</p>
        <h1 className="soc-title" style={{ fontSize: 34, margin: '8px 0' }}>{obj ? obj.label : 'Esta puerta no existe'}</h1>
        <p className="soc-muted">{obj ? `${obj.hint}. Esta pantalla aún no está construida.` : 'No hay nada detrás de esta puerta.'}</p>
        <Link to={base} className="soc-btn is-ghost" style={{ marginTop: 12 }}>Volver a la cueva</Link>
      </div>
    </main>
  )
}
