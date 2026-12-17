import Expandable from '../../components/atlas/Expandable'
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { atlasApi } from '../../lib/atlas/api'
import { bump, useAtlasRevision } from '../../lib/atlas/revision'
import { useAtlasCapabilities } from '../../lib/atlas/capabilities'
import { CATEGORIES, categoryCounts } from '../../lib/atlas/sky'
import { OPEN_MESSAGES, classifyOpenError } from '../../lib/atlas/status'
import Sky from '../../components/atlas/Sky'
import Cover from '../../components/atlas/Cover'
import { EntityCard, EntityList } from '../../components/atlas/Cards'
import CardMap from '../../components/atlas/CardMap'
import LivingCanvas from '../../components/atlas/LivingCanvas'
import NewCard from '../../components/atlas/NewCard'
import { FindingsTray, OrphansTray } from '../../components/atlas/Trays'
import { LayerFilter, inLayer } from '../../components/atlas/Origin'
import Rail from '../../components/atlas/Rail'
import FilterDrawer, { InDrawer } from '../../components/atlas/FilterDrawer'
import '../../components/atlas/atlas.css'

const Views = lazy(() => import('../../components/atlas/Views'))
const Footprint = lazy(() => import('../../components/atlas/Footprint'))
const Manage = lazy(() => import('../../components/atlas/ManageViews'))

const HEADINGS = {
  fichas: ['Fichas', 'Personajes, lugares, temas, notas y símbolos'],
  constelacion: ['Red de vínculos', 'Personajes, acontecimientos, conceptos e ideas'],
  cronologia: ['Cronología', 'El orden del relato y el de la historia'],
  linaje: ['Linaje', 'Parentescos por generaciones, con su base'],
  porque: ['¿Por qué?', 'Causas hacia atrás y consecuencias hacia delante'],
  resonancias: ['Arcos de capítulos', 'Resonancias: lo que vuelve de un capítulo a otro'],
  huella: ['Huella', 'Dónde nace, vuelve y falta cada ficha'],
  tabla: ['Tabla', 'Fichas por capítulos: cuántas veces y cuánto pesa cada cruce'],
  peso: ['Mapa de peso', 'Cada ficha por su enraizamiento en el texto o su densidad en la red'],
  consultas: ['Consultas', 'Co-ocurrencia, proximidad, secuencia y ausencia, con sus pasajes'],
  continuidad: ['Continuidad', 'Tus reglas, contrastadas con el texto'],
  familias: ['Familias semánticas', 'Variantes y campos de una misma idea, cruzados con el texto'],
  historial: ['Historial', 'Cada cambio, y deshacer'],
  ajustes: ['Menús del libro', 'Tus tipos de relación y etapas de trabajo'],
  hallazgos: ['Hallazgos', 'Posibles contradicciones y pistas'],
  huerfanos: ['Huérfanos', 'Citas que perdieron su pasaje'],
}

/** The Atlas of one book, in its own observatory (`.atlas-root`): nothing of the rest of the app changes.
 *  The reading room does not belong here: the only action on the book is to analyse it. */
