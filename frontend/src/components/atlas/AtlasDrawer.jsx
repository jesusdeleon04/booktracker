import { useAtlasRevision } from '../../lib/atlas/revision'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { X } from 'lucide-react'
import { atlasApi } from '../../lib/atlas/api'
import { OriginTag } from './Origin'
import QuickNote, { shortNote } from './QuickNote'
import { CATEGORIES } from '../../lib/atlas/sky'
import { scanSummary } from '../../lib/atlas/scan'
import './drawer.css'
import CardSelect from './CardSelect'
import CharacterGemini from './CharacterGemini'
import { contextKinds, kindPayload } from '../../lib/atlas/kinds'
import KindForm from './KindForm'
import NewCard from './NewCard'

const TABS = [
  ['capitulo', 'Capítulo'],
  ['fichas', 'Fichas'],
  ['citas', 'Citas'],
  ['notas', 'Notas'],
]

// Bloque A · coding a selection, ATLAS.ti-style: each code is a kind of card of the Atlas (or a quote for an existing one).
export const CODES = [
  ['personaje', 'Personaje', '1'],
  ['hito', 'Hito', '2'],
  ['lugar', 'Lugar', '3'],
  ['tema', 'Tema', '4'],
  ['simbolo', 'Símbolo', '5'],
  ['nota', 'Nota', '6'],
  ['cita', 'Cita anclada', '7'],
]

/**
 * The Atlas beside the writing machine (Fase 9, Bloque A). It never opens by itself (a discreet button or Ctrl+Mayús+A),
 * nor in focus mode unless the writer asks. Its own night look (drawer.css, .atlas-drawer): nothing of it reaches the
 * machine. Four tabs: the cards this chapter names, every card (by category, with a search), the quotes anchored in this
 * writing (they jump to their passage), and the notes. With a selection in the text, a strip codes it with one touch:
 * a new card or milestone (name filled in, editable) anchored to that passage, or a quote / another name for a card that
 * exists. The manuscript is never changed: what is coded is an anchor, the author's, in the history and undoable.
 */
