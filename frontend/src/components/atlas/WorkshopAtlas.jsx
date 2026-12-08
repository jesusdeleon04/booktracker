import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { atlasApi } from '../../lib/atlas/api'
import './drawer.css'

const DOT = { personaje: '#d4a359', lugar: '#7fa3a0', tema: '#7b6fd0', idea: '#9b8cf0', concepto: '#9b8cf0', simbolo: '#c9706a', hito: '#8a8578' }

/**
 * What the book's workshop shows of the Atlas (Fase 9), quietly: per chapter, the cards present (a strip of
 * dots) and a discreet note where a frequent card goes missing. Nothing if the book has no Atlas yet.
 * -> { dots: { writingId: [{ id, name, kind }] }, gone: { writingId: [names] }, findings }
 */
export function useBookAtlas(bookId) {
  const [state, setState] = useState({ dots: {}, gone: {}, findings: 0 })
  useEffect(() => {
    let live = true
    if (!bookId) return undefined
    Promise.all([atlasApi.graph(bookId), atlasApi.summary(bookId)])
      .then(([g, s]) => {
        if (!live || !g) return
        const chapters = g.chapters || []
        const nodes = Object.fromEntries((g.nodes || []).map((n) => [n.id, n]))
        const dots = {}
        for (const row of g.bipartite || []) {
          const n = nodes[row.entity]
          if (!n || n.kind === 'sin_asignar' || n.kind === 'nota') continue
          for (const i of row.chapters) {
            const wid = chapters[i]?.writingId
            if (wid != null) (dots[wid] ||= []).push({ id: n.id, name: n.name, kind: n.kind })
          }
        }
        const gone = {}
        for (const n of g.nodes || []) {
          if (!n.disappears) continue
          const wid = chapters[n.disappears[0]]?.writingId
          if (wid != null) (gone[wid] ||= []).push(n.name)
        }
        setState({ dots, gone, findings: s?.findings || 0 })
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [bookId])
  return state
}

/** The strip of dots of one chapter (at most 8, the rest counted) and the missing-card note. */
export function AtlasDots({ atlas, writingId }) {
  const list = atlas?.dots?.[writingId] || []
  const gone = atlas?.gone?.[writingId] || []
  if (!list.length && !gone.length) return null
  return (
    <span className="wk-atlas" aria-label={`Atlas: ${list.map((d) => d.name).join(', ')}`}>
      {list.slice(0, 8).map((d) => (
        <i key={d.id} title={d.name} style={{ background: DOT[d.kind] || '#a29fae' }} />
      ))}
      {list.length > 8 && <small>+{list.length - 8}</small>}
      {gone.length > 0 && <small className="wk-atlas-gone" title={`Desde aquí falta: ${gone.join(', ')}`}>· falta {gone[0]}{gone.length > 1 ? ` y ${gone.length - 1} más` : ''}</small>}
    </span>
  )
}

/** A non-blocking note before freezing an edition or exporting: findings waiting in the tray. */
export function AtlasNotice({ bookId, count }) {
  const [n, setN] = useState(count ?? 0)
  useEffect(() => {
    if (count != null || !bookId) return
    atlasApi.summary(bookId).then((s) => setN(s?.findings || 0)).catch(() => {})
  }, [bookId, count])
  if (!n) return null
  return (
    <p className="mt-2 text-xs text-ink-2" role="note">
      El Atlas tiene {n} {n === 1 ? 'hallazgo' : 'hallazgos'} sin revisar.{' '}
      <Link className="underline" to={`/estudio/libro/${bookId}/atlas/hallazgos`}>
        Ver la bandeja
      </Link>{' '}
      (no impide continuar).
    </p>
  )
}