export default function Atlas() {
  const { bookId, vista = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const nav = useNavigate()
  const caps = useAtlasCapabilities()
  const [summary, setSummary] = useState(null)
  const [entities, setEntities] = useState([])
  const [findings, setFindings] = useState([])
  const [orphans, setOrphans] = useState([])
  const [run, setRun] = useState(null)
  const [problem, setProblem] = useState(null) // null | 'missing' | 'stale' | 'error'
  const [runNote, setRunNote] = useState('')
  const [layer, setLayer] = useState('todo')
  const [poetry, setPoetry] = useState(null)
  const [adding, setAdding] = useState(false)
  const [links, setLinks] = useState([])
  const cat = CATEGORIES.find((c) => c.key === params.get('cat'))
  const open = params.get('ficha')
  const base = `/estudio/libro/${bookId}/atlas`
  const rev = useAtlasRevision(bookId) // Bloque 4: any change anywhere in this book's Atlas reloads what is shown

  const load = useCallback(async () => {
    try {
      const [s, e] = await Promise.all([atlasApi.summary(bookId), atlasApi.entities(bookId)])
      setSummary(s)
      setEntities(e?.entities || [])
      setProblem(null)
      atlasApi.poetry?.(bookId).then(setPoetry).catch(() => setPoetry(null))
    } catch (err) {
      setProblem(await classifyOpenError(err))
    }
  }, [bookId])
  useEffect(() => {
    load()
  }, [load, rev])
  // Bloque 5: a reading that finished elsewhere (the background thread, another tab) refreshes every view: the summary is
  // asked again every minute and when the window comes back; a new finished run bumps the shared revision.
  const lastRunId = summary?.lastRun ? `${summary.lastRun.id}:${summary.lastRun.status}` : ''
  useEffect(() => {
    let live = true
    const check = () => atlasApi.pulse?.(bookId).then((s) => {
      const now = s?.lastRun ? `${s.lastRun.id}:${s.lastRun.status}` : ''
      if (live && now && now !== lastRunId && s.lastRun.status === 'done') bump(bookId)
    }).catch(() => {})
    const t = setInterval(check, 60000)
    window.addEventListener('focus', check)
    return () => {
      live = false
      clearInterval(t)
      window.removeEventListener('focus', check)
    }
  }, [bookId, lastRunId])
  // «Anotar en el Atlas…» from the command palette: the cover with the quick inbox focused (its form is not changed here)
  const wantsNote = params.get('anotar') === '1'
  useEffect(() => {
    if (!wantsNote || !summary) return
    const field = document.getElementById('atlas-inbox') || document.querySelector('.atlas-inbox textarea, .atlas-inbox input')
    field?.scrollIntoView?.({ block: 'center' })
    field?.focus()
  }, [wantsNote, summary])
  useEffect(() => {
    if (problem) return
    if (vista === 'hallazgos') atlasApi.findings(bookId).then((d) => setFindings(d?.findings || [])).catch(() => {})
    if (vista === 'huerfanos') atlasApi.orphans(bookId).then((d) => setOrphans(d?.orphans || [])).catch(() => {})
  }, [vista, bookId, problem, rev])

  // the threads of the board: the book's real relations (generated and unconfirmed ones included)
  useEffect(() => {
    if (problem || vista !== 'fichas') return
    atlasApi.relations?.(bookId)?.then((d) => setLinks((d?.relations || []).map((r) => [r.sourceId, r.targetId]))).catch(() => setLinks([]))
  }, [vista, bookId, problem, rev])

  const busy = !!run && (run.status === 'running' || run.status === 'queued')
  const analyze = async () => {
    setRunNote('')
    try {
      let r = await atlasApi.analyze(bookId)
      setRun(r)
      while (r && (r.status === 'queued' || r.status === 'running')) {
        await new Promise((ok) => setTimeout(ok, 400))
        r = await atlasApi.run(r.id) // polling also moves the work on
        setRun(r)
      }
      bump(bookId) // a reading changes everything: every view reloads
      if (r?.status === 'failed') setRunNote('El análisis se detuvo por un error. Puedes volver a intentarlo.')
      else if (r?.status === 'done') setRunNote('Análisis terminado. Lo que el Atlas propone espera tu confirmación.')
    } catch (err) {
      setProblem(await classifyOpenError(err))
    }
    load()
  }

  const actOn = async (e, action, kind) => {
    try {
      if (action === 'move') await atlasApi.move(bookId, e.id, kind)
      else await atlasApi.act(bookId, 'entities', e.id, action)
      setRunNote(action === 'dismiss' ? `«${e.name}» descartada: no volverá.` : `«${e.name}» confirmada.`)
    } catch (err) {
      setRunNote(err?.message || 'No se pudo.')
    }
    load()
  }
  const byId = useMemo(() => Object.fromEntries(entities.map((e) => [e.id, e])), [entities])
  const shown = entities.filter((e) => (!cat || cat.kinds.includes(e.kind)) && inLayer(e, layer))
  const openCard = (e) => setParams((p) => (p.set('ficha', String(e.id)), p))
  const counts = categoryCounts(summary)
  const current = open && byId[open]
  const heading = HEADINGS[vista]
  const blocked = problem === 'missing' || problem === 'stale'

  return (
    <div className="atlas-root">
      <Sky />
      <div className="atlas-wrap">
        <div className="atlas-frame">
          <header className="atlas-appbar">
            <Link to={`/estudio/libro/${bookId}`} className="atlas-btn is-back">
              ← {summary?.title || 'Libro'}
            </Link>
            <span className="atlas-sp" />
            {caps.heavyAnalysis ? (
              <>
                <span className="atlas-local">IA local · tus textos no salen de la app</span>
                <button type="button" className="atlas-btn is-primary" onClick={analyze} disabled={busy || blocked}>
                  {busy ? `Leyendo… ${Math.round((run.progress || 0) * 100)} %` : 'Leer libro'}
                </button>
              </>
            ) : (
              <span className="atlas-local" role="note">{caps.message}</span>
            )}
          </header>
          <div className="atlas-layout">
            {/* the cover has no side index: its objects and links are the way in */}
            {(vista !== '' || current) && <Rail base={base} vista={vista} category={cat?.key} findings={summary?.findings || 0} />}
            <FilterDrawer show={!current && !blocked && ['fichas', 'constelacion', 'cronologia', 'resonancias'].includes(vista)}>
              {(vista !== '' || current) && (
                <Link to={base} className="atlas-btn atlas-to-front">← Carta celeste</Link>
              )}

            {problem && (
              <div className="atlas-alert" role="alert">
                <p>{OPEN_MESSAGES[problem]}</p>
                {problem !== 'missing' && (
                  <button type="button" className="atlas-btn" onClick={load}>
                    Reintentar
                  </button>
                )}
              </div>
            )}
            {runNote && <p className="atlas-hint" role="status">{runNote}</p>}
            {caps.heavyAnalysis && summary && !summary.analyzed && !busy && summary.entities === 0 && (
              <p className="atlas-empty">Este libro aún no ha sido leído por el Atlas. Pulsa «Leer libro»: verás lo que propone, sin confirmar, y nada cambiará en tu texto.</p>
            )}

            {current && (
              <EntityCard bookId={bookId} entity={current} cards={entities} names={Object.fromEntries(entities.map((x) => [x.id, x.name]))} onChanged={load} onClose={() => setParams((p) => (p.delete('ficha'), p))} />
            )}

            {!current && !blocked && vista === '' && (
              <div style={{ marginTop: 18 }}>
                <Cover base={base} title={summary?.title || 'La obra'} counts={counts} findings={summary?.findings || 0} inboxCount={summary?.inbox || 0}
                  analyzed={!!summary?.analyzed} poetry={poetry} onAnalyze={analyze} onFindings={() => nav(`${base}/hallazgos`)}
                  onOpen={(c) => nav(c.view === 'lista' ? `${base}/fichas?cat=${c.key}` : `${base}/${c.view}`)}
                  onInbox={(text, media) => atlasApi.inbox(bookId, text, media)} />
              </div>
            )}

            {!current && !blocked && heading && (
              <div style={{ marginTop: 18 }}>
                <div className="atlas-eyebrow">{heading[1]}</div>
                <h2 className="atlas-title">{heading[0]}</h2>
                {['fichas', 'constelacion', 'cronologia'].includes(vista) && (
                  <InDrawer>
                    <div className="atlas-cajon-group">
                      <span className="atlas-eyebrow">Capas</span>
                      <LayerFilter value={layer} onChange={setLayer} />
                    </div>
                  </InDrawer>
                )}
              </div>
            )}

            {!current && !blocked && vista === 'fichas' && (
              <section>
                <div className="atlas-fichas-bar">
                  <button type="button" className="atlas-btn is-primary" aria-expanded={adding} onClick={() => setAdding(!adding)}>+ Nueva ficha</button>
                </div>
                {adding && (
                  <NewCard key={cat?.key || 'todas'} bookId={bookId} cards={entities} kind={cat?.kinds?.[0]} onCancel={() => setAdding(false)}
                    onCreated={async (card) => {
                      setAdding(false)
                      await load()
                      setRunNote(`Ficha «${card?.name || 'nueva'}» creada. Es tuya.`)
                      if (card?.id) setParams({ ficha: String(card.id) })
                    }} />
                )}
                <InDrawer>
                  <div className="atlas-cajon-group">
                    <span className="atlas-eyebrow">Categoría</span>
                    <div className="atlas-seg" role="group" aria-label="Categorías">
                      <button type="button" aria-pressed={!cat} onClick={() => setParams({})}>Todas</button>
                      {CATEGORIES.filter((c) => c.kinds.length).map((c) => (
                        <button key={c.key} type="button" aria-pressed={cat?.key === c.key} onClick={() => setParams({ cat: c.key })}>
                          {c.title}
                        </button>
                      ))}
                    </div>
                  </div>
                </InDrawer>
                <div>
                  {shown.some((e) => e.origin === 'generated_unconfirmed') && (
                    <p className="atlas-hint">Cada propuesta dice por qué se hizo, con qué método y dónde aparece. Confírmala, cambia su tipo o descártala: lo descartado no vuelve.</p>
                  )}
                  {!cat ? (
                    <>
                      <Expandable label="Lienzo de la obra"><LivingCanvas bookId={bookId} cards={entities} layer={layer} onOpen={openCard} onChanged={load} /></Expandable>
                      <details className="atlas-more atlas-quiet">
                        <summary>Ver como tarjetas</summary>
                        <EntityList entities={shown} title={cat?.title || 'Todas las fichas'} threads={links.filter(([a, b]) => shown.some((e) => e.id === a) && shown.some((e) => e.id === b))} onOpen={openCard} onAct={actOn} empty={summary?.analyzed ? 'Todavía no hay fichas aquí.' : 'Aún sin fichas: analiza el libro o añade una en el buzón de la portada.'} />
                      </details>
                    </>
                  ) : cat.key === "lugares" || cat.key === "simbolos" ? (
                    <>
                      <Expandable label="Tablero"><CardMap key={cat.key} bookId={bookId} cards={shown} all={entities} kind={cat.kinds[0]} label={cat.key === "lugares" ? "Mapa de lugares" : "Tablero de símbolos"}
                        lineWord={cat.key === "lugares" ? "Camino o relación" : "Qué los une"} onOpen={openCard} onChanged={load} /></Expandable>
                      <details className="atlas-more atlas-quiet">
                        <summary>Ver como tarjetas</summary>
                        <EntityList entities={shown} title={cat?.title || 'Todas las fichas'} threads={links.filter(([a, b]) => shown.some((e) => e.id === a) && shown.some((e) => e.id === b))} onOpen={openCard} onAct={actOn} empty={summary?.analyzed ? 'Todavía no hay fichas aquí.' : 'Aún sin fichas: analiza el libro o añade una en el buzón de la portada.'} />
                      </details>
                    </>
                  ) : (
                    <EntityList entities={shown} title={cat?.title || 'Todas las fichas'} threads={links.filter(([a, b]) => shown.some((e) => e.id === a) && shown.some((e) => e.id === b))} onOpen={openCard} onAct={actOn} empty={summary?.analyzed ? 'Todavía no hay fichas aquí.' : 'Aún sin fichas: analiza el libro o añade una en el buzón de la portada.'} />
                  )}
                </div>
              </section>
            )}
            {!current && !blocked && vista === 'hallazgos' && (
              <FindingsTray findings={findings} entities={byId} onEdit={(id) => setParams({ ficha: String(id) })}
                onAct={async (f, action, body) => {
                  try {
                    const out = await atlasApi.finding(bookId, f.id, action, body)
                    setFindings((l) => (action === 'postpone' ? l.map((x) => (x.id === f.id ? { ...x, status: 'pospuesto' } : x)) : l.filter((x) => x.id !== f.id)))
                    setRunNote(out?.result?.done ? out.result.done : action === 'dismiss' ? 'Descartado: no volverá mientras el pasaje siga igual.' : '')
                    if (action === 'accept') load()
                  } catch (err) {
                    setRunNote(err?.message || 'No se pudo.') // nothing changed: the author's data wins
                  }
                }} />
            )}
            {!current && !blocked && vista === 'huerfanos' && (
              <OrphansTray orphans={orphans} onAct={async (o, action) => {
                await atlasApi.orphan(bookId, o.id, action)
                setOrphans((l) => l.filter((x) => x.id !== o.id))
              }} />
            )}
            {!current && !blocked && ['tabla', 'peso', 'consultas', 'continuidad', 'familias', 'linaje', 'porque', 'historial', 'ajustes'].includes(vista) && (
              <Suspense fallback={<p className="atlas-hint">Abriendo…</p>}>
                <Manage vista={vista} bookId={bookId} cards={entities} names={Object.fromEntries(entities.map((x) => [x.id, x.name]))} onOpen={(e) => byId[e.id] && openCard(byId[e.id])} />
              </Suspense>
            )}
            {!current && !blocked && vista === 'huella' && (
              <Suspense fallback={<p className="atlas-hint">Abriendo…</p>}>
                <Footprint bookId={bookId} onOpen={(e) => byId[e.id] && openCard(byId[e.id])} />
              </Suspense>
            )}
            {!current && !blocked && ['constelacion', 'cronologia', 'resonancias'].includes(vista) && (
              <Suspense fallback={<p className="atlas-hint">Abriendo…</p>}>
                <Views vista={vista} bookId={bookId} entities={entities} layer={layer} onOpen={openCard} onChanged={load} />
              </Suspense>
            )}
            </FilterDrawer>
          </div>
        </div>
      </div>
    </div>
  )
}
