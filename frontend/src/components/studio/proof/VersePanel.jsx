import { useEffect, useMemo, useRef, useState } from 'react'
import { analyzePoem } from '../../../lib/metrics'
import { verse as copy } from '../../../lib/copy'

const WORKER_FROM = 300 // lines: a longer poem is measured in a worker

/** Measures the poem; long ones in a worker. Lines already measured are remembered (scanLine's cache). */
export function useVerseAnalysis(text) {
  const lines = useMemo(() => String(text || '').split('\n').length, [text])
  const sync = useMemo(() => (lines < WORKER_FROM ? analyzePoem(text) : null), [text, lines])
  const [fromWorker, setFromWorker] = useState(null)
  const worker = useRef(null)
  const ask = useRef(0)
  useEffect(() => {
    if (lines < WORKER_FROM || typeof Worker === 'undefined') return
    if (!worker.current) {
      worker.current = new Worker(new URL('../../../lib/metrics/metrics.worker.js', import.meta.url), { type: 'module' })
      worker.current.onmessage = (e) => e.data && e.data.id === ask.current && e.data.result && setFromWorker(e.data.result)
    }
    const id = ++ask.current
    const t = setTimeout(() => worker.current.postMessage({ id, text }), 250)
    return () => clearTimeout(t)
  }, [text, lines])
  useEffect(() => () => worker.current?.terminate(), [])
  if (lines >= WORKER_FROM && typeof Worker === 'undefined') return analyzePoem(text)
  return sync || fromWorker
}

function Accents({ scan }) {
  if (!scan) return null
  const n = Math.max(scan.count, ...scan.stresses)
  const on = new Set(scan.stresses)
  return (
    <span className="verse-accents" aria-label={`${copy.accents}: ${scan.stresses.join(', ')}`}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={on.has(i + 1) ? 'is-on' : ''} aria-hidden="true">
          {on.has(i + 1) ? '●' : '·'}
        </span>
      ))}
    </span>
  )
}

/**
 * The «Verso» tab: what the poem measures, how it rhymes and what form it seems to have, verse by verse.
 * It only reads `text`: it has no way to change it (no onChange, no onApply).
 */
export default function VersePanel({ text, onFocusLine }) {
  const a = useVerseAnalysis(text)
  if (!a) return <p className="py-4 text-sm text-ink-2">{copy.busy}</p>
  const measured = a.verses.filter((v) => v.scan)
  const name = measured.length ? measured.find((v) => v.scan.count === a.dominant)?.scan.name : ''
  const f = a.form
  return (
    <section className="verse-panel" aria-label={copy.detail}>
      <p className="text-sm">{copy.summary(measured.length, name)}</p>
      {f && (
        <p className="mt-1 text-sm">
          {f.form === 'verso libre' ? copy.freeVerse(Math.round(f.confidence * 100)) : copy.form(f.form, Math.round(f.confidence * 100))}
          <span className="proof-method ml-2">{copy.method(f.method)}</span>
        </p>
      )}
      {f && <p className="text-xs text-ink-2">{(f.reasons || []).join(' · ') || copy.formNote}</p>}
      <p className="kicker mt-3 mb-1">{copy.scheme}</p>
      <p className="verse-scheme" aria-label={copy.scheme}>{a.scheme || '—'}</p>
      <p className="text-xs text-ink-2">{copy.schemeNote}</p>
      <p className="kicker mt-3 mb-1">{copy.detail}</p>
      <ol className="verse-list">
        {measured.map((v) => (
          <li key={v.line} className="verse-item">
            <button type="button" className="proof-what" onClick={() => onFocusLine?.(v.line)}>
              {v.scan.display}
            </button>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-2">
              <strong className="text-ink">{copy.syllables(v.scan.count)}</strong>
              <span>{v.scan.name}</span>
              <span>{copy.ending[v.scan.ending]}</span>
              {v.scan.hemistichs && <span>{copy.hemistichs(...v.scan.hemistichs)}</span>}
              {v.scan.kind && <span>{v.scan.kind}</span>}
              {copy.range(v.scan.min, v.scan.max) && <span>{copy.range(v.scan.min, v.scan.max)}</span>}
              {v.fitMethod === 'heuristica' && <span>{copy.fitted(v.fitted)}</span>}
              <span className="proof-method">{copy.method(v.fitMethod)}</span>
            </div>
            <Accents scan={v.scan} />
            {v.scan.readings.length > 0 && (
              <ul className="text-xs text-ink-2">
                {v.scan.readings.map((r) => (
                  <li key={r.how}>
                    {copy.alt(r)} — <span className="font-mono">{r.display}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-2 text-xs text-ink-2">{copy.sinalefa} {copy.local}</p>
    </section>
  )
}
