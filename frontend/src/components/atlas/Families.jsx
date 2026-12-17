import Expandable from './Expandable'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { familyBody, familyForm, keep, termsByType, typeLabel } from '../../lib/atlas/families'
import { useAtlasConfig } from './Editing'
import { Method } from './Origin'
import CardSelect from './CardSelect'
import { useAtlasCapabilities } from '../../lib/atlas/capabilities'
import Board from './Board'
import FamilyCluster from './FamilyCluster'

/**
 * Familias semánticas · the author's families (canonical term, variants, semantic field), crossed with the text by the local
 * engine: nothing leaves the machine. Each word that appeared says what it is (exacta, variante morfológica, campo semántico), its
 * family and its exact quote. What the engine finds is «Generado · sin confirmar»; the family itself is hers. Saving or deleting
 * one goes through the book's menus (Historial, deshacer).
 */
export default function Families({ bookId, cards = [] }) {
  const cfg = useAtlasConfig(bookId)
  const caps = useAtlasCapabilities()
  const engine = caps.heavyAnalysis // the text reading (matches, drafts) is the heavy engine; writing the families by hand is not
  const rev = useAtlasRevision(bookId)
  const [data, setData] = useState(null)
  const [editing, setEditing] = useState(null) // index | 'new' | { draft }
  const [msg, setMsg] = useState('')
  const [pickCard, setPickCard] = useState('')
  const [busy, setBusy] = useState(false)
  const saved = cfg.families || []
  useEffect(() => {
    if (!caps.ready) return undefined
    if (!engine) return setData({ families: [] })
    atlasApi.families?.(bookId)?.then(setData).catch(() => setData({ families: [] }))
  }, [bookId, rev, engine, caps.ready])
  const save = async (next, text) => {
    try {
      await atlasApi.putConfig(bookId, { families: next })
      setEditing(null)
      setMsg(text)
    } catch (e) {
      setMsg(e?.message || 'No se pudo guardar.')
    }
  }
  const suggest = async () => {
    if (!pickCard) return
    setBusy(true)
    setMsg('')
    try {
      const out = await atlasApi.suggestFamily(bookId, Number(pickCard))
      setEditing({ draft: out })
    } catch (e) {
      setMsg(e?.message || 'No se pudo preparar el borrador.')
    } finally {
      setBusy(false)
    }
  }
  const result = (key) => (data?.families || []).find((f) => f.key === key)
  const th = data?.thresholds
  return (
    <section aria-label="Familias semánticas">
      <details className="atlas-more atlas-quiet">
        <summary>Cómo funcionan las familias</summary>
        <p className="atlas-lead">Reúne las palabras de una misma idea: el término canónico, sus variantes y los términos de su campo. El Atlas las busca en tu texto en tu equipo, sin servicios externos, y te enseña qué palabra apareció, de qué tipo y en qué cita. Tú decides qué hacer con lo que encuentra.</p>
      </details>
      <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
      {saved.length === 0 && editing == null && <p className="atlas-empty">Aún no tienes familias. Crea una, o elige una ficha y deja que el Atlas te prepare un borrador con las palabras de tu propio libro.</p>}
      {saved.map((f, i) => {
        const res = result(f.key)
        return editing === i ? (
          <FamilyForm key={f.key} start={familyForm(f)} cards={cards} groups={cfg.groups || []} onCancel={() => setEditing(null)}
            onSave={(body) => save(saved.map((x, k) => (k === i ? body : keep(x))), 'Familia guardada: el Atlas ya la cruza con el texto.')} />
        ) : (
          <article key={f.key} className="atlas-sheet atlas-family">
            <div className="atlas-actions" style={{ marginTop: 0 }}>
              <b>{f.label}</b>
              {f.canonical !== f.label && <span className="atlas-method">término canónico: {f.canonical}</span>}
              <button type="button" className="atlas-btn is-sm" onClick={() => setEditing(i)}>Editar</button>
              <button type="button" className="atlas-btn is-sm"
                onClick={() => save(saved.filter((_x, k) => k !== i).map(keep), 'Familia borrada: lo que proponía se retiró. Puedes deshacerlo en Historial.')}>Borrar</button>
            </div>
            <Expandable label="Familia semántica"><FamilyCluster family={f} onChange={(next) => save(saved.map((x, k) => (k === i ? keep(next) : keep(x))), 'Familia guardada.')} /></Expandable>
            {f.note && <p className="atlas-hint">Tu nota: {f.note}</p>}
            {res && <FamilyResult res={res} bookId={bookId} cards={cards} />}
          </article>
        )
      })}
      {editing === 'new' && <FamilyForm start={familyForm()} cards={cards} groups={cfg.groups || []} onCancel={() => setEditing(null)} onSave={(body) => save([...saved.map(keep), body], 'Familia creada: el Atlas ya la cruza con el texto.')} />}
      {editing?.draft && (
        <FamilyForm start={familyForm(editing.draft.draft)} draft={editing.draft} cards={cards} groups={cfg.groups || []} onCancel={() => setEditing(null)}
          onSave={(body) => save([...saved.map(keep), body], 'Familia guardada: ya es tuya y el Atlas la cruza con el texto.')} />
      )}
      {editing == null && (
        <div className="atlas-actions">
          <button type="button" className="atlas-btn is-primary is-sm" onClick={() => setEditing('new')}>Nueva familia</button>
          {engine ? (
            <>
              <span className="atlas-eyebrow">o a partir de una ficha</span>
              <CardSelect cards={cards} value={pickCard} onChange={setPickCard} label="Ficha para el borrador" placeholder="elige una ficha…" />
              <button type="button" className="atlas-btn is-sm" disabled={!pickCard || busy} onClick={suggest}>{busy ? 'Preparando…' : 'Sugerir borrador'}</button>
            </>
          ) : (
            <span className="atlas-hint" role="note">{caps.message}</span>
          )}
        </div>
      )}
      {th && (
        <p className="atlas-hint">{data.rule}</p>
      )}
      <p className="atlas-hint">Lo que cruza el motor también llega a Huella, Resonancias, Relaciones (como vínculos sin confirmar con su cita) y Consultas. Nada de esto toca tus fichas fijadas, tus campos ni tu manuscrito.</p>
    </section>
  )
}

