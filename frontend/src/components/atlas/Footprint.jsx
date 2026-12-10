import { useEffect, useMemo, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { footprintSummary } from '../../lib/atlas/geometry'
import { CATEGORIES } from '../../lib/atlas/sky'
import { kindLabel } from './Cards'
import { Method, OriginTag } from './Origin'
import { typeLabel } from '../../lib/atlas/families'
import { GroupSelect, inGroup } from './Analysis'
import { useAtlasConfig } from './Editing'

/**
 * Huella por capítulo (Bloque 3, GET /footprint): one row per card, one cell per chapter in reading order, its shade the
 * number of times the text names it there. Each row says where the card is born, where it is last seen, how many times
 * it comes back and its longest absence — counts, nothing interpreted.
 */
export default function Footprint({ bookId, onOpen }) {
  const [data, setData] = useState(null)
  const [cat, setCat] = useState('')
  const rev = useAtlasRevision(bookId)
  const cfg = useAtlasConfig(bookId)
  const [group, setGroup] = useState('')
  useEffect(() => {
    atlasApi.footprint(bookId).then(setData).catch(() => setData({ chapters: [], entities: [] }))
  }, [bookId, rev])
  const rows = useMemo(() => {
    const kinds = CATEGORIES.find((c) => c.key === cat)?.kinds
    return (data?.entities || []).filter((e) => (!kinds || kinds.includes(e.kind)) && inGroup(cfg, group, e.id)).slice(0, 80)
  }, [data, cat, cfg, group])
  if (!data) return <p className="atlas-hint">Calculando…</p>
  const chapters = data.chapters || []
  const max = Math.max(1, ...rows.flatMap((e) => e.counts))
  return (
    <section aria-label="Huella por capítulo">
      <div className="atlas-seg" role="group" aria-label="Qué fichas">
        <button type="button" aria-pressed={!cat} onClick={() => setCat('')}>Todas</button>
        {CATEGORIES.filter((c) => c.kinds.length).map((c) => (
          <button key={c.key} type="button" aria-pressed={cat === c.key} onClick={() => setCat(c.key)}>{c.title}</button>
        ))}
      </div>
      <GroupSelect cfg={cfg} value={group} onChange={setGroup} />
      {rows.length === 0 ? (
        <p className="atlas-empty">Ninguna ficha de este tipo aparece todavía en el texto. Pulsa «Leer libro» o crea la ficha: el Atlas la buscará en lo que ya escribiste.</p>
      ) : (
        <div className="atlas-sheet atlas-foot-wrap">
          <table className="atlas-foot">
            <thead>
              <tr>
                <th scope="col">Ficha</th>
                {chapters.map((ch, i) => <th key={ch.writingId} scope="col" title={ch.title}>{i + 1}</th>)}
                <th scope="col">Pulso</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const s = footprintSummary(e.counts)
                return (
                  <tr key={e.id}>
                    <th scope="row">
                      <button type="button" className="atlas-foot-name" onClick={() => onOpen?.(e)}>{e.name}</button>
                      <small>{kindLabel(e.kind)} · {e.total} {e.total === 1 ? 'vez' : 'veces'}</small>
                      <OriginTag row={e} />
                    </th>
                    {e.counts.map((n, i) => (
                      <td key={i} className={n ? 'is-on' : ''} style={n ? { '--a': (0.25 + 0.75 * (n / max)).toFixed(2) } : undefined}
                        title={`${e.name} · capítulo ${i + 1} «${chapters[i]?.title || ''}»: ${n} ${n === 1 ? 'vez' : 'veces'}`}>
                        {n || ''}
                      </td>
                    ))}
                    <td className="atlas-foot-sum">
                      nace en el {s.born} · última en el {s.last} · vuelve {s.returns} {s.returns === 1 ? 'vez' : 'veces'}
                      {s.longestGap ? ` · ausente del ${s.longestGap[0]} al ${s.longestGap[1]}` : ''}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <FamilyRows data={data} chapters={chapters} />
      <p className="atlas-hint">Cada columna es un capítulo, en orden de lectura; el número dice cuántas veces lo nombra el texto (regla: sus nombres y alias). «Vuelve» cuenta las reapariciones tras al menos un capítulo de ausencia.</p>
    </section>
  )
}

/**
 * Huella de las familias semánticas: one row per family of the author's, one cell per chapter with the places where its words
 * appear (exacta, variante morfológica, campo semántico), the words that showed up with their type and a quote for each.
 * Computed by rule in the local engine: «generado · sin confirmar», it never replaces the cards' own count above.
 */
export function FamilyRows({ data, chapters }) {
  const rows = data?.families || []
  if (!rows.length) return null
  const max = Math.max(1, ...rows.flatMap((f) => f.counts))
  return (
    <div className="atlas-sheet atlas-foot-wrap" aria-label="Huella de las familias semánticas">
      <table className="atlas-foot">
        <caption className="atlas-eyebrow">Familias semánticas · <Method value="regla" /> generado · sin confirmar</caption>
        <thead>
          <tr>
            <th scope="col">Familia</th>
            {chapters.map((ch, i) => <th key={ch.writingId} scope="col" title={ch.title}>{i + 1}</th>)}
            <th scope="col">Palabras que aparecieron</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((f) => (
            <tr key={f.key}>
              <th scope="row">
                <span className="atlas-foot-name">{f.label}</span>
                <small>familia · {f.total} {f.total === 1 ? 'lugar' : 'lugares'}{f.cards?.length ? ` · de ${f.cards.map((c) => c.name).join(', ')}` : ''}</small>
              </th>
              {f.counts.map((n, i) => (
                <td key={i} className={n ? 'is-on' : ''} style={n ? { '--a': (0.25 + 0.75 * (n / max)).toFixed(2) } : undefined}
                  title={`${f.label} · capítulo ${i + 1} «${chapters[i]?.title || ''}»: ${n} ${n === 1 ? 'lugar' : 'lugares'}`}>
                  {n || ''}
                </td>
              ))}
              <td className="atlas-foot-sum">
                {f.terms.map((t) => `«${t.termino_texto}» (${typeLabel(t.tipo_coincidencia)}, ${t.count})`).join(', ')}
                {f.quotes?.[0] && <q className="atlas-evidence-quote">{f.quotes[0].cita}</q>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
