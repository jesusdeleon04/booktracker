import { useEffect, useRef, useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { EDITION_LIST } from './editions'
import { room as copy } from '../lib/copy'

export const COLORS = { amber: '#e9a34f', rose: '#d4693f', sage: '#a1b47f', blue: '#93abd4' }

/** Shell shared by every drawer: labelled dialog, focus on open, Escape closes. */
export function Panel({ title, onClose, children, id }) {
  const ref = useRef(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const el = ref.current
    // A text field first (search), otherwise the first control in the body, never the close button.
    const target = el?.querySelector('.rr-panel-body input, .rr-panel-body textarea') || el?.querySelector('.rr-panel-body button, .rr-panel-body [tabindex]') || el?.querySelector('button')
    target?.focus({ preventScroll: true })
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
      }
    }
    el?.addEventListener('keydown', onKey)
    return () => el?.removeEventListener('keydown', onKey)
  }, [])
  return (
    <section ref={ref} id={id} className="rr-panel" role="dialog" aria-label={title}>
      <div className="rr-panel-head">
        <h2>{title}</h2>
        <button className="rr-btn" onClick={onClose} aria-label="Cerrar">
          <X size={18} />
        </button>
      </div>
      <div className="rr-panel-body">{children}</div>
    </section>
  )
}

export function TocPanel({ toc, current, onGo, onClose }) {
  return (
    <Panel title={copy.contents} onClose={onClose}>
      <nav className="rr-toc" aria-label={copy.contents}>
        {toc.length === 0 && <p style={{ opacity: 0.7 }}>Este libro no trae índice.</p>}
        {toc.map((t) => (
          <button key={t.id} className="rr-item" aria-current={t.label === current} style={{ paddingLeft: `${0.6 + t.level * 1}rem` }} onClick={() => onGo(t)}>
            {t.label}
          </button>
        ))}
      </nav>
    </Panel>
  )
}

export function SearchPanel({ adapter, onGo, onClose }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState([])
  const [state, setState] = useState('idle') // idle | searching | done
  const abort = useRef(null)

  useEffect(() => () => abort.current?.abort(), [])

  const run = async (e) => {
    e.preventDefault()
    abort.current?.abort()
    const ctl = new AbortController()
    abort.current = ctl
    setResults([])
    if (!q.trim()) return setState('idle')
    setState('searching')
    try {
      let n = 0
      for await (const r of adapter.search(q, { signal: ctl.signal })) {
        if (ctl.signal.aborted) return
        setResults((list) => [...list, r])
        if (++n >= 200) break
      }
    } finally {
      if (!ctl.signal.aborted) setState('done')
    }
  }

  return (
    <Panel title={copy.search} onClose={onClose}>
      <form onSubmit={run}>
        <input className="rr-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={copy.searchPlaceholder} aria-label={copy.search} />
      </form>
      <p className="rr-sr" role="status">
        {state === 'done' ? `${results.length} resultados` : ''}
      </p>
      <ul className="rr-toc" style={{ marginTop: '0.6rem' }}>
        {results.map((r, i) => (
          <li key={i}>
            <button className="rr-item" onClick={() => onGo(r)}>
              <span style={{ display: 'block', fontFamily: 'var(--font-mono)', fontSize: 10.5, opacity: 0.65 }}>{r.label}</span>
              {r.excerpt.pre}
              <mark style={{ background: 'rgba(233,163,79,.55)', color: 'inherit' }}>{r.excerpt.match}</mark>
              {r.excerpt.post}
            </button>
          </li>
        ))}
      </ul>
      {state === 'searching' && <p style={{ opacity: 0.7 }}>Buscando…</p>}
      {state === 'done' && results.length === 0 && <p style={{ opacity: 0.7 }}>{copy.noResults}</p>}
    </Panel>
  )
}

