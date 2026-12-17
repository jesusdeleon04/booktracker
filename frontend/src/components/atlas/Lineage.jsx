import Expandable from './Expandable'
import { useEffect, useMemo, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { GroupSelect } from './Analysis'
import { Basis, BasisLegend, CorpusScore, originBasis, useCorpus } from './Basis'
import { useAtlasConfig } from './Editing'
import { OriginTag } from './Origin'
import CardSelect from './CardSelect'
import { contextKinds } from '../../lib/atlas/kinds'
import AtlasSelect from './AtlasSelect'
import Board from './Board'
import KinMap from './KinMap'

/**
 * Bloque C1 · Linaje: the family tree by generations (longest path progenitor → child; partners and siblings on the same
 * row), a plain list of the same on a phone, every tie with its basis (the text's quote, a proposal or the author's
 * decision), its inverse read from the other side, and forms to add, retype, accept, dismiss or delete. Kinship derived
 * from the graph (grandparents, uncles, cousins, in-laws) is computed when a person is opened, with its chain: never stored.
 */
export default function Lineage({ bookId, cards = [], phone = false, onOpen }) {
  const corpus = useCorpus()
  const cfg = useAtlasConfig(bookId)
  const rev = useAtlasRevision(bookId)
  const [group, setGroup] = useState('')
  const [tree, setTree] = useState(null)
  const [open, setOpen] = useState(null)
  const [derived, setDerived] = useState(null)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    let live = true
    atlasApi.kin(bookId, group ? { group: `g:${group}` } : undefined).then((d) => live && setTree(d)).catch(() => live && setTree({ people: [], edges: [], generations: [], types: [] }))
    return () => {
      live = false
    }
  }, [bookId, group, rev])
  useEffect(() => {
    if (!open) return setDerived(null)
    let live = true
    atlasApi.kinDerived(bookId, open).then((d) => live && setDerived(d)).catch(() => live && setDerived(null))
    return () => {
      live = false
    }
  }, [bookId, open, rev])
  const names = useMemo(() => Object.fromEntries([...(tree?.people || []), ...cards].map((p) => [p.id, p.name])), [tree, cards])
  const kinTypes = (tree?.types || []).filter((t) => t.base === 'parentesco')
  const run = async (fn, text) => {
    try {
      await fn()
      setMsg(text)
    } catch (e) {
      setMsg(e?.message || 'No se pudo.')
    }
  }
  const people = cards.filter((c) => c.kind === 'personaje')
  const edges = tree?.edges || []
  const of = (id) => edges.filter((e) => e.a === id || e.b === id)
  const tie = (e, from) => (e.a === from ? `${e.label} «${names[e.b]}»` : `${e.inverseLabel || e.label} «${names[e.a]}»`)

  return (
    <section aria-label="Linaje">
      <details className="atlas-more atlas-quiet">
        <summary>Cómo leer el árbol</summary>
        <p className="atlas-lead">El árbol sale de tus parentescos y de los que el texto dice («hija de», «la hermana de», «viuda de»). Lo que propone el Atlas lleva su frase y espera tu decisión.</p>
        <BasisLegend />
        <CorpusScore corpus={corpus} method="parentesco" />
      </details>
      <GroupSelect cfg={cfg} value={group} onChange={setGroup} label="Familia o grupo" />
      <p className="atlas-hint" role="status" aria-live="polite">{msg}</p>
      {tree && (
        <Expandable label="Linaje"><KinMap bookId={bookId} tree={tree} cards={cards} types={kinTypes} selected={open} onSelect={(i) => setOpen(open === i ? null : i)} onOpen={onOpen} onDone={setMsg} /></Expandable>
      )}
      <details className="atlas-more atlas-quiet">
      <summary>Ver como lista</summary>
      {tree && tree.people.length > 0 && !phone && (
        <div className="atlas-tree" role="list" aria-label="Árbol por generaciones">
          {tree.generations.map((row, g) => (
            <div key={g} className="atlas-tree-row" role="listitem" aria-label={`Generación ${g + 1}`}>
              <span className="atlas-eyebrow">Generación {g + 1}</span>
              <div className="atlas-tree-people">
                {row.map((id) => (
                  <button key={id} type="button" className="atlas-tree-person" aria-pressed={open === id} onClick={() => setOpen(open === id ? null : id)}>
                    <b>{names[id]}</b>
                    <small>{of(id).filter((e) => ['pareja'].includes(e.role)).map((e) => `${e.label} ${names[e.a === id ? e.b : e.a]}`).join(' · ')}</small>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {tree && tree.people.length > 0 && phone && (
        <Board title="Linaje">
        <ul className="atlas-notes-grid is-wide atlas-tree-list" aria-label="Linaje en lista">
          {[...tree.people].sort((x, y) => x.generation - y.generation || x.name.localeCompare(y.name)).map((p) => (
            <li key={p.id}>
              <button type="button" className="atlas-tree-person" aria-pressed={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
                <b>{p.name}</b> <small>generación {p.generation + 1}</small>
              </button>
              <small>{of(p.id).map((e) => tie(e, p.id)).join(' · ')}</small>
            </li>
          ))}
        </ul>
        </Board>
      )}
      {open && (
        <article className="atlas-sheet" aria-label={`Parentescos de ${names[open]}`}>
          <h3 className="atlas-h3">{names[open]}</h3>
          {of(open).map((e) => (
            <div key={e.id} className="atlas-kin-tie">
              <span>{tie(e, open)}</span> <Basis kind={originBasis(e.origin)} /> <OriginTag row={e} />
              {e.quotes?.[0] && <p className="atlas-kin-quote"><Basis kind="texto" /> <q>{e.quotes[0].quote}</q></p>}
            </div>
          ))}
          <div className="atlas-sec">Derivados (calculados ahora, no se guardan)</div>
          {derived && derived.derived.length === 0 && <p className="atlas-hint">Nada que derivar con lo que hay.</p>}
          <ul className="atlas-derived">
            {(derived?.derived || []).map((d, i) => (
              <li key={i}>
                <b>{d.relation} «{d.ofName}»</b> <Basis kind="regla" />
                <small> porque {d.chain.map((c) => c.desc).join(' y ')}{d.basis === 'propuesta' ? ' (alguna premisa está sin confirmar)' : ''}</small>
              </li>
            ))}
          </ul>
        </article>
      )}
      <div className="atlas-sec">Parentescos</div>
      <Board title="Parentescos">
      <ul className="atlas-notes-grid is-wide atlas-kin-list">
        {edges.map((e) => (
          <li key={e.id} className="atlas-kin-tie">
            <span>«{names[e.a]}» {e.label} «{names[e.b]}»</span>
            {e.inverseLabel && e.inverseLabel !== e.label && <small> (y «{names[e.b]}» {e.inverseLabel} «{names[e.a]}»)</small>}
            {' '}<Basis kind={originBasis(e.origin)} /> <OriginTag row={e} />
            {!e.key && <small> · sin subtipo: elígelo para que cuente en las reglas</small>}
            {e.quotes?.[0] && <p className="atlas-kin-quote"><Basis kind="texto" /> <q>{e.quotes[0].quote}</q></p>}
            <div className="atlas-actions" style={{ marginTop: 4 }}>
              <AtlasSelect aria-label={`Tipo de parentesco de ${names[e.a]} y ${names[e.b]}`} value={e.key || ''} onChange={(ev) => run(() => atlasApi.kinType(bookId, e.id, ev.target.value), 'Tipo cambiado: ahora es tuyo.')}>
                {!e.key && <option value="">elige…</option>}
                {kinTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </AtlasSelect>
              {e.origin === 'generated_unconfirmed' && (
                <>
                  <button type="button" className="atlas-btn is-primary is-sm" onClick={() => run(() => atlasApi.act(bookId, 'relations', e.id, 'accept'), 'Parentesco confirmado.')}>Aceptar</button>
                  <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.act(bookId, 'relations', e.id, 'dismiss'), 'Descartado: no volverá mientras el texto no cambie.')}>Descartar</button>
                </>
              )}
              <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.deleteRelation(bookId, e.id), 'Parentesco borrado. Puedes deshacerlo en Historial.')}>Borrar</button>
            </div>
          </li>
        ))}
      </ul>
      </Board>
      {people.length >= 2 && (
        <form className="atlas-tl-form" aria-label="Nuevo parentesco" onSubmit={(ev) => {
          ev.preventDefault()
          const f = ev.currentTarget.elements
          const body = { sourceId: Number(f.namedItem('a').value), key: f.namedItem('key').value, targetId: Number(f.namedItem('b').value), note: f.namedItem('note').value.trim() }
          if (body.sourceId === body.targetId) return setMsg('Elige dos personas distintas.')
          run(() => atlasApi.kinCreate(bookId, body), 'Parentesco creado: es tuyo.')
        }}>
          <CardSelect cards={cards} kinds={contextKinds('linaje')} name="a" label="Persona" defaultValue={people[0].id} />
          <AtlasSelect name="key" aria-label="Es…" defaultValue="progenitor">{kinTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</AtlasSelect>
          <CardSelect cards={cards} kinds={contextKinds('linaje')} name="b" label="De quién" defaultValue={people[1].id} />
          <label>Nota <input autoComplete="off" name="note" maxLength={200} placeholder="opcional" /></label>
          <button type="submit" className="atlas-btn is-primary is-sm">Añadir parentesco</button>
        </form>
      )}
      {tree?.note && <p className="atlas-hint">{tree.note}</p>}
      </details>
    </section>
  )
}
