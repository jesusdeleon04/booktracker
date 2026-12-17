import { useEffect, useState } from 'react'
import { atlasApi } from '../../lib/atlas/api'
import { KINDS_WITH_QUOTES, KIND_FIELDS, KIND_LABEL, KIND_ORDER, kindPayload } from '../../lib/atlas/kinds'
import KindForm from './KindForm'

export const NO_QUOTES_YET = 'Sin citas todavía. Selecciona un pasaje en la máquina de escribir y pulsa “Como cita”, o ancla las menciones que el texto ya contiene.'

/**
 * «+ Nueva ficha»: choose a kind → name + that kind's form (KindForm) → «Crear ficha». Everything is the author's and
 * optional but the name; a card is created through the usual createEntity with kindPayload, never filled in by the app.
 * Quotes cannot be anchored without a passage, so a symbol shows how they will be added instead of inventing any.
 */
export default function NewCard({ bookId, cards = [], kind: initial = 'personaje', onCreated, onCancel, variant = 'atlas' }) {
  const [kind, setKind] = useState(KIND_ORDER.includes(initial) ? initial : 'personaje')
  const [name, setName] = useState('')
  const [values, setValues] = useState({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => setValues({}), [kind])
  const drawer = variant === 'drawer'
  const cls = drawer ? 'atlas-drawer-field' : 'atlas-newcard-field'
  const btn = drawer ? 'atlas-drawer-btn' : 'atlas-btn'
  const submit = async (ev) => {
    ev.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setErr('')
    try {
      const created = await atlasApi.createEntity(bookId, { name: name.trim(), kind, ...kindPayload(kind, values) })
      onCreated?.(created)
    } catch (e) {
      setErr(e?.message || 'No se pudo crear la ficha.')
    } finally {
      setBusy(false)
    }
  }
  const hasFields = (KIND_FIELDS[kind] || []).length > 0
  return (
    <form className={`atlas-newcard is-${variant}`} onSubmit={submit} aria-label="Nueva ficha">
      <div className="atlas-newcard-kinds" role="group" aria-label="Tipo de ficha nueva">
        {KIND_ORDER.map((k) => (
          <button key={k} type="button" className={drawer ? '' : 'atlas-btn is-sm'} aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>
        ))}
      </div>
      <label className="atlas-newcard-name">{kind === 'nota' ? 'Título de la nota' : 'Nombre'}
        <input autoComplete="off" className={cls} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} aria-label="Nombre de la ficha nueva" autoFocus={!drawer} />
      </label>
      {hasFields && <KindForm kind={kind} values={values} cards={cards} variant={drawer ? 'drawer' : 'atlas'} idPrefix="nc" onChange={(k, v) => setValues((x) => ({ ...x, [k]: v }))} />}
      {!hasFields && kind === 'sin_asignar' && <p className="atlas-hint">Una ficha sin asignar solo lleva nombre: ya la clasificarás.</p>}
      {KINDS_WITH_QUOTES.includes(kind) && (
        <section className="atlas-newcard-quotes" aria-label="Citas donde aparece">
          <span className="atlas-kindform-label">Citas donde aparece</span>
          <p className="atlas-hint">{NO_QUOTES_YET}</p>
        </section>
      )}
      {err && <p className="atlas-drawer-err" role="alert">{err}</p>}
      <div className="atlas-newcard-actions">
        <button type="submit" className={`${btn} is-primary`} disabled={busy || !name.trim()}>Crear ficha</button>
        {onCancel && <button type="button" className={btn} onClick={onCancel}>Cancelar</button>}
      </div>
    </form>
  )
}