function FamilyResult({ res, bookId, cards }) {
  const byId = Object.fromEntries(cards.map((c) => [c.id, c.name]))
  const groups = termsByType(res.terms)
  return (
    <div className="atlas-family-result">
      <p className="atlas-proposal-rule">
        <Method value={res.method} /> <span className="atlas-method">Generado · sin confirmar</span>{' '}
        {res.places} {res.places === 1 ? 'lugar' : 'lugares'} en {res.writings} {res.writings === 1 ? 'capítulo' : 'capítulos'} ({res.paragraphs} {res.paragraphs === 1 ? 'párrafo' : 'párrafos'})
        {res.cardIds?.length ? ` · de las fichas ${res.cardIds.map((i) => `«${byId[i] || '?'}»`).join(', ')}` : ''}
        {!res.proposes && res.places > 0 ? ' · por debajo del umbral: no propone nada' : ''}
      </p>
      {groups.length === 0 && <p className="atlas-hint">Ninguna palabra de esta familia aparece todavía en el texto.</p>}
      {groups.map((g) => (
        <div key={g.type}>
          <span className="atlas-eyebrow">{g.label}</span>
          <Board title="Familias semánticas">
          <ul className="atlas-notes-grid atlas-list">
            {g.terms.map((t) => (
              <li key={t.termino_texto + t.tipo_coincidencia}>
                <details>
                  <summary>«{t.termino_texto}» · {t.count} {t.count === 1 ? 'vez' : 'veces'}{t.tipo_coincidencia === 'variante_morfologica' && !t.declarada ? ' · por la raíz' : ''}</summary>
                  {t.quotes.map((q, i) => (
                    <blockquote key={i} className="atlas-quote is-small">«{q.cita}»
                      <small>cap. {q.chapter} · {typeLabel(t.tipo_coincidencia)} · <Link to={`/estudio/libro/${bookId}/escrito/${q.writingId}?cita=${q.start}-${q.end}`}>ir al pasaje</Link></small>
                    </blockquote>
                  ))}
                </details>
              </li>
            ))}
          </ul>
          </Board>
        </div>
      ))}
      {res.lone > 0 && <p className="atlas-hint">{res.lone} {res.lone === 1 ? 'término de campo suelto no cuenta' : 'términos de campo sueltos no cuentan'}: solos en su párrafo, no bastan.</p>}
      {res.ignored.length > 0 && <p className="atlas-hint">Ignorados: {res.ignored.map((x) => `«${x.term}» (${x.reason})`).join(', ')}.</p>}
      {res.discarded.length > 0 && <p className="atlas-hint">Descartados: {res.discarded.map((x) => `«${x.term}» (${x.reason})`).join(', ')}.</p>}
    </div>
  )
}

