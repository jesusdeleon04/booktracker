import { useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { label, values } from '../../lib/atlas/vocab'
import { Basis } from './Basis'
import GeminiDraft from './GeminiDraft'
import AtlasSelect from './AtlasSelect'

const MARK = '[Borrador de Gemini, aceptado por mí]'
const quoted = (q) => `«${q}»`

/** The accepted blocks as plain lines for the author's notes: marked as Gemini's, with the literal quote each rests on. */
export const roleText = (r) => [MARK, `Rol: ${r.sintesisDeRol}`, ...(r.citasDelRol || []).map((c) => quoted(c.quote))].join('\n')
export const traitsText = (r) => [MARK, 'Rasgos y estados:', ...(r.rasgos || []).map((t) => `- ${t.rasgo} ${quoted(t.quote)}`)].join('\n')
export const evolutionText = (r) => [MARK, 'Evolución observada:', ...(r.evolucion || []).map((t) => `- ${t.tramo}: ${t.cambio} ${quoted(t.quote)}`)].join('\n')

/** Appends to the author's notes, never replaces them: re-reads the card first, so what she wrote meanwhile is kept. */
export async function appendToNotes(bookId, id, text) {
  const fresh = await atlasApi.entity(bookId, id)
  const current = fresh?.notes || ''
  if (current.includes(text)) return fresh
  return atlasApi.updateEntity(bookId, id, { notes: [current, text].filter(Boolean).join('\n\n') })
}

/** Plain versions of the text blocks, for a card field (the notes keep the marked version with its quotes). */
export const roleField = (r) => r.sintesisDeRol
export const traitsField = (r) => (r.rasgos || []).map((t) => t.rasgo).join(' ')
export const evolutionField = (r) => (r.evolucion || []).map((t) => `${t.tramo}: ${t.cambio}`).join(' ')

const isEmpty = (v) => !String(v ?? '').trim()

/**
 * Accepting a text block, without ever overwriting what is hers. Re-reads the card, then:
 *  1. the matching field of the card (rol / descripcion / cambia) is EMPTY → fill it with the plain text;
 *  2. it already has text → append to her notes, but only if the notes are not hers (not in `authorFields`) and the card is not locked;
 *  3. otherwise → change nothing and say so (a locked card or her own notes are never touched).
 * `plain` is what goes in a field; `marked` (Gemini's mark + literal quotes) is what goes in the notes.
 */
export async function placeText(bookId, id, { attr, label, plain, marked }) {
  const fresh = await atlasApi.entity(bookId, id)
  const attrs = fresh?.attrs || {}
  if (isEmpty(attrs[attr])) {
    await atlasApi.updateEntity(bookId, id, { attrs: { ...attrs, [attr]: plain } })
    return `Escrito en «${label}»: ahora es tuyo.`
  }
  if (fresh?.locked || (fresh?.authorFields || []).includes('notes')) {
    throw new Error(`«${label}» ya tiene tu texto y tus notas están protegidas: no se ha cambiado nada. Edita la propuesta y pégala donde quieras.`)
  }
  await appendToNotes(bookId, id, marked)
  return `«${label}» ya tenía texto: se añadió a tus notas, sin tocar lo que ya escribiste.`
}

/** One proposal with its three answers: Aceptar (as it is), Editar (change it, then accept) or Descartar. */
function Unit({ ui, editor, initial, onAccept, children }) {
  const [phase, setPhase] = useState('open') // open | edit | done | gone
  const [draft, setDraft] = useState(initial)
  const [msg, setMsg] = useState('')
  const accept = async (value) => {
    try {
      setMsg((await onAccept(value, value !== initial)) || 'Guardado: ahora es tuyo.')
      setPhase('done')
    } catch (err) {
      setMsg(err?.message || 'No se pudo guardar.')
    }
  }
  if (phase === 'gone') return null
  if (phase === 'done') return <p className={ui.hint} role="status">{msg}</p>
  return (
    <div className="atlas-gemini-unit">
      {phase === 'edit' ? editor(draft, setDraft) : children}
      <div className={ui.row}>
        <button type="button" className={ui.btn} onClick={() => accept(phase === 'edit' ? draft : initial)}>{phase === 'edit' ? 'Guardar lo editado' : 'Aceptar'}</button>
        {phase === 'open' && <button type="button" className={ui.btn} onClick={() => setPhase('edit')}>Editar</button>}
        {phase === 'edit' && <button type="button" className={ui.btn} onClick={() => { setDraft(initial); setPhase('open') }}>Cancelar</button>}
        <button type="button" className={ui.btn} onClick={() => setPhase('gone')}>Descartar</button>
      </div>
      {msg && <p className={ui.hint} role="alert">{msg}</p>}
    </div>
  )
}

const UI = {
  atlas: { btn: 'atlas-btn is-sm', hint: 'atlas-hint', sec: 'atlas-sec', row: 'atlas-actions', field: '' },
  drawer: { btn: 'atlas-drawer-btn', hint: 'atlas-drawer-hint', sec: 'atlas-drawer-sec', row: 'atlas-drawer-row', field: 'atlas-drawer-field' },
}

function Quote({ q, chapter, ui }) {
  return <p className="atlas-kin-quote"><Basis kind="texto" /> <q>{q}</q>{chapter && <small className={ui.hint}> {chapter}</small>}</p>
}

/** The five blocks of an AnalisisPersonaje draft. Accepting writes only through the card's usual endpoints and only
 *  what the author accepts: alias → «otro nombre», relation → a new relation, the rest → appended to her notes. */
export function CharacterBlocks({ bookId, entity, result: r, variant = 'atlas' }) {
  const ui = UI[variant] || UI.atlas
  const textarea = (rows) => (v, set) => <textarea className={ui.field} rows={rows} style={{ width: '100%' }} value={v} onChange={(ev) => set(ev.target.value)} aria-label="Editar la propuesta" />
  // plain text → the card's empty field; if it is taken, the marked text with its quotes → her notes (see placeText)
  const place = (attr, label, marked) => async (value, edited) => placeText(bookId, entity.id, { attr, label, plain: value, marked: edited ? `${MARK}
${value}` : marked })
  const none = !r.alias?.length && !r.sintesisDeRol && !r.rasgos?.length && !r.relaciones?.length && !r.evolucion?.length
  return (
    <>
      {none && <p className={ui.hint}>No hay nada que proponer.</p>}
      {r.alias?.length > 0 && <div className={ui.sec}>Otros nombres detectados</div>}
      {(r.alias || []).map((a) => (
        <Unit key={a.form} ui={ui} initial={a.form}
          editor={(v, set) => <input autoComplete="off" className={ui.field} value={v} maxLength={200} onChange={(ev) => set(ev.target.value)} aria-label="Editar el otro nombre" />}
          onAccept={async (form) => { await atlasApi.addAlias(bookId, entity.id, String(form).trim()); return `«${String(form).trim()}» añadido como otro nombre.` }}>
          <p><b>{a.form}</b></p>
          <Quote q={a.quote} chapter={a.chapter} ui={ui} />
        </Unit>
      ))}
      {r.sintesisDeRol && <div className={ui.sec}>Función en los pasajes</div>}
      {r.sintesisDeRol && (
        <Unit ui={ui} initial={roleField(r)} editor={textarea(5)} onAccept={place('rol', 'Rol en la historia', roleText(r))}>
          <p>{r.sintesisDeRol}</p>
          {(r.citasDelRol || []).map((c, i) => <Quote key={i} q={c.quote} chapter={c.chapter} ui={ui} />)}
        </Unit>
      )}
      {r.rasgos?.length > 0 && <div className={ui.sec}>Rasgos, estados y acciones</div>}
      {r.rasgos?.length > 0 && (
        <Unit ui={ui} initial={traitsField(r)} editor={textarea(6)} onAccept={place('descripcion', 'Descripción', traitsText(r))}>
          {r.rasgos.map((t, i) => <div key={i}><p>{t.rasgo}</p><Quote q={t.quote} chapter={t.chapter} ui={ui} /></div>)}
        </Unit>
      )}
      {r.relaciones?.length > 0 && <div className={ui.sec}>Relaciones sugeridas</div>}
      {(r.relaciones || []).map((l) => (
        <Unit key={`${l.fichaId}-${l.tipo}`} ui={ui} initial={l.tipo}
          editor={(v, set) => (
            <AtlasSelect className={ui.field} value={v} onChange={(ev) => set(ev.target.value)} aria-label={`Tipo de relación con ${l.ficha}`}>
              {values('relation_type').map((k) => <option key={k} value={k}>{label('relation_type', k) || k}</option>)}
            </AtlasSelect>
          )}
          onAccept={async (type) => {
            await atlasApi.createRelation(bookId, { sourceId: entity.id, targetId: l.fichaId, type, directed: false, sign: 0, label: '' })
            return `Relación con «${l.ficha}» creada: ahora es tuya.`
          }}>
          <p><b>{l.ficha}</b> · {label('relation_type', l.tipo) || l.tipo}: {l.motivo}</p>
          <Quote q={l.quote} chapter={l.chapter} ui={ui} />
        </Unit>
      ))}
      {r.evolucion?.length > 0 && <div className={ui.sec}>Evolución observada</div>}
      {r.evolucion?.length > 0 && (
        <Unit ui={ui} initial={evolutionField(r)} editor={textarea(6)} onAccept={place('cambia', 'Cómo cambia', evolutionText(r))}>
          {r.evolucion.map((t, i) => <div key={i}><p>{t.tramo}: {t.cambio}</p><Quote q={t.quote} chapter={t.chapter} ui={ui} /></div>)}
        </Unit>
      )}
    </>
  )
}

/** «Analizar personaje con Gemini»: optional and on demand, in the card of a Personaje (Atlas and the editor's drawer). */
export default function CharacterGemini({ bookId, entity, variant = 'atlas' }) {
  return (
    <GeminiDraft label="Analizar personaje con Gemini" variant={variant} expandable
      hintText="Opcional. Envía a Gemini solo las citas que anclaste a esta ficha (no los capítulos); no escribe prosa ni guarda nada sin tu aceptación."
      run={(o) => atlasApi.geminiCharacter(bookId, entity.id, o)}
      renderResult={(result) => <CharacterBlocks bookId={bookId} entity={entity} result={result} variant={variant} />} />
  )
}
