import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { atlasApi } from '../../lib/atlas/api'
import { CATEGORIES, categoryCounts } from '../../lib/atlas/sky'
import Sky from '../../components/atlas/Sky'
import Cover from '../../components/atlas/Cover'
import { EntityCard, EntityList } from '../../components/atlas/Cards'
import { FindingsTray, OrphansTray } from '../../components/atlas/Trays'
import { OriginLegend } from '../../components/atlas/Origin'
import '../../components/atlas/atlas.css'

const Views = lazy(() => import('../../components/atlas/Views'))

const TABS = [
  ['', 'Portada'],
  ['fichas', 'Fichas'],
  ['constelacion', 'Relaciones'],
  ['cronologia', 'Cronología'],
  ['resonancias', 'Resonancias'],
  ['hallazgos', 'Hallazgos'],
  ['huerfanos', 'Huérfanos'],
]

/** The Atlas of one book, in its own observatory (`.atlas-root`): nothing of the rest of the app changes. */
export default function Atlas() {
  const { bookId, vista = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const [summary, setSummary] = useState(null)
  const [entities, setEntities] = useState([])
  const [findings, setFindings] = useState([])
  const [orphans, setOrphans] = useState([])
  const [run, setRun] = useState(null)
  const [error, setError] = useState('')
  const cat = CATEGORIES.find((c) => c.key === params.get('cat'))
  const open = params.get('ficha')

  const load = useCallback(async () => {
    try {
      const [s, e] = await Promise.all([atlasApi.summary(bookId), atlasApi.entities(bookId)])
      setSummary(s)
      setEntities(e?.entities || [])
      setError('')
    } catch (err) {
      setError(err?.status === 404 ? 'Este libro no existe o no es tuyo.' : 'No se pudo abrir el Atlas.')
    }
  }, [bookId])
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (vista === 'hallazgos') atlasApi.findings(bookId).then((d) => setFindings(d?.findings || [])).catch(() => {})
    if (vista === 'huerfanos') atlasApi.orphans(bookId).then((d) => setOrphans(d?.orphans || [])).catch(() => {})
  }, [vista, bookId])

  const analyze = async () => {
    let r = await atlasApi.analyze(bookId)
    setRun(r)
    while (r && (r.status === 'queued' || r.status === 'running')) {
      await new Promise((ok) => setTimeout(ok, 400))
      r = await atlasApi.run(r.id) // polling also moves the work on
      setRun(r)
    }
    load()
  }

  const byId = useMemo(() => Object.fromEntries(entities.map((e) => [e.id, e])), [entities])
  const shown = cat ? entities.filter((e) => cat.kinds.includes(e.kind)) : entities
  const openCard = (e) => setParams((p) => (p.set('ficha', String(e.id)), p))
  const counts = categoryCounts(summary)
  const current = open && byId[open]

  return (
    <div className="atlas-root">
      <Sky />
      <div className="atlas-wrap">
        <header className="atlas-bar">
          <Link to={`/estudio/libro/${bookId}`} className="atlas-btn">← Volver al libro</Link>
          <span className="atlas-local">IA local · tus textos no salen de la app</span>
          <button type="button" className="atlas-btn is-primary" onClick={analyze} disabled={run && (run.status === 'running' || run.status === 'queued')}>
            {run && (run.status === 'running' || run.status === 'queued') ? `Leyendo… ${Math.round((run.progress || 0) * 100)} %` : 'Leer el libro'}
          </button>
        </header>
        <p className="atlas-eyebrow">Atlas narrativo</p>
        <h1 className="atlas-title">{summary ? `${summary.entities} fichas · ${summary.relations} relaciones` : 'Atlas'}</h1>
        {error && <p className="atlas-hint" role="alert">{error}</p>}
        <nav className="atlas-tabs" aria-label="Vistas del Atlas">
          {TABS.map(([k, t]) => (
            <Link key={k} to={`/estudio/libro/${bookId}/atlas${k ? `/${k}` : ''}`} aria-current={vista === k ? 'page' : undefined}>
              {t}
              {k === 'hallazgos' && summary?.findings ? ` · ${summary.findings}` : ''}
            </Link>
          ))}
        </nav>
        <OriginLegend />

        {current && (
          <EntityCard bookId={bookId} entity={current} onChanged={load} onClose={() => setParams((p) => (p.delete('ficha'), p))} />
        )}

        {!current && vista === '' && (
          <Cover title="La obra" counts={counts} inboxCount={summary?.inbox || 0}
            onOpen={(c) => nav(c.view === 'lista' ? `/estudio/libro/${bookId}/atlas/fichas?cat=${c.key}` : `/estudio/libro/${bookId}/atlas/${c.view}`)}
            onInbox={async (text) => {
              await atlasApi.inbox(bookId, text)
              load()
            }} />
        )}
        {!current && vista === 'fichas' && (
          <section>
            <div className="atlas-seg" role="group" aria-label="Categorías">
              <button type="button" aria-pressed={!cat} onClick={() => setParams({})}>Todas</button>
              {CATEGORIES.filter((c) => c.kinds.length).map((c) => (
                <button key={c.key} type="button" aria-pressed={cat?.key === c.key} onClick={() => setParams({ cat: c.key })}>
                  {c.title}
                </button>
              ))}
            </div>
            <EntityList entities={shown} onOpen={openCard} />
          </section>
        )}
        {!current && vista === 'hallazgos' && (
          <FindingsTray findings={findings} entities={byId} onEdit={(id) => setParams({ ficha: String(id) })}
            onAct={async (f, action) => {
              await atlasApi.finding(bookId, f.id, action)
              setFindings((l) => (action === 'postpone' ? l.map((x) => (x.id === f.id ? { ...x, status: 'pospuesto' } : x)) : l.filter((x) => x.id !== f.id)))
            }} />
        )}
        {!current && vista === 'huerfanos' && (
          <OrphansTray orphans={orphans} onAct={async (o, action) => {
            await atlasApi.orphan(bookId, o.id, action)
            setOrphans((l) => l.filter((x) => x.id !== o.id))
          }} />
        )}
        {!current && ['constelacion', 'cronologia', 'resonancias'].includes(vista) && (
          <Suspense fallback={<p className="atlas-hint">Abriendo…</p>}>
            <Views vista={vista} bookId={bookId} entities={entities} onOpen={openCard} />
          </Suspense>
        )}
      </div>
    </div>
  )
}
