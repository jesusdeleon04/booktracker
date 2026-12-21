import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Composer } from './Corrillo'
import { useSociety } from './shared'

/** Escribir algo nuevo: poema, cita, libro o verso, en el tema que elijas. */
export default function Escribir() {
  const { society, base } = useSociety()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const kind = params.get('tipo') === 'book' ? 'book' : undefined
  const [topicId, setTopicId] = useState(society.topics.find((t) => !t.general)?.id || society.topics[0].id)
  return (
    <main className="soc-wrap is-narrow">
      <h1 className="soc-title" style={{ fontSize: 'clamp(2rem, 6vw, 3rem)', marginBottom: 16 }}>Escribir algo nuevo</h1>
      <p className="soc-muted">Elige qué compartes y en qué tema. Lo verán solo las personas de la sociedad.</p>
      <div style={{ marginTop: 16, border: '1px solid var(--line)', borderRadius: 18, overflow: 'hidden' }}>
        <Composer initialKind={kind} society={society} topicId={topicId} topics={society.topics} onTopic={setTopicId} onSent={(m) => navigate(['poem', 'quote', 'book', 'verse'].includes(m.kind) ? `${base}/lecturas` : `${base}/corrillo?tema=${m.topicId}`)} />
      </div>
    </main>
  )
}