export function FamilyForm({ start, draft = null, cards, groups = [], onSave, onCancel }) {
  const [form, setForm] = useState(start)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const fichaGroups = groups.filter((g) => g.type === 'fichas' && !g.hidden)
  const toggle = (k, v) => setForm((f) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] }))
  return (
    <form className="atlas-sheet atlas-tl-form atlas-family-form" aria-label="Familia semántica" onSubmit={(ev) => {
      ev.preventDefault()
      if (form.canonical.trim()) onSave(familyBody(form))
    }}>
      {draft && (
        <div className="atlas-family-draft" role="note">
          <p className="atlas-proposal-rule"><Method value="estadistica" /> <span className="atlas-method">Borrador · sin confirmar</span> {draft.rule}</p>
          {draft.evidence.length > 0 && (
            <ul className="atlas-evidence" aria-label="En qué se basa el borrador">
              {draft.evidence.map((e) => (
                <li key={e.termino_texto}><q className="atlas-evidence-quote">{e.cita}</q><small> · «{e.termino_texto}» en {e.paragraphs} párrafos, {e.lift} veces más que en el resto</small></li>
              ))}
            </ul>
          )}
        </div>
      )}
      <label>Término canónico <input autoComplete="off" name="canonical" required maxLength={60} value={form.canonical} onChange={set('canonical')} placeholder="luto" /></label>
      <label>Nombre de la familia <input autoComplete="off" name="label" maxLength={60} value={form.label} onChange={set('label')} placeholder="como el término canónico" /></label>
      <label>Variantes (formas afines)<textarea name="variants" rows={2} value={form.variants} onChange={set('variants')} placeholder="enlutada, enlutar" /></label>
      <label>Campo semántico<textarea name="field" rows={2} value={form.field} onChange={set('field')} placeholder="duelo, lágrimas, velorio" /></label>
      <label>No confundir con<textarea name="exclude" rows={1} value={form.exclude} onChange={set('exclude')} placeholder="puerto" /></label>
      <fieldset className="atlas-family-cards">
        <legend>Fichas de esta familia</legend>
        {cards.map((c) => (
          <label key={c.id} className="atlas-check"><input type="checkbox" checked={form.entities.includes(c.id)} onChange={() => toggle('entities', c.id)} /> {c.name}</label>
        ))}
        {fichaGroups.map((g) => (
          <label key={g.key} className="atlas-check"><input type="checkbox" checked={form.groups.includes(g.key)} onChange={() => toggle('groups', g.key)} /> grupo · {g.label}</label>
        ))}
        {cards.length === 0 && <small>Aún no hay fichas.</small>}
      </fieldset>
      <label>Nota <input autoComplete="off" name="note" maxLength={500} value={form.note} onChange={set('note')} placeholder="por qué, para ti" /></label>
      <button type="submit" className="atlas-btn is-primary is-sm">Guardar familia</button>
      <button type="button" className="atlas-btn is-sm" onClick={onCancel}>Cancelar</button>
    </form>
  )
}