export default function AtlasDrawer({ bookId, writingId, onClose, onSelectRange, onJump, highlight, onHighlight, selection = null, beforeCode,
  side = 'right', tab: tabProp, onTab, primary = true, docked = false, onOpenOther = null }) {
  // Two panels can be open at once (one per band beside the sheet): each keeps its own tab; only the primary one carries
  // the coding strip and the keys (Alt+1…7, Escape), so a selection is coded once.
  const [ownTab, setOwnTab] = useState('capitulo')
  const tab = tabProp || ownTab
  const setTab = (k) => (onTab ? onTab(k) : setOwnTab(k))
  const [data, setData] = useState(null)
  const [cards, setCards] = useState([])
  const [anchored, setAnchored] = useState([])
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [open, setOpen] = useState(null)
  const [quotes, setQuotes] = useState({})
  const [msg, setMsg] = useState('')
  const [adding, setAdding] = useState(false)
  const [code, setCode] = useState(null) // the code being applied to the selection
  const rev = useAtlasRevision(bookId) // a change in the Atlas (another tab too) refreshes the drawer
  useEffect(() => {
    let live = true
    atlasApi.drawer(writingId, bookId).then((d) => live && setData(d)).catch(() => live && setData({ entities: [], seeds: [], mentions: [] }))
    return () => {
      live = false
    }
  }, [writingId, bookId, rev])
  const book = data?.bookId || bookId
  useEffect(() => {
    if (!book) return
    atlasApi.entities(book).then((d) => setCards(d?.entities || [])).catch(() => setCards([]))
    atlasApi.writingQuotes?.(book, writingId).then((d) => setAnchored(d?.quotes || [])).catch(() => setAnchored([]))
    setQuotes({})
  }, [book, writingId, rev])
  useEffect(() => {
    if (!primary) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') return code ? setCode(null) : onClose()
      if (e.altKey && selection?.text && /^[1-7]$/.test(e.key)) { // Alt+1…7: code the selection
        e.preventDefault()
        setCode(CODES[Number(e.key) - 1][0])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, selection, code, primary])
  useEffect(() => setCode(null), [selection?.start, selection?.end])
  const loadQuotes = async (id) => {
    setOpen(open === id ? null : id)
    if (quotes[id]) return
    const [ev, seen] = await Promise.all([
      atlasApi.evidence(book, 'entities', id).catch(() => ({ evidence: [] })),
      (atlasApi.quotes?.(book, id) || Promise.resolve({ quotes: [] })).catch(() => ({ quotes: [] })),
    ])
    setQuotes((m) => ({ ...m, [id]: [...(ev.evidence || []), ...(seen.quotes || []).map((x) => ({ ...x, mention: true }))] }))
  }
  const go = (qt) => (Number(qt.writingId) === Number(writingId) ? onSelectRange?.(qt.start, qt.end) : onJump?.(qt.writingId, qt.start, qt.end))
  const shown = useMemo(() => {
    const kinds = CATEGORIES.find((c) => c.key === cat)?.kinds
    const f = q.trim().toLowerCase()
    return cards.filter((e) => (!kinds || kinds.includes(e.kind)) && (!f || e.name.toLowerCase().includes(f) || (e.aliases || []).some((a) => a.form.toLowerCase().includes(f))))
  }, [cards, cat, q])
  const notes = cards.filter((e) => ['nota', 'idea', 'sin_asignar'].includes(e.kind) && e.origin !== 'generated_unconfirmed')
  return (
    <aside className={`atlas-drawer${docked ? ` is-docked is-${side}` : ''}`} aria-label={docked ? `Atlas · panel ${side === 'left' ? 'izquierdo' : 'derecho'}` : 'Atlas de este libro'}
      data-side={side} onMouseDown={(e) => { if (!e.target.closest('input, textarea, select')) e.preventDefault() }}>
      <div className="atlas-drawer-head">
        <h2>Atlas</h2>
        {book && <Link className="atlas-drawer-link" to={`/estudio/libro/${book}/atlas`}>Abrir el Atlas</Link>}
        {onOpenOther && (
          <button type="button" className="atlas-drawer-btn" onClick={onOpenOther}>{side === 'left' ? 'Abrir a la derecha' : 'Abrir a la izquierda'}</button>
        )}
        <button type="button" className="atlas-drawer-x" onClick={onClose} aria-label={docked ? `Cerrar el panel ${side === 'left' ? 'izquierdo' : 'derecho'}` : 'Cerrar el Atlas'}><X size={16} /></button>
      </div>
      {!book && <p className="atlas-drawer-hint">Este escrito no está en ningún libro: el Atlas vive en los libros.</p>}
      {book && primary && (
        <CodeStrip book={book} writingId={writingId} selection={selection} code={code} onCode={setCode} cards={cards} beforeCode={beforeCode} anchored={anchored}
          onDone={(text) => { setMsg(text); setCode(null) }} />
      )}
      <p className="atlas-drawer-hint" role="status" aria-live="polite">{msg}</p>
      <div role="tablist" aria-label="Atlas" className="atlas-drawer-tabs">
        {TABS.map(([k, t]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {t}{k === 'citas' && anchored.length ? ` · ${anchored.length}` : ''}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="atlas-drawer-body">
        {tab === 'capitulo' && (
          <>
            <label className="atlas-drawer-check">
              <input type="checkbox" checked={!!highlight} onChange={(e) => onHighlight?.(e.target.checked, data?.mentions || [])} /> Resaltar menciones en la hoja
            </label>
            {data && data.entities.length === 0 && <p className="atlas-drawer-hint">El Atlas no ha encontrado fichas en este capítulo (o aún no ha leído el libro).</p>}
            {(data?.entities || []).map((e) => (
              <article key={e.id} className="atlas-drawer-item">
                <div className="atlas-drawer-row">
                  <button type="button" className="atlas-drawer-name" onClick={() => onSelectRange?.(e.first.start, e.first.end)}>{e.name}</button>
                  <span className="atlas-drawer-meta" title="lugares en este capítulo: menciones y citas que anclaste (la misma cuenta de la ficha, la Huella y la Tabla)">{e.count}×</span>
                  <OriginTag row={e} />
                </div>
                {e.first?.quote && <p className="atlas-drawer-quote">{e.first.quote}</p>}
              </article>
            ))}
            {(data?.seeds || []).length > 0 && <p className="atlas-drawer-sec">Semillas del libro</p>}
            {(data?.seeds || []).map((s) => (
              <p key={s.id} className="atlas-drawer-item">
                <span className="atlas-drawer-name">{s.name}</span> <span className="atlas-drawer-meta">{s.here ? 'aparece aquí' : 'aún no aparece aquí'}</span>
              </p>
            ))}
          </>
        )}
        {tab === 'fichas' && (
          <>
            {book && !adding && (
              <button type="button" className="atlas-drawer-btn is-primary" onClick={() => setAdding(true)}>+ Nueva ficha</button>
            )}
            {book && adding && (
              <NewCard variant="drawer" bookId={book} cards={cards} kind={CATEGORIES.find((c) => c.key === cat)?.kinds?.[0]} onCancel={() => setAdding(false)}
                onCreated={(card) => {
                  setAdding(false)
                  setMsg(`Ficha «${card?.name || 'nueva'}» creada. Es tuya: completa lo que quieras cuando quieras.`)
                  atlasApi.entities(book).then((d) => setCards(d?.entities || [])).catch(() => {})
                }} />
            )}
            <input autoComplete="off" className="atlas-drawer-field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar una ficha…" aria-label="Buscar una ficha" />
            <div className="atlas-drawer-cats" role="group" aria-label="Categoría">
              <button type="button" aria-pressed={!cat} onClick={() => setCat('')}>Todas</button>
              {CATEGORIES.filter((c) => c.kinds.length).map((c) => (
                <button key={c.key} type="button" aria-pressed={cat === c.key} onClick={() => setCat(c.key)}>{c.title}</button>
              ))}
            </div>
            {shown.length === 0 && <p className="atlas-drawer-hint">Ninguna ficha aquí.</p>}
            {shown.slice(0, 80).map((e) => (
              <article key={e.id} className="atlas-drawer-item">
                <div className="atlas-drawer-row">
                  <button type="button" className="atlas-drawer-name" onClick={() => loadQuotes(e.id)} aria-expanded={open === e.id}>{e.name}</button>
                  <span className="atlas-drawer-meta" title="lugares en el libro: menciones y citas que anclaste">{e.presence?.grounded ?? e.presence?.mentions ?? 0}×</span>
                  <OriginTag row={e} />
                </div>
                {open === e.id && (quotes[e.id] || []).slice(0, 8).map((qt, i) => (
                  <button key={i} type="button" className="atlas-drawer-quote is-link" disabled={!qt.writingId} onClick={() => go(qt)}>
                    <small>{qt.mention ? 'Mención' : 'Cita'} · </small>{qt.quote}
                  </button>
                ))}
                {open === e.id && quotes[e.id] && quotes[e.id].length === 0 && <p className="atlas-drawer-hint">Sin citas ni menciones.</p>}
                {open === e.id && e.kind === 'personaje' && <CharacterGemini key={e.id} bookId={book} entity={e} variant="drawer" />}
              </article>
            ))}
          </>
        )}
        {tab === 'citas' && (
          <>
            {anchored.length === 0 && <p className="atlas-drawer-hint">Aún no has anclado citas en este escrito. Selecciona un pasaje y márcalo.</p>}
            {byPassage(anchored).map((p) => (
              <article key={`${p.start}-${p.end}`} className="atlas-drawer-item">
                <div className="atlas-drawer-row">
                  {p.codes.map((qt) => (
                    <span key={qt.id} className="atlas-drawer-code">{qt.entity?.name || 'sin ficha'}{qt.syncLabel ? ` · ${qt.syncLabel}` : ''}</span>
                  ))}
                </div>
                <button type="button" className="atlas-drawer-quote is-link" onClick={() => onSelectRange?.(p.start, p.end)}>{p.quote}</button>
              </article>
            ))}
          </>
        )}
        {tab === 'notas' && (
          <>
            {notes.length === 0 && <p className="atlas-drawer-hint">Sin notas todavía.</p>}
            {notes.map((n) => (
              <article key={n.id} className="atlas-drawer-item">
                <span className="atlas-drawer-name">{n.name}</span>
                {n.notes && <p className="atlas-drawer-quote">{shortNote(n.notes)}</p>}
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
    </aside>
  )
}

/** Anchored quotes of a writing grouped by passage: one passage, every code it carries. */
export function byPassage(list) {
  const out = []
  for (const q of [...list].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const last = out[out.length - 1]
    if (last && last.start === q.start && last.end === q.end) last.codes.push(q)
    else out.push({ start: q.start, end: q.end, quote: q.quote, codes: [q] })
  }
  return out
}

/** The strip that codes the selected passage (Bloque A). Nothing shows without a selection. */
export function CodeStrip({ book, writingId, selection, code, onCode, cards = [], beforeCode, onDone, anchored = [] }) {
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [extra, setExtra] = useState({})
  useEffect(() => {
    setName((selection?.text || '').trim().slice(0, 120))
    setTarget('')
    setErr('')
    setExtra({})
  }, [selection?.text, code])
  if (!selection?.text?.trim()) return <p className="atlas-drawer-hint">Selecciona un pasaje en la hoja para marcarlo (Alt+1…7).</p>
  if (selection.rich) return <p className="atlas-drawer-hint">La marca de pasajes funciona en la hoja de texto sin formato.</p>
  const anchor = { writingId, start: selection.start, end: selection.end, quote: selection.text }
  // Bloque integral: the codes this passage already carries (same or overlapping passages: several codes on one passage)
  const here = anchored.filter((q) => q.start < selection.end && selection.start < q.end)
  const run = async (fn, text) => {
    setBusy(true)
    setErr('')
    try {
      await beforeCode?.()
      await fn()
      onDone?.(text)
    } catch (e) {
      setErr(e?.message || 'No se pudo marcar.')
    } finally {
      setBusy(false)
    }
  }
  const create = (kind, withQuote = true) => run(async () => {
    const e = await atlasApi.createEntity(book, { name: name.trim(), kind, ...kindPayload(kind, extra) })
    if (withQuote) await atlasApi.addEvidence(book, 'entities', e.id, anchor)
  }, `«${name.trim()}» creada como ${CODES.find((c) => c[0] === kind)?.[1].toLowerCase()}${withQuote ? ' y anclada a este pasaje' : ', sin cita: añádelas cuando quieras'}.`)
  const quoteFor = (id) => run(() => atlasApi.addEvidence(book, 'entities', id, anchor), `Cita anclada a «${cards.find((c) => c.id === Number(id))?.name}».`)
  const aliasFor = (id) => run(() => atlasApi.addAlias(book, id, selection.text.trim()), `«${selection.text.trim()}» es ahora otro nombre de «${cards.find((c) => c.id === Number(id))?.name}».`)
  return (
    <section className="atlas-code" aria-label="Marcar la selección">
      <p className="atlas-drawer-quote">«{selection.text.length > 140 ? `${selection.text.slice(0, 139)}…` : selection.text}»</p>
      {here.length > 0 && (
        <p className="atlas-drawer-hint" aria-label="Códigos de este pasaje">
          Este pasaje ya lleva: {here.map((q) => `${q.entity?.name || 'sin ficha'}${q.start === selection.start && q.end === selection.end ? '' : ' (solapado)'}`).join(', ')}. Puedes añadir más.
        </p>
      )}
      <div className="atlas-code-bar" role="group" aria-label="Marcar como">
        {CODES.map(([k, t, n]) => (
          <button key={k} type="button" aria-pressed={code === k} onClick={() => onCode(code === k ? null : k)} title={`Alt+${n}`}>{t}</button>
        ))}
      </div>
      {code && (
        <div className="atlas-code-form">
          {code !== 'cita' && (
            <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) create(code) }}>
              <label>Nueva ficha <input autoComplete="off" className="atlas-drawer-field" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} aria-label="Nombre de la ficha nueva" /></label>
              <KindForm kind={code} variant="drawer" values={extra} cards={cards} idPrefix="cs" onChange={(k, v) => setExtra((x) => ({ ...x, [k]: v }))} />
              <button type="submit" className="atlas-drawer-btn is-primary" disabled={busy || !name.trim()}>Crear y anclar</button>
              {code === 'simbolo' && (
                <button type="button" className="atlas-drawer-btn" disabled={busy || !name.trim()} onClick={() => create(code, false)}>Crear sin cita</button>
              )}
            </form>
          )}
          <div className="atlas-code-assign">
            <span className="atlas-drawer-sec">{code === 'cita' ? 'Anclar a una ficha' : 'O asignar a una ficha que existe'}</span>
            <CardSelect cards={cards} kinds={contextKinds(`codigo:${code}`)} value={target} onChange={setTarget} label="Ficha" search className="atlas-drawer-field" />
            <div className="atlas-drawer-row">
              <button type="button" className="atlas-drawer-btn" disabled={busy || !target} onClick={() => quoteFor(target)}>Como cita</button>
              <button type="button" className="atlas-drawer-btn" disabled={busy || !target || selection.text.length > 200} onClick={() => aliasFor(target)}>Como otro nombre</button>
            </div>
          </div>
          {err && <p className="atlas-drawer-err" role="alert">{err}</p>}
        </div>
      )}
    </section>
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
