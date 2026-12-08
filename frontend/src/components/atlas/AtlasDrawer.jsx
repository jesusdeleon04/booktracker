import { useAtlasRevision } from '../../lib/atlas/revision'
import { useEffect, useLayoutEffect, useState } from 'react'
import { Link } from 'react-router'
import { X } from 'lucide-react'
import { atlasApi } from '../../lib/atlas/api'
import { OriginTag } from './Origin'
import QuickNote, { shortNote } from './QuickNote'
import { scanSummary } from '../../lib/atlas/scan'
import './drawer.css'

const TABS = [
  ['capitulo', 'Este capítulo'],
  ['semillas', 'Semillas'],
  ['buscar', 'Buscar'],
]

/**
 * The Atlas beside the writing machine (Fase 9), with the pattern of ReferencePanel: it never opens by itself
 * (a discreet button or Ctrl+Mayús+A). Three tabs: the cards this chapter names, the book's seeds, and a search
 * whose quotes jump to their place — in this writing (the passage is selected) or in another one (the way back
 * is kept). A quick inbox at the bottom. Read only: it never touches the text.
 */
export default function AtlasDrawer({ bookId, writingId, onClose, onSelectRange, onJump, highlight, onHighlight }) {
  const [tab, setTab] = useState('capitulo')
  const [data, setData] = useState(null)
  const [q, setQ] = useState('')
  const [found, setFound] = useState([])
  const [quotes, setQuotes] = useState({})
  const [msg, setMsg] = useState('')
  const rev = useAtlasRevision(bookId) // a change in the Atlas (another tab too) refreshes the drawer
  useEffect(() => {
    let live = true
    atlasApi.drawer(writingId, bookId).then((d) => live && setData(d)).catch(() => live && setData({ entities: [], seeds: [], mentions: [] }))
    return () => {
      live = false
    }
  }, [writingId, bookId, rev])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const book = data?.bookId || bookId
  const search = async (e) => {
    e.preventDefault()
    if (!book || !q.trim()) return
    const res = await atlasApi.entities(book, { q }).catch(() => ({ entities: [] }))
    setFound(res.entities || [])
  }
  const loadQuotes = async (id) => {
    if (quotes[id]) return
    const res = await atlasApi.evidence(book, 'entities', id).catch(() => ({ evidence: [] }))
    setQuotes((m) => ({ ...m, [id]: res.evidence || [] }))
  }
  const go = (qt) => (Number(qt.writingId) === Number(writingId) ? onSelectRange?.(qt.start, qt.end) : onJump?.(qt.writingId, qt.start, qt.end))
  return (
    <aside className="studio-chrome atlas-drawer" aria-label="Atlas de este libro">
      <div className="flex items-center gap-2">
        <h2 className="mr-auto font-display text-2xl">Atlas</h2>
        {book && (
          <Link className="text-xs underline" to={`/estudio/libro/${book}/atlas`}>
            Abrir el Atlas
          </Link>
        )}
        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Cerrar el Atlas">
          <X size={16} />
        </button>
      </div>
      {!book && <p className="text-sm text-ink-2">Este escrito no está en ningún libro: el Atlas vive en los libros.</p>}
      <div role="tablist" aria-label="Atlas" className="atlas-drawer-tabs">
        {TABS.map(([k, t]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {t}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="atlas-drawer-body">
        {tab === 'capitulo' && (
          <>
            <label className="atlas-drawer-check">
              <input type="checkbox" checked={!!highlight} onChange={(e) => onHighlight?.(e.target.checked, data?.mentions || [])} /> Resaltar menciones en la hoja
            </label>
            {data && data.entities.length === 0 && <p className="text-sm text-ink-2">El Atlas no ha encontrado fichas en este capítulo (o aún no ha leído el libro).</p>}
            {(data?.entities || []).map((e) => (
              <article key={e.id} className="atlas-drawer-item">
                <div className="flex flex-wrap items-baseline gap-2">
                  <button type="button" className="font-display text-lg" onClick={() => onSelectRange?.(e.first.start, e.first.end)}>
                    {e.name}
                  </button>
                  <span className="text-xs text-ink-2">{e.count}×</span>
                  <OriginTag row={e} />
                </div>
                {e.first?.quote && <p className="atlas-drawer-quote">{e.first.quote}</p>}
              </article>
            ))}
          </>
        )}
        {tab === 'semillas' && (
          <>
            {(data?.seeds || []).length === 0 && <p className="text-sm text-ink-2">No hay semillas sembradas en este libro.</p>}
            {(data?.seeds || []).map((s) => (
              <p key={s.id} className="atlas-drawer-item">
                <span className="font-display text-lg">{s.name}</span> <span className="text-xs text-ink-2">{s.here ? 'aparece en este capítulo' : 'aún no aparece aquí'}</span>
              </p>
            ))}
          </>
        )}
        {tab === 'buscar' && (
          <>
            <form className="flex gap-2" onSubmit={search}>
              <input className="field min-w-0 flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Un nombre, un lugar…" aria-label="Buscar en el Atlas" />
              <button type="submit" className="btn btn-sm">Buscar</button>
            </form>
            {found.map((e) => (
              <article key={e.id} className="atlas-drawer-item">
                <button type="button" className="font-display text-lg" onClick={() => loadQuotes(e.id)} aria-expanded={!!quotes[e.id]}>
                  {e.name}
                </button>{' '}
                <OriginTag row={e} />
                {(quotes[e.id] || []).map((qt) => (
                  <button key={qt.id} type="button" className="atlas-drawer-quote is-link" disabled={!qt.writingId} onClick={() => go(qt)}>
                    {qt.quote}
                  </button>
                ))}
                {quotes[e.id] && quotes[e.id].length === 0 && <p className="text-xs text-ink-2">Sin citas.</p>}
              </article>
            ))}
          </>
        )}
      </div>
      <QuickNote
        compact
        label="Buzón rápido del Atlas"
        placeholder="Al buzón del Atlas…"
        disabled={!book}
        onSave={async (text, media) => {
          const saved = await (media.length ? atlasApi.inbox(book, text, media) : atlasApi.inbox(book, text))
          setMsg(`${scanSummary(shortNote(text), saved?.scan)} Espera en el buzón del Atlas.`)
        }}
      />
      <p className="text-xs text-ink-2" role="status" aria-live="polite">{msg}</p>
    </aside>
  )
}

/** The optional highlight of mentions: a layer apart over the textarea (the ProofMarks calco). Off by default. */
export function MentionMarks({ textRef, text, mentions }) {
  const [box, setBox] = useState(null)
  useLayoutEffect(() => {
    const el = textRef.current
    if (!el) return
    const cs = getComputedStyle(el)
    const style = {}
    for (const p of ['boxSizing', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textTransform', 'wordSpacing', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'textAlign', 'textIndent']) style[p] = cs[p]
    setBox({ ...style, left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight })
  }, [textRef, text])
  if (!box || !mentions?.length) return null
  const parts = []
  let at = 0
  for (const [s, e] of [...mentions].sort((a, b) => a[0] - b[0])) {
    if (s < at || e > text.length) continue
    parts.push(text.slice(at, s), <mark key={s} className="atlas-mention-mark">{text.slice(s, e)}</mark>)
    at = e
  }
  parts.push(text.slice(at))
  return (
    <div className="proof-layer" aria-hidden="true" style={box}>
      {parts}
      {'\n'}
    </div>
  )
}