export function HighlightsPanel({ highlights, onGo, onUpdate, onDelete, onClose }) {
  return (
    <Panel title={copy.highlights} onClose={onClose}>
      {highlights.length === 0 && <p style={{ opacity: 0.75 }}>{copy.noHighlights}</p>}
      <ul style={{ display: 'grid', gap: '0.8rem' }}>
        {highlights.map((h) => (
          <li key={h.id} style={{ borderLeft: `3px solid ${COLORS[h.color] || COLORS.amber}`, paddingLeft: '0.7rem' }}>
            <button className="rr-item" style={{ padding: 0, fontFamily: 'var(--font-serif)', fontStyle: 'italic' }} onClick={() => onGo(h)}>
              «{h.quote}»
            </button>
            <p style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, opacity: 0.65, margin: '0.2rem 0' }}>
              {[h.chapter, h.page ? `pág. ${h.page}` : '', new Date(h.createdAt).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ')}
            </p>
            <NoteBox value={h.note} onSave={(note) => onUpdate(h.id, { note })} />
            <button className="rr-chip" style={{ marginTop: '0.3rem' }} onClick={() => onDelete(h.id)} aria-label="Borrar subrayado">
              <Trash2 size={12} style={{ display: 'inline', marginRight: 4 }} />
              Borrar
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** A note that saves itself when you leave it. */
export function NoteBox({ value = '', onSave, autoFocus }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <textarea
      className="rr-note"
      value={text}
      autoFocus={autoFocus}
      placeholder="Tu nota…"
      aria-label="Nota del subrayado"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onSave(text)}
    />
  )
}

const Seg = ({ value, options, onChange, label }) => (
  <div role="group" aria-label={label} style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
    {options.map(([v, text]) => (
      <button key={String(v)} type="button" className="rr-chip" aria-pressed={value === v} onClick={() => onChange(v)}>
        {text}
      </button>
    ))}
  </div>
)

export function SettingsPanel({ settings, set, reset, caps, editionId, onEdition, onClose }) {
  return (
    <Panel title={copy.settings} onClose={onClose}>
      <p className="rr-kicker">Edición</p>
      <div style={{ display: 'grid', gap: '0.2rem' }}>
        {EDITION_LIST.map((ed) => (
          <button key={ed.id} type="button" className="rr-edition" aria-pressed={editionId === ed.id} onClick={() => onEdition(ed.id)}>
            <span className="rr-swatch" style={{ '--c': ed.binding.cover, '--p': ed.paper.bg }} />
            <span>
              <b style={{ fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 500 }}>{ed.name}</b>
              <span style={{ display: 'block', fontSize: '0.8rem', opacity: 0.7 }}>{ed.note}</span>
            </span>
          </button>
        ))}
      </div>
      {!caps.edition && <p style={{ fontSize: '0.8rem', opacity: 0.7 }}>En un PDF la edición viste la sala y el marco; las páginas se quedan como son.</p>}

      {caps.reflow && (
        <>
          <p className="rr-kicker">Texto</p>
          <label className="rr-row">
            Tamaño
            <input type="range" className="slider" min={0.8} max={1.6} step={0.05} value={settings.scale} aria-label="Tamaño del texto" onChange={(e) => set({ scale: Number(e.target.value) })} style={{ width: '9rem' }} />
          </label>
          <div className="rr-row">
            Interlineado
            <Seg label="Interlineado" value={settings.leading} onChange={(v) => set({ leading: v })} options={[[0, 'Edición'], [1.45, 'Justo'], [1.7, 'Aireado'], [2, 'Amplio']]} />
          </div>
          <div className="rr-row">
            Ancho
            <Seg label="Ancho de columna" value={settings.width} onChange={(v) => set({ width: v })} options={[['narrow', 'Estrecho'], ['normal', 'Normal'], ['wide', 'Ancho']]} />
          </div>
          <div className="rr-row">
            Justificado
            <Seg label="Justificado" value={settings.justify} onChange={(v) => set({ justify: v })} options={[[null, 'Edición'], [true, 'Sí'], [false, 'No']]} />
          </div>
          {caps.bookStyles && (
            <label className="rr-row">
              Respetar el estilo del libro
              <input type="checkbox" checked={settings.bookStyles} onChange={(e) => set({ bookStyles: e.target.checked })} />
            </label>
          )}
        </>
      )}

      <p className="rr-kicker">Página</p>
      {caps.scroll !== false && (
        <div className="rr-row">
          Pasar
          <Seg label="Modo de lectura" value={settings.flow} onChange={(v) => set({ flow: v })} options={[['paginated', 'Páginas'], ['scrolled', 'Desplazar']]} />
        </div>
      )}
      {caps.spread && settings.flow !== 'scrolled' && (
        <div className="rr-row">
          Páginas
          <Seg label="Páginas visibles" value={settings.spread} onChange={(v) => set({ spread: v })} options={[['auto', 'Doble (si cabe)'], ['single', 'Una']]} />
        </div>
      )}
      {!caps.reflow && (
        <label className="rr-row">
          Oscurecer las páginas
          <input type="checkbox" checked={settings.pdfFilter === 'night'} onChange={(e) => set({ pdfFilter: e.target.checked ? 'night' : 'none' })} />
        </label>
      )}

      <p className="rr-kicker">Ambiente</p>
      <label className="rr-row">
        Lámpara y estantes
        <input type="checkbox" checked={settings.lamp} onChange={(e) => set({ lamp: e.target.checked })} />
      </label>
      <label className="rr-row">
        Polvo en la luz
        <input type="checkbox" checked={settings.dust} onChange={(e) => set({ dust: e.target.checked })} disabled={!settings.lamp} />
      </label>
      <button className="rr-chip" style={{ marginTop: '0.8rem' }} onClick={reset}>
        Restablecer ajustes
      </button>
    </Panel>
  )
}
